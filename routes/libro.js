// Libro de temas digital (specs/libro-de-temas.spec.md).
//
// /libro/:courseId          la pantalla (docente y revisión)
// /libro/:courseId/data     las filas armadas (JSON)
// /libro/:courseId/filas    guardar una o varias filas ("llenar varios")
// /libro/:courseId/vaciar   vaciar una fila
// /libro/:courseId/sugerencias?fecha=   qué hizo el docente ese día en la plataforma
// /libro/:courseId/observar | visar | reabrir   revisión
// /libro/:courseId/imprimir el libro listo para imprimir / guardar como PDF
// /libro/:courseId/ia       "Ayudame a redactar" (opción `ia` del módulo)
//
// Todo cuelga del módulo `libro` (config/modulos.js), que prende el superadmin: apagado, 403.

const express  = require('express');
const mongoose = require('mongoose');

const Course            = require('../models/Course');
const Activity          = require('../models/Activity');
const RoomSession       = require('../models/RoomSession');
const Horario           = require('../models/Horario');
const LibroTemaFila     = require('../models/LibroTemaFila');
const LibroVisado       = require('../models/LibroVisado');
const CalendarioEscolar = require('../models/CalendarioEscolar');
const Licencia          = require('../models/Licencia');
const Suplencia         = require('../models/Suplencia');
const AsignacionVirtual = require('../models/AsignacionVirtual');

const { requireAuth }       = require('../middleware/auth');
const { requireModulo }     = require('../middleware/modulos');
const { loadPreceptorScope } = require('../middleware/preceptor');
const { logAudit }          = require('../middleware/audit');
const { logDeRuta }         = require('../middleware/route-log');
const { idMalo }            = require('../middleware/objectId');
const { opcionActiva, moduloActivo } = require('../config/modulos');
const L  = require('../services/libroTemas');
const IA = require('../services/libroIA');

const router = express.Router();
router.use(requireAuth, requireModulo('libro'), loadPreceptorScope);

const oid = (id) => new mongoose.Types.ObjectId(String(id));
const str = (x) => (x == null ? '' : String(x));

// ── Permisos ─────────────────────────────────────────────────────────────────────────────────
//
// editar:  la o el docente de la materia (owner o coTeacher). Ni el admin ni la dirección
//          escriben el libro de otro: lo revisan.
// revisar: secretaria (cursos de su alcance), directivo y admin (su escuela). Ver + observar.
// visar:   quien revisa.
// reabrir: directivo y admin (la secretaria visa pero no reabre: D2/sección 4).
const ROLES_REVISAN = ['secretaria', 'directivo', 'admin'];
const ROLES_REABREN = ['directivo', 'admin'];

function permisos(course, user, scopeDivisionIds = []) {
  const editar = course.dicta(user);
  let revisar = false;
  const mismaEscuela = user.school && course.school && String(user.school) === String(course.school);
  if (mismaEscuela && ROLES_REVISAN.includes(user.role)) {
    revisar = user.role === 'secretaria'
      ? !!course.division && scopeDivisionIds.map(String).includes(String(course.division._id || course.division))
      : true;
  }
  return { ver: editar || revisar, editar, revisar, visar: revisar, reabrir: revisar && ROLES_REABREN.includes(user.role) };
}

// Carga la materia y los permisos. Devuelve null y ya contestó si no corresponde.
async function cargar(req, res, { json = true } = {}) {
  if (idMalo(req, res, 'Materia no encontrada', json ? { como: 'json', param: 'courseId' } : { param: 'courseId' })) return null;
  const course = await Course.findById(req.params.courseId)
    .select('name school division owner coTeachers horarioClases')
    .populate('division', 'name').populate('owner', 'name').populate('coTeachers', 'name');
  const user = res.locals.user;
  const p = course ? permisos(course, user, req.scopeDivisionIds) : null;
  if (!course || !p.ver) {
    if (json) res.status(403).json({ error: 'Acceso denegado' }); else res.status(403).send('Acceso denegado');
    return null;
  }
  return { course, p };
}

