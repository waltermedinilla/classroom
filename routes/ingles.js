// Inglés con IA — V1, el camino visual estilo Duolingo (specs/ingles-ia-voz.spec.md, Ampliación V).
// Solapa "Inglés" de la materia: la docente arma unidades; los alumnos hacen lecciones.
//
// Quién entra lo decide services/ingles/index.js → vista(): 'docente' | 'alumno' | null (404).
// La corrección es del servidor: las respuestas viven en InglesIntento y nunca salen antes de contestar.

const express  = require('express');
const mongoose = require('mongoose');
const multer   = require('multer');
const path     = require('path');
const fs       = require('fs');
const crypto   = require('crypto');

const Course           = require('../models/Course');
const User             = require('../models/User');
const CalendarioEscolar = require('../models/CalendarioEscolar');
const InglesUnidad     = require('../models/InglesUnidad');
const InglesMiniatura  = require('../models/InglesMiniatura');
const InglesProgreso   = require('../models/InglesProgreso');
const InglesIntento    = require('../models/InglesIntento');
const InglesCurso      = require('../models/InglesCurso');

const { requireAuth } = require('../middleware/auth');
const { requireModulo } = require('../middleware/modulos');
const { logDeRuta }   = require('../middleware/route-log');
const { logAudit }    = require('../middleware/audit');
const IA  = require('../services/ia/texto');
const ING = require('../services/ingles');
const EJ  = require('../services/ingles/ejercicios');
const PR  = require('../services/ingles/progreso');
const MI  = require('../services/ingles/miniaturas');
const { optimizar } = require('../services/imageOptimizer');

const router = express.Router();
router.use(requireAuth, requireModulo('ingles'));

const ARCHIVOS = path.join(__dirname, '../public/archivos');
const valido = (id) => mongoose.isValidObjectId(id);
const str = (x) => (x == null ? '' : String(x));
const sid = (x) => String((x && x._id) || x);
const TOPE_DIBUJOS_DIA = 60;
const TOPE_FRASES_DIA = 20;

// ── Acceso ───────────────────────────────────────────────────────────────────────────────────

async function cargar(req, res, { docente = false } = {}) {
  const id = req.params.courseId;
  if (!valido(id)) { res.status(404).json({ error: 'Materia no encontrada' }); return null; }
  const course = await Course.findById(id).select('name school division owner coTeachers students ingles').lean();
  const rol = course ? ING.vista(res.locals.school, course, res.locals.user) : null;
  if (!rol) { res.status(404).json({ error: 'Materia no encontrada' }); return null; }
  if (docente && rol !== 'docente') { res.status(403).json({ error: 'Acceso denegado' }); return null; }
  return { course, rol };
}

const ajustesDe = async (courseId) => {
  const a = await InglesCurso.findOne({ course: courseId }).lean();
  return { vidas: a ? a.vidas !== false : true, ranking: a ? a.ranking !== false : true };
};

const unidadesPublicadas = (courseId) => InglesUnidad.find({ course: courseId, estado: 'publicada' }).sort({ orden: 1, createdAt: 1 }).lean();