// Ciclo lectivo y calendario de la escuela.
async function cicloYCalendario(school, hoy) {
  const docs = await CalendarioEscolar.find({ school }).lean();
  const ciclo = docs.find(d => d.tipo === 'ciclo') || {};
  return {
    inicio: L.fechaValida(ciclo.inicio) ? ciclo.inicio : L.inicioPorDefecto(hoy),
    fin: L.fechaValida(ciclo.fin) ? ciclo.fin : null,
    calendario: docs.filter(d => d.tipo !== 'ciclo'),
  };
}

async function visadoActual(courseId) {
  return LibroVisado.findOne({ course: courseId, activo: true }).sort({ createdAt: -1 }).lean();
}

// Arma el libro completo de una materia (lo usan /data, /imprimir y los POST para validar).
// Con Presentismo prendido (specs/presentismo.spec.md, F3), el tipo SUGERIDO de una fila sale
// también de la presencia del titular: licencia sin suplente → "Docente ausente"; día virtual
// asignado → "Virtual". Es solo sugerencia: el docente decide qué guarda.
async function sugerirPorPresentismo(course, esperadas) {
  if (!esperadas.length) return;
  const titular = course.owner && (course.owner._id || course.owner);
  if (!titular) return;
  const desde = esperadas[0].fecha, hasta = esperadas[esperadas.length - 1].fecha;
  const [lics, virt] = await Promise.all([
    Licencia.find({ persona: titular, anulada: false, desde: { $lte: hasta }, hasta: { $gte: desde } }).lean(),
    AsignacionVirtual.find({ persona: titular, fecha: { $gte: desde, $lte: hasta } }).select('fecha').lean(),
  ]);
  const sups = lics.length ? await Suplencia.find({ licencia: { $in: lics.map(l => l._id) }, materias: course._id }).lean() : [];
  const virtuales = new Set(virt.map(v => v.fecha));
  for (const e of esperadas) {
    const lic = lics.find(l => l.desde <= e.fecha && e.fecha <= l.hasta);
    const cubierta = sups.some(s => s.desde <= e.fecha && e.fecha <= s.hasta && (!s.terminadaEl || L.hoyEscuela(s.terminadaEl) >= e.fecha));
    if (lic && !cubierta) e.tipoSugerido = 'ausente';
    else if (virtuales.has(e.fecha)) e.tipoSugerido = 'virtual';
  }
}

async function armar(course, hoy = L.hoyEscuela(), { presentismo = false } = {}) {
  const [grilla, cc, guardadas, visado] = await Promise.all([
    Horario.findOne({ school: course.school }).lean(),
    cicloYCalendario(course.school, hoy),
    LibroTemaFila.find({ course: course._id }).lean(),
    visadoActual(course._id),
  ]);
  const hasta = cc.fin && cc.fin < hoy ? cc.fin : hoy;
  const esperadas = L.filasEsperadas({ horarioClases: course.horarioClases, grilla, calendario: cc.calendario, desde: cc.inicio, hasta });
  if (presentismo) await sugerirPorPresentismo(course, esperadas);
  const libro = L.armarLibro({ esperadas, guardadas, visadoHasta: visado ? visado.hasta : null, hoy, desde: cc.inicio, hasta });
  return { ...libro, visado, grilla, inicio: cc.inicio, fin: cc.fin, hoy, sinHorario: !(course.horarioClases || []).length };
}

const docentesDe = (course) => [course.owner, ...(course.coTeachers || [])].filter(Boolean).map(u => u.name);

// ── Pantalla ─────────────────────────────────────────────────────────────────────────────────

router.get('/:courseId', async (req, res) => {
  try {
    const c = await cargar(req, res, { json: false });
    if (!c) return;
    res.render('libro/libro', {
      course: c.course, permisosLibro: c.p, docentes: docentesDe(c.course),
      ia: c.p.editar && opcionActiva(res.locals.school, 'libro', 'ia') && IA.configurada(),
    });
  } catch (err) { logDeRuta(err, res); res.status(500).send('Error del servidor'); }
});

router.get('/:courseId/data', async (req, res) => {
  try {
    const c = await cargar(req, res);
    if (!c) return;
    const libro = await armar(c.course, undefined, { presentismo: moduloActivo(res.locals.school, 'presentismo') });
    res.json({
      materia: c.course.name, curso: c.course.division ? c.course.division.name : '',
      docentes: docentesDe(c.course),
      permisos: c.p, filas: libro.filas, resumen: libro.resumen, sinHorario: libro.sinHorario,
      inicio: libro.inicio, hoy: libro.hoy,
      visado: libro.visado ? { hasta: libro.visado.hasta, por: libro.visado.porNombre, el: libro.visado.createdAt } : null,
      limites: L.LIMITES, tipos: L.TIPOS.map(t => ({ id: t, label: L.ETIQUETA_TIPO[t] })),
      ia: c.p.editar && opcionActiva(res.locals.school, 'libro', 'ia') && IA.configurada(),
    });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo cargar el libro' }); }
});

// ── Guardar ──────────────────────────────────────────────────────────────────────────────────

// POST /libro/:courseId/filas — body { claves: [clave], tipo, objetivo, contenido, actividades, origen }
// Una clave = una fila; varias = "llenar varios" (el mismo texto en todas).
router.post('/:courseId/filas', async (req, res) => {
  try {
    const c = await cargar(req, res);
    if (!c) return;
    if (!c.p.editar) return res.status(403).json({ error: 'Solo la o el docente de la materia completa el libro.' });
    const body = req.body || {};
    const claves = [...new Set((Array.isArray(body.claves) ? body.claves : [body.clave]).map(str))].filter(Boolean);
    if (!claves.length) return res.status(400).json({ error: 'Elegí al menos un módulo.' });
    if (claves.length > 60) return res.status(400).json({ error: 'Como máximo 60 módulos de una vez.' });
    const v = L.validarFila(body);
    if (!v.ok) return res.status(400).json({ error: v.error });

    // Solo filas que EXISTEN en el libro (esperadas o ya guardadas), no futuras y no visadas.
    const libro = await armar(c.course);
    const porClave = new Map(libro.filas.map(f => [f.clave, f]));
    const filas = [];
    for (const k of claves) {
      const f = porClave.get(k);
      if (!f) return res.status(400).json({ error: 'Ese módulo no está en el libro.' });
      if (f.futura) return res.status(400).json({ error: 'No se puede llenar un módulo que todavía no pasó.' });
      if (f.visada) return res.status(409).json({ error: `El ${f.fechaCorta} está visado. Pedí que lo reabran para cambiarlo.` });
      filas.push(f);
    }
    const origen = ['actividad', 'sala', 'ia'].includes(body.origen) ? body.origen : null;
    await LibroTemaFila.bulkWrite(filas.map(f => ({
      updateOne: {
        filter: { course: c.course._id, fecha: f.fecha, turno: f.turno, orden: f.orden },
        update: { $set: { ...v.fila, school: c.course.school, label: f.label, origen, autor: res.locals.user._id } },
        upsert: true,
      },
    })));
    res.json({ ok: true, guardadas: filas.length, aviso: L.SIN_TEXTO.includes(v.fila.tipo) ? '' : L.avisoObjetivo(v.fila.objetivo) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});

// POST /libro/:courseId/vaciar — body { clave }. Borra lo escrito (vuelve a pendiente).
router.post('/:courseId/vaciar', async (req, res) => {
  try {
    const c = await cargar(req, res);
    if (!c) return;
    if (!c.p.editar) return res.status(403).json({ error: 'Solo la o el docente de la materia completa el libro.' });
    const k = L.parsearClave((req.body || {}).clave);
    if (!k) return res.status(400).json({ error: 'Módulo inválido.' });
    const visado = await visadoActual(c.course._id);
    if (visado && k.fecha <= visado.hasta) return res.status(409).json({ error: 'Ese día está visado.' });
    // Las observaciones de la revisión no se pierden: solo se vacía el texto del docente.
    const r = await LibroTemaFila.findOneAndUpdate({ course: c.course._id, fecha: k.fecha, turno: k.turno, orden: k.orden },
      { $set: { tipo: 'clase', objetivo: '', contenido: '', actividades: '', origen: null } });
    if (r && !(r.observaciones || []).length) await LibroTemaFila.deleteOne({ _id: r._id });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo vaciar' }); }
});

// ── Sugerencias desde la plataforma (F2) ─────────────────────────────────────────────────────

// GET /libro/:courseId/sugerencias?fecha=YYYY-MM-DD — lo que el docente hizo ese día en ESTA
// materia: actividades publicadas y clases en la sala en vivo. Solo títulos: nada de alumnos.
router.get('/:courseId/sugerencias', async (req, res) => {
  try {
    const c = await cargar(req, res);
    if (!c) return;
    const fecha = str(req.query.fecha);
    if (!L.fechaValida(fecha)) return res.status(400).json({ error: 'Fecha inválida.' });
    // El día de la escuela (UTC-3) como rango UTC, con un margen por las dudas del huso.
    const desde = new Date(`${fecha}T03:00:00.000Z`), hasta = new Date(desde.getTime() + 24 * 3600 * 1000);
    const [acts, salas] = await Promise.all([
      Activity.find({ course: c.course._id, createdAt: { $gte: desde, $lt: hasta } }).select('title type createdAt').sort({ createdAt: 1 }).limit(10).lean(),
      RoomSession.find({ course: c.course._id, openedAt: { $gte: desde, $lt: hasta } }).select('title openedAt').sort({ openedAt: 1 }).limit(5).lean(),
    ]);
    res.json({ sugerencias: L.sugerenciasDelDia({ actividades: acts, salas }) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudieron buscar sugerencias' }); }
});

// ── Revisión (F2) ────────────────────────────────────────────────────────────────────────────

router.post('/:courseId/observar', async (req, res) => {
  try {
    const c = await cargar(req, res);
    if (!c) return;
    if (!c.p.revisar) return res.status(403).json({ error: 'Solo secretaría y dirección observan el libro.' });
    const k = L.parsearClave((req.body || {}).clave);
    const texto = str((req.body || {}).texto).replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!k || !texto) return res.status(400).json({ error: 'Escribí la observación.' });
    const libro = await armar(c.course);
    const f = libro.filas.find(x => x.clave === L.claveFila(k.fecha, k.turno, k.orden));
    if (!f) return res.status(400).json({ error: 'Ese módulo no está en el libro.' });
    const u = res.locals.user;
    await LibroTemaFila.updateOne({ course: c.course._id, fecha: f.fecha, turno: f.turno, orden: f.orden },
      { $setOnInsert: { school: c.course.school, label: f.label, tipo: 'clase' },
        $push: { observaciones: { texto, autor: u._id, autorNombre: u.name, rol: u.role } } },
      { upsert: true });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar la observación' }); }
});

// POST /libro/:courseId/visar — body { hasta }. Visa por materia y curso hasta esa fecha (D2).
router.post('/:courseId/visar', async (req, res) => {
  try {
    const c = await cargar(req, res);
    if (!c) return;
    if (!c.p.visar) return res.status(403).json({ error: 'Solo secretaría y dirección visan el libro.' });
    const hasta = str((req.body || {}).hasta);
    const hoy = L.hoyEscuela();
    if (!L.fechaValida(hasta) || hasta > hoy) return res.status(400).json({ error: 'Elegí una fecha de hoy o anterior.' });
    const actual = await visadoActual(c.course._id);
    if (actual && hasta <= actual.hasta) return res.status(400).json({ error: `Ya está visado hasta el ${L.fechaCorta(actual.hasta)}.` });
    const u = res.locals.user;
    await LibroVisado.create({ school: c.course.school, course: c.course._id, hasta, por: u._id, porNombre: u.name });
    // Se puede visar con módulos sin llenar (es decisión de quien visa), pero se avisa.
    const libro = await armar(c.course);
    const sinLlenar = libro.filas.filter(f => f.pendiente && f.fecha <= hasta).length;
    logAudit(req, 'libro.visar', [{ type: 'course', id: c.course._id, name: `${c.course.name} · ${c.course.division ? c.course.division.name : ''}` }], { hasta, sinLlenar });
    res.json({ ok: true, sinLlenar });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo visar' }); }
});

router.post('/:courseId/reabrir', async (req, res) => {
  try {
    const c = await cargar(req, res);
    if (!c) return;
    if (!c.p.reabrir) return res.status(403).json({ error: 'Solo dirección o administración reabren un libro visado.' });
    const actual = await LibroVisado.findOne({ course: c.course._id, activo: true }).sort({ createdAt: -1 });
    if (!actual) return res.status(404).json({ error: 'El libro no está visado.' });
    actual.activo = false; actual.reabiertoPor = res.locals.user._id; actual.reabiertoEl = new Date();
    await actual.save();
    logAudit(req, 'libro.reabrir', [{ type: 'course', id: c.course._id, name: `${c.course.name} · ${c.course.division ? c.course.division.name : ''}` }], { hasta: actual.hasta });
    const previo = await visadoActual(c.course._id);
    res.json({ ok: true, visadoHasta: previo ? previo.hasta : null });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo reabrir' }); }
});

// ── Imprimir (F3) ────────────────────────────────────────────────────────────────────────────

router.get('/:courseId/imprimir', async (req, res) => {
  try {
    const c = await cargar(req, res, { json: false });
    if (!c) return;
    const libro = await armar(c.course);
    let filas = libro.filas.filter(f => !f.futura);
    const desde = str(req.query.desde), hasta = str(req.query.hasta);
    if (L.fechaValida(desde)) filas = filas.filter(f => f.fecha >= desde);
    if (L.fechaValida(hasta)) filas = filas.filter(f => f.fecha <= hasta);
    res.render('libro/imprimir', {
      course: c.course, docentes: docentesDe(c.course), filas, visado: libro.visado,
      etiquetaTipo: L.ETIQUETA_TIPO, fechaCorta: L.fechaCorta, escuela: res.locals.school ? res.locals.school.name : '',
    });
  } catch (err) { logDeRuta(err, res); res.status(500).send('Error del servidor'); }
});

// ── Ayuda con IA (F3, opción `ia` del módulo) ────────────────────────────────────────────────

router.post('/:courseId/ia', async (req, res) => {
  try {
    const c = await cargar(req, res);
    if (!c) return;
    if (!c.p.editar) return res.status(403).json({ error: 'Solo la o el docente de la materia.' });
    if (!opcionActiva(res.locals.school, 'libro', 'ia') || !IA.configurada()) {
      return res.status(403).json({ error: 'La ayuda con IA no está habilitada.' });
    }
    const texto = str((req.body || {}).texto).replace(/\s+/g, ' ').trim();
    if (texto.length < 5) return res.status(400).json({ error: 'Contá en pocas palabras qué hiciste en la clase.' });
    if (texto.length > 600) return res.status(400).json({ error: 'Máximo 600 caracteres.' });
    const usados = await IA.pedidosDeHoy(res.locals.user._id);
    if (usados >= IA.TOPE_DIARIO) return res.status(429).json({ error: `Llegaste al tope de ${IA.TOPE_DIARIO} pedidos por hoy.` });
    const r = await IA.redactar({ texto, materia: c.course.name, tipo: str((req.body || {}).tipo), user: res.locals.user, course: c.course });
    if (!r.ok) return res.status(502).json({ error: r.error });
    res.json({ ok: true, propuesta: r.propuesta, quedan: IA.TOPE_DIARIO - usados - 1 });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo pedir la ayuda' }); }
});

module.exports = router;
module.exports.permisos = permisos;
module.exports.armar = armar;
module.exports.cicloYCalendario = cicloYCalendario;