async function progresoDe(user, course) {
  return InglesProgreso.findOneAndUpdate(
    { user: user._id, course: course._id },
    { $setOnInsert: { school: course.school } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
}

// Días que no cortan la racha: fines de semana y feriados / sin clase del calendario escolar.
async function libreDesde(school, desde) {
  const dias = desde ? await CalendarioEscolar.find({ school, tipo: { $in: ['feriado', 'sinClase'] }, fecha: { $gte: desde } }).select('fecha').lean() : [];
  return PR.libreCon(dias.map(d => d.fecha));
}

function resumenProgreso(p, libre, ajustes, hoy) {
  return {
    xpSemana: PR.xpSemana(p.dias, hoy), xpTotal: p.xp || 0, xpHoy: (p.dias && p.dias.get ? p.dias.get(hoy) : (p.dias || {})[hoy]) || 0,
    tope: PR.TOPE_DIARIO,
    racha: PR.rachaVigente(p.racha, hoy, libre), mejorRacha: (p.racha && p.racha.mejor) || 0,
    vidas: ajustes.vidas ? PR.vidasHoy(p.vidas, hoy) : null, vidasMax: PR.VIDAS,
    insignias: (p.insignias || []).map(x => ({ ...PR.INSIGNIA[x.id], fecha: x.fecha })).filter(x => x.id),
    errores: (p.errores || []).length,
    dominadas: PR.dominadas(p.palabras),
  };
}

const palabraPublica = (u, w, prog) => {
  const est = prog && prog.palabras && prog.palabras.get ? prog.palabras.get(`${sid(u)}:${sid(w)}`) : null;
  return { id: sid(w), en: w.en, es: w.es, imagen: w.imagen || '', dominada: !!(est && est.a >= PR.DOMINADA) };
};

// ── Datos de la solapa ────────────────────────────────────────────────────────────────────────

// GET /ingles/:courseId/datos — el camino, el progreso propio y (docente) sus unidades y ajustes.
router.get('/:courseId/datos', async (req, res) => {
  try {
    const x = await cargar(req, res);
    if (!x) return;
    const { course, rol } = x;
    const user = res.locals.user;
    const hoy = PR.dia();
    const [unidades, ajustes, prog] = await Promise.all([unidadesPublicadas(course._id), ajustesDe(course._id), progresoDe(user, course)]);
    const libre = await libreDesde(course.school, prog.racha && prog.racha.ultimo);
    const out = {
      rol, materia: course.name, ajustes,
      camino: EJ.camino(unidades, prog.hechos),
      unidades: unidades.map(u => ({ id: sid(u), titulo: u.titulo, nivel: u.nivel, palabras: u.palabras.map(w => palabraPublica(u, w, prog)) })),
      progreso: resumenProgreso(prog, libre, ajustes, hoy),
      insigniasTodas: PR.INSIGNIAS,
    };
    if (rol === 'docente') {
      const todas = await InglesUnidad.find({ course: course._id }).sort({ orden: 1, createdAt: 1 }).lean();
      out.mias = todas.map(u => ({ id: sid(u), titulo: u.titulo, nivel: u.nivel, estado: u.estado, orden: u.orden, palabras: u.palabras.length, conImagen: u.palabras.filter(w => w.imagen).length, conFrase: u.palabras.filter(w => w.frase).length }));
      out.ia = IA.configurada();
    }
    res.json(out);
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo cargar' }); }
});

// GET /ingles/:courseId/ranking?periodo=semana|anio
router.get('/:courseId/ranking', async (req, res) => {
  try {
    const x = await cargar(req, res);
    if (!x) return;
    const ajustes = await ajustesDe(x.course._id);
    if (!ajustes.ranking && x.rol !== 'docente') return res.json({ apagado: true });
    res.json({ ...(await rankingDe(x.course, res.locals.user._id, req.query.periodo === 'anio' ? 'anio' : 'semana')), apagado: !ajustes.ranking });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo cargar' }); }
});

async function rankingDe(course, yo, periodo = 'semana') {
  const alumnos = (course.students || []).map(sid);
  const [usuarios, progs] = await Promise.all([
    User.find({ _id: { $in: alumnos } }).select('name').lean(),
    InglesProgreso.find({ course: course._id, user: { $in: alumnos } }).select('user dias').lean(),
  ]);
  const hoy = PR.dia();
  const xpDe = Object.fromEntries(progs.map(p => [sid(p.user), periodo === 'anio' ? PR.xpAnio(p.dias, hoy) : PR.xpSemana(p.dias, hoy)]));
  const filas = usuarios.map(u => ({ user: sid(u), nombre: u.name, xp: xpDe[sid(u)] || 0 }));
  return { periodo, ...PR.ranking(filas, yo) };
}

// ── Lecciones ─────────────────────────────────────────────────────────────────────────────────

// POST /ingles/:courseId/empezar { unidad, n } | { tipo: 'vidas' }
router.post('/:courseId/empezar', async (req, res) => {
  try {
    const x = await cargar(req, res);
    if (!x) return;
    const { course } = x;
    const user = res.locals.user;
    const b = req.body || {};
    const hoy = PR.dia();
    const [unidades, ajustes, prog] = await Promise.all([unidadesPublicadas(course._id), ajustesDe(course._id), progresoDe(user, course)]);
    const pool = unidades.flatMap(u => u.palabras.map(w => ({ ...w, _u: u })));
    const vidas = ajustes.vidas ? PR.vidasHoy(prog.vidas, hoy) : null;
    let intento;

    if (b.tipo === 'vidas') {
      if (!ajustes.vidas) return res.status(400).json({ error: 'En esta materia no hay vidas.' });
      const errados = [];
      for (const e of (prog.errores || []).slice().reverse()) {
        const w = pool.find(p => sid(p._u) === e.u && sid(p) === e.p);
        if (w && !errados.includes(w)) errados.push(w);
      }
      const hechas = new Set((prog.hechos || []).map(h => h.split(':')[0]));
      const base = errados.length ? errados : pool.filter(w => hechas.has(sid(w._u)));
      if (!base.length) return res.status(400).json({ error: 'Todavía no hay nada para repasar.' });
      const unidad = base[0]._u;
      const ejercicios = EJ.armar({ unidad, palabras: base.slice(0, 8), pool, cantidad: Math.max(4, Math.min(8, base.length * 2)), semilla: Date.now(), conPares: false })
        .map(e => ({ ...e, u: e.u }));
      // Cada ejercicio conoce su unidad real (la palabra puede venir de otra).
      for (const e of ejercicios) { const w = pool.find(p => sid(p) === e.p); if (w) e.u = sid(w._u); }
      intento = await InglesIntento.create({ user: user._id, course: course._id, tipo: 'vidas', ejercicios });
    } else {
      const encontrado = EJ.nodoDe(unidades, b.unidad, b.n);
      if (!encontrado) return res.status(404).json({ error: 'No existe esa lección.' });
      const estado = EJ.camino(unidades, prog.hechos).flatMap(u => u.nodos).find(n => n.clave === `${sid(encontrado.unidad)}:${encontrado.nodo.n}`);
      if (!estado || estado.estado === 'bloqueado') return res.status(409).json({ error: 'Primero terminá las lecciones anteriores.' });
      if (vidas === 0) return res.status(409).json({ sinVidas: true, error: 'Te quedaste sin vidas. Recuperalas repasando tus errores.' });
      const { unidad, nodo } = encontrado;
      const palabras = nodo.palabras.map(id => unidad.palabras.find(w => sid(w) === id)).filter(Boolean);
      const ejercicios = EJ.armar({ unidad, palabras, pool, cantidad: nodo.tipo === 'cofre' ? 10 : 8, semilla: Date.now() });
      intento = await InglesIntento.create({ user: user._id, course: course._id, unidad: unidad._id, nodo: nodo.n, tipo: nodo.tipo, ejercicios });
    }
    res.json({ id: sid(intento), tipo: intento.tipo, ejercicios: intento.ejercicios.map(EJ.publico), vidas });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo empezar' }); }
});

async function intentoDe(req, res) {
  if (!valido(req.params.intentoId)) { res.status(404).json({ error: 'No existe' }); return null; }
  const it = await InglesIntento.findOne({ _id: req.params.intentoId, user: res.locals.user._id, course: req.params.courseId });
  if (!it) { res.status(404).json({ error: 'No existe' }); return null; }
  if (it.terminado) { res.status(409).json({ error: 'Esa lección ya terminó.' }); return null; }
  return it;
}

// POST /ingles/:courseId/intento/:intentoId/responder { i, respuesta }
router.post('/:courseId/intento/:intentoId/responder', async (req, res) => {
  try {
    const x = await cargar(req, res);
    if (!x) return;
    const it = await intentoDe(req, res);
    if (!it) return;
    const i = Number((req.body || {}).i);
    if (i !== it.respondidos.length || !it.ejercicios[i]) return res.status(409).json({ error: 'Ese ejercicio ya se contestó.' });
    const e = it.ejercicios[i];
    const r = EJ.corregir(e, (req.body || {}).respuesta);
    it.respondidos.push({ i, ok: r.ok });

    const hoy = PR.dia();
    const ajustes = await ajustesDe(x.course._id);
    const prog = await progresoDe(res.locals.user, x.course);
    const claves = e.tipo === 'pares' ? (e.palabras || []).map(p => `${e.u}:${p}`) : [`${e.u}:${e.p}`];
    for (const k of claves) {
      const est = prog.palabras.get(k) || { a: 0, e: 0 };
      prog.palabras.set(k, { a: est.a + (r.ok ? 1 : 0), e: est.e + (r.ok ? 0 : 1) });
    }
    if (e.p) {
      prog.errores = (prog.errores || []).filter(z => !(z.u === e.u && z.p === e.p));
      if (!r.ok) prog.errores.push({ u: e.u, p: e.p });
      if (prog.errores.length > 30) prog.errores = prog.errores.slice(-30);
    }
    prog.aciertos += r.ok ? 1 : 0; prog.intentos += 1; prog.ultima = new Date();
    let vidas = null; let sinVidas = false;
    if (ajustes.vidas) {
      vidas = PR.vidasHoy(prog.vidas, hoy);
      if (it.tipo === 'vidas' && r.ok) vidas = Math.min(PR.VIDAS, vidas + 1);
      if (it.tipo !== 'vidas' && !r.ok) vidas = Math.max(0, vidas - 1);
      prog.vidas = { n: vidas, dia: hoy };
      sinVidas = it.tipo !== 'vidas' && vidas === 0 && i < it.ejercicios.length - 1;
    }
    if (sinVidas) { it.terminado = true; it.resultado = { perdio: true }; }
    it.markModified('respondidos');
    await Promise.all([it.save(), prog.save()]);
    res.json({ ok: r.ok, correcta: r.correcta, respuesta: r.respuesta, vidas, sinVidas, ultimo: i === it.ejercicios.length - 1 });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo corregir' }); }
});

// POST /ingles/:courseId/intento/:intentoId/terminar
router.post('/:courseId/intento/:intentoId/terminar', async (req, res) => {
  try {
    const x = await cargar(req, res);
    if (!x) return;
    const it = await intentoDe(req, res);
    if (!it) return;
    if (it.respondidos.length < it.ejercicios.length) return res.status(409).json({ error: 'Faltan ejercicios.' });
    const { course } = x;
    const user = res.locals.user;
    const hoy = PR.dia();
    const prog = await progresoDe(user, course);
    const ajustes = await ajustesDe(course._id);
    const libre = await libreDesde(course.school, prog.racha && prog.racha.ultimo);

    const total = it.ejercicios.length;
    const aciertos = it.respondidos.filter(r => r.ok).length;
    const clave = it.unidad ? `${sid(it.unidad)}:${it.nodo}` : '';
    const repetido = !!clave && prog.hechos.includes(clave);
    const pedido = PR.xpDe(it.tipo, aciertos, total, repetido);
    const xp = PR.conTope(prog.dias, hoy, pedido);
    prog.dias.set(hoy, (prog.dias.get(hoy) || 0) + xp);
    prog.xp += xp;
    prog.racha = PR.racha(prog.racha, hoy, libre);
    if (clave && !repetido) prog.hechos.push(clave);

    // ¿Terminó la unidad? (el cofre es el último nodo)
    const unidadCompleta = it.tipo === 'cofre';
    const nuevas = PR.insigniasNuevas(prog.insignias, {
      lecciones: prog.hechos.length, perfecta: it.tipo !== 'vidas' && aciertos === total,
      racha: prog.racha.n, unidadCompleta, dominadas: PR.dominadas(prog.palabras),
    });
    for (const id of nuevas) prog.insignias.push({ id, fecha: new Date() });

    it.terminado = true;
    it.resultado = { xp, pedido, aciertos, total };
    await Promise.all([it.save(), prog.save()]);

    const rk = ajustes.ranking ? await rankingDe(course, user._id, 'semana') : null;
    res.json({
      xp, pedido, topeAlcanzado: xp < pedido, aciertos, total, precision: Math.round((aciertos / total) * 100),
      racha: prog.racha.n, insignias: nuevas.map(id => PR.INSIGNIA[id]),
      puesto: rk && rk.propio ? rk.propio.puesto : null, deCuantos: rk ? rk.total : null,
      vidas: ajustes.vidas ? PR.vidasHoy(prog.vidas, hoy) : null, tipo: it.tipo,
    });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo terminar' }); }
});

// ── Docente: unidades ─────────────────────────────────────────────────────────────────────────

const prefijoImagen = (school) => `/archivos/${school}/ingles/`;

// Valida y limpia lo que manda el editor. Mantiene los _id de las palabras (el progreso los usa).
function limpiarUnidad(b, school) {
  const palabras = (Array.isArray(b.palabras) ? b.palabras : []).slice(0, 40).map(w => ({
    ...(valido(w.id) ? { _id: w.id } : {}),
    en: str(w.en).trim().slice(0, 60), es: str(w.es).trim().slice(0, 80),
    imagen: str(w.imagen).startsWith(prefijoImagen(school)) && !/\.\./.test(str(w.imagen)) ? str(w.imagen) : '',
    frase: str(w.frase).trim().slice(0, 160), fraseEs: str(w.fraseEs).trim().slice(0, 200),
  })).filter(w => w.en && w.es);
  return {
    titulo: str(b.titulo).trim().slice(0, 80) || 'Unidad sin título',
    nivel: ['A1', 'A2', 'B1', 'B2'].includes(b.nivel) ? b.nivel : 'A1',
    palabras,
  };
}

// Pone la miniatura del banco de la escuela a las palabras que no tienen.
async function conMiniaturas(school, palabras) {
  const faltan = palabras.filter(w => !w.imagen).map(w => MI.normalizar(w.en));
  if (!faltan.length) return palabras;
  const banco = await InglesMiniatura.find({ school, palabra: { $in: faltan } }).lean();
  const de = Object.fromEntries(banco.map(m => [m.palabra, m.url]));
  return palabras.map(w => (w.imagen ? w : { ...w, imagen: de[MI.normalizar(w.en)] || '' }));
}

// GET /ingles/:courseId/unidades/:id — la unidad completa, para el editor.
router.get('/:courseId/unidades/:id', async (req, res) => {
  try {
    const x = await cargar(req, res, { docente: true });
    if (!x) return;
    if (!valido(req.params.id)) return res.status(404).json({ error: 'No existe' });
    const u = await InglesUnidad.findOne({ _id: req.params.id, course: x.course._id }).lean();
    if (!u) return res.status(404).json({ error: 'No existe' });
    res.json({ id: sid(u), titulo: u.titulo, nivel: u.nivel, estado: u.estado, palabras: u.palabras.map(w => ({ id: sid(w), en: w.en, es: w.es, imagen: w.imagen, frase: w.frase, fraseEs: w.fraseEs })) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo cargar' }); }
});

// POST /ingles/:courseId/unidades — nueva (borrador).
router.post('/:courseId/unidades', async (req, res) => {
  try {
    const x = await cargar(req, res, { docente: true });
    if (!x) return;
    const datos = limpiarUnidad(req.body || {}, x.course.school);
    datos.palabras = await conMiniaturas(x.course.school, datos.palabras);
    const ultima = await InglesUnidad.findOne({ course: x.course._id }).sort({ orden: -1 }).select('orden').lean();
    const u = await InglesUnidad.create({ ...datos, school: x.course.school, course: x.course._id, orden: ultima ? ultima.orden + 1 : 0, por: res.locals.user._id });
    logAudit(req, 'ingles.unidad', [{ type: 'course', id: x.course._id, name: x.course.name }], { unidad: u.titulo, accion: 'crear' });
    res.json({ ok: true, id: sid(u) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});

// PUT /ingles/:courseId/unidades/:id { titulo, nivel, palabras, estado }
router.put('/:courseId/unidades/:id', async (req, res) => {
  try {
    const x = await cargar(req, res, { docente: true });
    if (!x) return;
    if (!valido(req.params.id)) return res.status(404).json({ error: 'No existe' });
    const u = await InglesUnidad.findOne({ _id: req.params.id, course: x.course._id });
    if (!u) return res.status(404).json({ error: 'No existe' });
    const b = req.body || {};
    const datos = limpiarUnidad(b, x.course.school);
    datos.palabras = await conMiniaturas(x.course.school, datos.palabras);
    const estado = ['borrador', 'publicada'].includes(b.estado) ? b.estado : u.estado;
    if (estado === 'publicada' && datos.palabras.length < EJ.MIN_PALABRAS) {
      return res.status(400).json({ error: `Para publicarla hacen falta al menos ${EJ.MIN_PALABRAS} palabras con su significado.` });
    }
    u.titulo = datos.titulo; u.nivel = datos.nivel; u.palabras = datos.palabras; u.estado = estado;
    await u.save();
    logAudit(req, 'ingles.unidad', [{ type: 'course', id: x.course._id, name: x.course.name }], { unidad: u.titulo, accion: estado === 'publicada' ? 'publicar' : 'guardar' });
    res.json({ ok: true, palabras: u.palabras.map(w => ({ id: sid(w), en: w.en, es: w.es, imagen: w.imagen, frase: w.frase, fraseEs: w.fraseEs })) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});

// POST /ingles/:courseId/unidades/:id/mover { dir: -1 | 1 }
router.post('/:courseId/unidades/:id/mover', async (req, res) => {
  try {
    const x = await cargar(req, res, { docente: true });
    if (!x) return;
    const todas = await InglesUnidad.find({ course: x.course._id }).sort({ orden: 1, createdAt: 1 });
    const i = todas.findIndex(u => sid(u) === String(req.params.id));
    const j = i + (Number((req.body || {}).dir) < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= todas.length) return res.json({ ok: true });
    [todas[i], todas[j]] = [todas[j], todas[i]];
    await Promise.all(todas.map((u, k) => (u.orden === k ? null : InglesUnidad.updateOne({ _id: u._id }, { orden: k }))));
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo mover' }); }
});

// DELETE /ingles/:courseId/unidades/:id — solo borradores (una publicada ya tiene progreso de alumnos).
router.delete('/:courseId/unidades/:id', async (req, res) => {
  try {
    const x = await cargar(req, res, { docente: true });
    if (!x) return;
    if (!valido(req.params.id)) return res.status(404).json({ error: 'No existe' });
    const u = await InglesUnidad.findOne({ _id: req.params.id, course: x.course._id });
    if (!u) return res.status(404).json({ error: 'No existe' });
    if (u.estado === 'publicada') return res.status(400).json({ error: 'Pasala a borrador antes de borrarla.' });
    await u.deleteOne();
    logAudit(req, 'ingles.unidad', [{ type: 'course', id: x.course._id, name: x.course.name }], { unidad: u.titulo, accion: 'borrar' });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo borrar' }); }
});

// ── Docente: miniaturas e IA ──────────────────────────────────────────────────────────────────

async function guardarEnBanco(school, en, url, origen, user) {
  const palabra = MI.normalizar(en);
  if (!palabra) return;
  await InglesMiniatura.updateOne({ school, palabra }, { $set: { url, origen, por: user._id } }, { upsert: true });
}

// POST /ingles/:courseId/miniaturas { palabras: ['apple', …] } → { apple: url }
router.post('/:courseId/miniaturas', async (req, res) => {
  try {
    const x = await cargar(req, res, { docente: true });
    if (!x) return;
    const lista = (Array.isArray((req.body || {}).palabras) ? req.body.palabras : []).slice(0, 40).map(str);
    const banco = await InglesMiniatura.find({ school: x.course.school, palabra: { $in: lista.map(MI.normalizar) } }).lean();
    const de = Object.fromEntries(banco.map(m => [m.palabra, m.url]));
    res.json(Object.fromEntries(lista.map(p => [p, de[MI.normalizar(p)] || ''])));
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo' }); }
});

const subida = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)) });

// POST /ingles/:courseId/subir (imagen, en) — la docente pone una imagen suya; se comprime.
router.post('/:courseId/subir', subida.single('imagen'), async (req, res) => {
  try {
    const x = await cargar(req, res, { docente: true });
    if (!x) return;
    if (!req.file) return res.status(400).json({ error: 'Elegí una imagen JPG, PNG o WebP de hasta 8 MB.' });
    let r;
    try { r = await optimizar(req.file.buffer, 'miniatura', req.file.originalname); }
    catch (e) { return res.status(400).json({ error: 'No se pudo leer la imagen.' }); }
    const dir = path.join(ARCHIVOS, String(x.course.school), 'ingles');
    fs.mkdirSync(dir, { recursive: true });
    const nombre = crypto.randomUUID() + (r.ext || '.webp');
    fs.writeFileSync(path.join(dir, nombre), r.buffer);
    const url = prefijoImagen(x.course.school) + nombre;
    await guardarEnBanco(x.course.school, str((req.body || {}).en), url, 'subida', res.locals.user);
    res.json({ ok: true, url });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo subir la imagen' }); }
});

const inicioDia = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const frasesHoy = new Map();   // por proceso; el tope es de cortesía, no de seguridad

// POST /ingles/:courseId/dibujar { en, es, rehacer } — miniatura dibujada por la IA (SVG limpio).
router.post('/:courseId/dibujar', async (req, res) => {
  try {
    const x = await cargar(req, res, { docente: true });
    if (!x) return;
    const b = req.body || {};
    const en = str(b.en).trim().slice(0, 60);
    if (!en) return res.status(400).json({ error: 'Falta la palabra.' });
    if (!b.rehacer) {
      const ya = await InglesMiniatura.findOne({ school: x.course.school, palabra: MI.normalizar(en) }).lean();
      if (ya) return res.json({ ok: true, url: ya.url, delBanco: true });
    }
    if (!IA.configurada()) return res.status(503).json({ error: 'La IA no está configurada en el servidor.' });
    const hoy = await InglesMiniatura.countDocuments({ por: res.locals.user._id, origen: 'ia', updatedAt: { $gte: inicioDia() } });
    if (hoy >= TOPE_DIBUJOS_DIA) return res.status(429).json({ error: 'Llegaste al tope de dibujos de hoy.' });
    const r = await IA.pedirJson(MI.mensajesDibujo(en, str(b.es)), { maxTokens: 2500, temperature: 0.7, timeoutMs: 60000 });
    const svg = r.ok ? MI.limpiarSvg(r.json && r.json.svg) : '';
    if (!svg) return res.status(502).json({ error: 'La IA no pudo dibujarla. Probá de nuevo o subí una imagen.' });
    const dir = path.join(ARCHIVOS, String(x.course.school), 'ingles');
    fs.mkdirSync(dir, { recursive: true });
    const nombre = crypto.randomUUID() + '.svg';
    fs.writeFileSync(path.join(dir, nombre), svg);
    const url = prefijoImagen(x.course.school) + nombre;
    await guardarEnBanco(x.course.school, en, url, 'ia', res.locals.user);
    res.json({ ok: true, url });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo dibujar' }); }
});

// POST /ingles/:courseId/sugerir-frases { nivel, palabras: [{ en, es }] }
router.post('/:courseId/sugerir-frases', async (req, res) => {
  try {
    const x = await cargar(req, res, { docente: true });
    if (!x) return;
    if (!IA.configurada()) return res.status(503).json({ error: 'La IA no está configurada en el servidor.' });
    const k = `${res.locals.user._id}:${PR.dia()}`;
    if ((frasesHoy.get(k) || 0) >= TOPE_FRASES_DIA) return res.status(429).json({ error: 'Llegaste al tope de pedidos de hoy.' });
    frasesHoy.set(k, (frasesHoy.get(k) || 0) + 1);
    const b = req.body || {};
    const palabras = (Array.isArray(b.palabras) ? b.palabras : []).slice(0, 40).map(p => ({ en: str(p.en).trim().slice(0, 60), es: str(p.es).trim().slice(0, 80) })).filter(p => p.en);
    if (!palabras.length) return res.status(400).json({ error: 'No hay palabras.' });
    const r = await IA.pedirJson(MI.mensajesFrases(str(b.nivel), palabras), { maxTokens: 3000, temperature: 0.6, timeoutMs: 90000 });
    if (!r.ok) return res.status(502).json({ error: r.error || 'La IA no respondió.' });
    res.json({ ok: true, frases: MI.frasesValidas(r.json, palabras, EJ.hueco) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo' }); }
});

// ── Docente: progreso y ajustes ───────────────────────────────────────────────────────────────

// GET /ingles/:courseId/progreso — tablero del curso.
router.get('/:courseId/progreso', async (req, res) => {
  try {
    const x = await cargar(req, res, { docente: true });
    if (!x) return;
    const { course } = x;
    const alumnos = (course.students || []).map(sid);
    const [usuarios, progs, unidades] = await Promise.all([
      User.find({ _id: { $in: alumnos } }).select('name').sort({ name: 1 }).lean(),
      InglesProgreso.find({ course: course._id, user: { $in: alumnos } }).lean(),
      InglesUnidad.find({ course: course._id }).select('titulo palabras').lean(),
    ]);
    const hoy = PR.dia();
    const hace7 = PR.sumarDias(hoy, -7);
    const libre = await libreDesde(course.school, PR.sumarDias(hoy, -60));
    const de = Object.fromEntries(progs.map(p => [sid(p.user), p]));
    const filas = usuarios.map(u => {
      const p = de[sid(u)];
      if (!p) return { nombre: u.name, xpSemana: 0, xpTotal: 0, racha: 0, lecciones: 0, precision: null, ultima: null, inactivo: true };
      return {
        nombre: u.name, xpSemana: PR.xpSemana(p.dias, hoy), xpTotal: p.xp || 0, racha: PR.rachaVigente(p.racha, hoy, libre),
        lecciones: (p.hechos || []).length, precision: p.intentos ? Math.round((p.aciertos / p.intentos) * 100) : null,
        ultima: p.ultima, inactivo: !p.ultima || PR.dia(p.ultima) < hace7, dominadas: PR.dominadas(p.palabras),
      };
    });
    // Las palabras que más le cuestan al curso.
    const texto = {};
    for (const u of unidades) for (const w of u.palabras) texto[`${sid(u)}:${sid(w)}`] = { en: w.en, es: w.es, unidad: u.titulo };
    const suma = {};
    for (const p of progs) for (const [k, v] of Object.entries(p.palabras || {})) {
      if (!texto[k]) continue;
      suma[k] = suma[k] || { a: 0, e: 0 }; suma[k].a += v.a || 0; suma[k].e += v.e || 0;
    }
    const dificiles = Object.entries(suma).filter(([, v]) => v.e > 0)
      .map(([k, v]) => ({ ...texto[k], errores: v.e, aciertos: v.a, precision: Math.round((v.a / (v.a + v.e)) * 100) }))
      .sort((a, b) => a.precision - b.precision || b.errores - a.errores).slice(0, 10);
    res.json({ filas, dificiles, ajustes: await ajustesDe(course._id) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo cargar' }); }
});

// PUT /ingles/:courseId/ajustes { vidas, ranking }
router.put('/:courseId/ajustes', async (req, res) => {
  try {
    const x = await cargar(req, res, { docente: true });
    if (!x) return;
    const b = req.body || {};
    const cambio = {};
    if (typeof b.vidas === 'boolean') cambio.vidas = b.vidas;
    if (typeof b.ranking === 'boolean') cambio.ranking = b.ranking;
    await InglesCurso.updateOne({ course: x.course._id }, { $set: cambio }, { upsert: true });
    logAudit(req, 'ingles.ajustes', [{ type: 'course', id: x.course._id, name: x.course.name }], cambio);
    res.json({ ok: true, ajustes: await ajustesDe(x.course._id) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});

// PUT /ingles/:courseId/es-ingles { valor: 'auto' | 'si' | 'no' } — W3: lo corrige un administrador.
router.put('/:courseId/es-ingles', async (req, res) => {
  try {
    const u = res.locals.user;
    if (!['admin', 'superadmin'].includes(u.role)) return res.status(403).json({ error: 'Acceso denegado' });
    if (!valido(req.params.courseId)) return res.status(404).json({ error: 'Materia no encontrada' });
    const course = await Course.findById(req.params.courseId).select('name school');
    if (!course || (u.role === 'admin' && String(course.school) !== String(u.school))) return res.status(404).json({ error: 'Materia no encontrada' });
    const v = str((req.body || {}).valor);
    course.ingles = v === 'si' ? true : v === 'no' ? false : null;
    await course.save();
    logAudit(req, 'ingles.materia', [{ type: 'course', id: course._id, name: course.name }], { valor: v });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});

module.exports = router;
module.exports._ = { limpiarUnidad, rankingDe };
