// Cuadernillos con IA (specs/cuadernillo-ia.spec.md): biblioteca por materia, copia del docente,
// editor por bloques, ayudas de IA, impresión y publicación.
//
// Es parte del módulo `ideas` (escuela + docente habilitado) con la opción `cuadernillo`.
// Nunca se manda a la IA nada de alumnos ni las imágenes subidas.
const express  = require('express');
const mongoose = require('mongoose');
const multer   = require('multer');
const path     = require('path');
const fs       = require('fs');
const crypto   = require('crypto');

const Course     = require('../models/Course');
const Activity   = require('../models/Activity');
const IdeaPedido = require('../models/IdeaPedido');
const BancoImagen = require('../models/BancoImagen');
const Cuadernillo        = require('../models/Cuadernillo');
const CuadernilloVersion = require('../models/CuadernilloVersion');
const { requireAuth }       = require('../middleware/auth');
const { requireModuloPara } = require('../middleware/modulos');
const { opcionActiva }      = require('../config/modulos');
const { logDeRuta }         = require('../middleware/route-log');
const S  = require('../services/cuadernillo');
const V  = require('../services/cuadernilloVersiones');
const CI = require('../services/cuadernilloIA');
const IA = require('../services/ia/texto');
const I  = require('../services/ideas');
const B  = require('../public/js/cuadernillo/banco');
const R  = require('../public/js/cuadernillo/render');

const router = express.Router();
// El superadministrador no tiene escuela: entra igual, solo para revisar y corregir los cuadernillos de la
// biblioteca (los que arma el Armador IA, specs/armador-ia.spec.md). Las copias de los docentes no las toca.
const esSuper = (res) => !!(res.locals.user && res.locals.user.role === 'superadmin');
const moduloIdeas = requireModuloPara('ideas');
router.use(requireAuth, (req, res, next) => {
  if (esSuper(res)) return next();
  moduloIdeas(req, res, (e) => {
    if (e) return next(e);
    opcionActiva(res.locals.school, 'ideas', 'cuadernillo') ? next() : res.status(404).json({ error: 'Los cuadernillos no están habilitados en esta escuela.' });
  });
});

const valido = (id) => mongoose.isValidObjectId(id);
const str = (x) => (x == null ? '' : String(x));
const norm = (s) => str(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const ARCHIVOS = path.join(__dirname, '../public/archivos');
const PUB = path.join(__dirname, '../public');

// Lo que va adentro de cada documento autónomo (impresión y archivo publicado).
let _script = null;
const script = () => _script || (_script = ['../services/ideasIlustraciones.js', '../public/js/cuadernillo/banco.js', '../public/js/cuadernillo/render.js']
  .map(f => fs.readFileSync(path.join(__dirname, f), 'utf8')).join('\n;\n'));
const _css = {};
const css = (pl) => _css[pl] || (_css[pl] = fs.readFileSync(path.join(PUB, 'css/cuadernillo/base.css'), 'utf8')
  + (pl !== 'revista' ? fs.readFileSync(path.join(PUB, `css/cuadernillo/${pl}.css`), 'utf8') : ''));

// ¿La biblioteca de este cuadernillo corresponde a esta materia? Alguna de las claves (separadas por
// coma) aparece en el nombre de la materia.
const corresponde = (clave, nombre) => str(clave).split(',').map(norm).map(s => s.trim()).filter(s => s.length >= 3).some(k => norm(nombre).includes(k));

async function materia(req, res, id) {
  if (!valido(id)) { res.status(404).json({ error: 'Materia no encontrada' }); return null; }
  const course = await Course.findById(id).select('name school division owner coTeachers').populate('division', 'name');
  if (!course || !course.dicta(res.locals.user)) { res.status(403).json({ error: 'Acceso denegado' }); return null; }
  return course;
}

// Carga un cuadernillo. Los de la biblioteca solo se miran (y se copian); los propios se editan.
async function cargar(req, res, { editar = false, html = false } = {}) {
  const no = (code, m) => { if (html) res.status(code).send(m); else res.status(code).json({ error: m }); return null; };
  if (!valido(req.params.id)) return no(404, 'Cuadernillo no encontrado');
  const c = await Cuadernillo.findById(req.params.id);
  const u = res.locals.user;
  if (esSuper(res)) return c && !c.course ? { c, course: null, super: true } : no(404, 'Cuadernillo no encontrado');
  if (!c || String(c.school) !== String(u.school)) return no(404, 'Cuadernillo no encontrado');
  // Lo que armó el Armador IA y todavía no revisó el superadmin no lo ve nadie más.
  if (!c.course && c.estado === 'revision') return no(404, 'Cuadernillo no encontrado');
  if (!c.course) return editar ? no(403, 'Los cuadernillos de la biblioteca no se editan: tocá «Usar en mi materia».') : { c, course: null };
  if (String(c.owner) !== String(u._id)) return no(403, 'Acceso denegado');
  const course = await Course.findById(c.course).select('name school division owner coTeachers').populate('division', 'name');
  if (!course || !course.dicta(u)) return no(403, 'Acceso denegado');
  return { c, course };
}

const resumen = (c) => ({ id: String(c._id), titulo: c.titulo, materia: c.piezas.materia, estado: c.estado, plantilla: c.plantilla,
  capitulos: (c.piezas.capitulos || []).length, ejercicios: (c.piezas.capitulos || []).reduce((a, k) => a + k.bloques.filter(b => b.tipo === 'actividad').reduce((x, b) => x + b.ejercicios.length, 0), 0),
  portada: c.piezas.portada && c.piezas.portada.ilustracion ? c.piezas.portada.ilustracion : '', actualizado: c.updatedAt, publicado: c.publicadoEn, base: c.base ? String(c.base) : null });

// El banco de ilustraciones de Ideas también lo usa el editor en el navegador.
router.get('/recursos/ilus.js', (req, res) => res.type('application/javascript').set('Cache-Control', 'public, max-age=3600').sendFile(path.join(__dirname, '../services/ideasIlustraciones.js')));

// GET /cuadernillos/banco/buscar?q= — imágenes y capturas del banco (las guarda el Armador IA).
router.get('/banco/buscar', async (req, res) => {
  try {
    const q = str(req.query.q).trim().slice(0, 60);
    const filtro = q ? { $or: [{ tags: norm(q) }, { titulo: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }, { tags: q.toLowerCase() }] } : {};
    // El material de un profe (recortes de sus actividades) no se ofrece a docentes de otras escuelas.
    filtro.origen = { $ne: 'docente' };
    const lista = await BancoImagen.find(filtro).select('url ancho alto titulo fuente').sort({ createdAt: -1 }).limit(60).lean();
    res.json({ imagenes: lista.map(i => ({ url: i.url, ancho: i.ancho, alto: i.alto, titulo: i.titulo, fuente: i.fuente ? { nombre: i.fuente.nombre, pagina: i.fuente.pagina } : null })) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo buscar' }); }
});

// GET /cuadernillos/materia/:courseId — biblioteca de la materia (y del resto de la escuela) + mis copias.
router.get('/materia/:courseId', async (req, res) => {
  try {
    const course = await materia(req, res, req.params.courseId);
    if (!course) return;
    const [lib, mios] = await Promise.all([
      Cuadernillo.find({ school: course.school, course: null, estado: 'biblioteca' }).select('titulo piezas.materia piezas.portada piezas.capitulos materiaClave estado plantilla updatedAt').sort({ titulo: 1 }).lean(),
      Cuadernillo.find({ course: course._id, owner: res.locals.user._id }).select('titulo piezas.materia piezas.portada piezas.capitulos estado plantilla updatedAt publicadoEn base').sort({ updatedAt: -1 }).lean(),
    ]);
    const deMateria = lib.filter(c => corresponde(c.materiaClave, course.name));
    res.json({
      biblioteca: deMateria.map(resumen),
      otros: lib.filter(c => !deMateria.includes(c)).map(resumen),
      mios: mios.map(resumen),
      portadas: Object.fromEntries([...new Set([...lib, ...mios].map(c => c.piezas.portada && c.piezas.portada.ilustracion).filter(Boolean))].map(k => [k, B.dibujar(k)])),
    });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudieron cargar los cuadernillos' }); }
});

// POST /cuadernillos/:id/usar { course } — copia de un cuadernillo de la biblioteca para la materia.
router.post('/:id/usar', async (req, res) => {
  try {
    const x = await cargar(req, res);
    if (!x) return;
    const course = await materia(req, res, (req.body || {}).course);
    if (!course) return;
    const piezas = JSON.parse(JSON.stringify(x.c.piezas));
    piezas.curso = course.division ? `${course.division.name}` : piezas.curso;
    const lib = x.c.course ? null : x.c;   // copia de la biblioteca: recuerda qué versión y qué bloques conocía
    const c = await Cuadernillo.create({ school: course.school, course: course._id, owner: res.locals.user._id, base: x.c.course ? x.c.base : x.c._id,
      titulo: x.c.titulo, plantilla: x.c.plantilla, estado: 'borrador', piezas,
      baseVersion: lib ? lib.version : x.c.baseVersion, baseIds: lib ? V.idsDe(lib.piezas) : x.c.baseIds });
    await V.registrar(c, { user: res.locals.user._id, rol: res.locals.user.role, origen: 'copia', resumen: lib ? 'Copia de la biblioteca' : 'Copia de «' + x.c.titulo + '»' });
    res.json({ ok: true, id: String(c._id) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo copiar' }); }
});

// GET /cuadernillos/:id — el editor.
router.get('/:id', async (req, res) => {
  try {
    const x = await cargar(req, res, { html: true });
    if (!x) return;
    if (!x.course && !x.super) return res.redirect(`/cuadernillos/${x.c._id}/ver`);
    res.render('cuadernillos/editor', { c: x.c, course: x.course, superadmin: !!x.super });
  } catch (err) { logDeRuta(err, res); res.status(500).send('Error del servidor'); }
});

// GET /cuadernillos/:id/data — piezas y catálogos para el editor.
router.get('/:id/data', async (req, res) => {
  try {
    const x = await cargar(req, res);
    if (!x) return;
    const ia = IA.configurada() && !x.super;   // En la biblioteca, la IA es la del Armador.
    res.json({ id: String(x.c._id), titulo: x.c.titulo, plantilla: x.c.plantilla, estado: x.c.estado, version: x.c.version, piezas: x.c.piezas,
      editable: !!x.course || !!x.super, superadmin: !!x.super, materia: x.course ? x.course.name : x.c.piezas.materia, curso: x.course && x.course.division ? x.course.division.name : '',
      plantillas: S.PLANTILLAS, colores: S.COLORES, tiposEj: S.TIPOS_EJ, banco: B.CATALOGO, esquemas: B.ESQUEMAS,
      ia, quedan: ia ? Math.max(0, I.topes(res.locals.school).diario - await I.pedidosHoy(res.locals.user._id)) : 0,
      historial: await CuadernilloVersion.countDocuments({ cuadernillo: x.c._id, tipo: { $ne: 'version' } }), versiones: await CuadernilloVersion.countDocuments({ cuadernillo: x.c._id, tipo: 'version' }),
      novedadBiblioteca: await novedadBiblioteca(x.c), base: x.c.base ? String(x.c.base) : null, activity: x.c.activity ? String(x.c.activity) : null });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo cargar' }); }
});

// GET /cuadernillos/:id/ver?clave=1&plantilla= — para mirar, imprimir o guardar en PDF.
router.get('/:id/ver', async (req, res) => {
  try {
    const x = await cargar(req, res, { html: true });
    if (!x) return;
    const pl = S.PLANTILLAS[req.query.plantilla] ? req.query.plantilla : x.c.plantilla;
    const clave = req.query.clave === '1' && (!!x.course || !!x.super);
    const piezas = clave ? x.c.piezas : S.paraAlumno(x.c.piezas);
    const encuadernar = req.query.encuadernar === '1';
    res.set('Cache-Control', 'no-store').send(R.documento(piezas, { clave, plantilla: pl, css: css(pl), script: script(), escuela: res.locals.school ? res.locals.school.name : '', logo: logoEscuela(), encuadernar,
      barra: barra({ id: String(x.c._id), clave, pl, editable: !!x.course || !!x.super, encuadernar }) }));
  } catch (err) { logDeRuta(err, res); res.status(500).send('Error del servidor'); }
});

// Logo de la escuela para los cuadernillos (carátula, encabezado y marca de agua). Va embebido: el HTML
// publicado y el PDF no dependen del servidor.
let LOGO = null;
function logoEscuela() {
  if (LOGO === null) { try { LOGO = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(__dirname, '../public/Logo.jpg')).toString('base64'); } catch (e) { LOGO = ''; } }
  return LOGO;
}
function barra({ id, clave, pl, editable, encuadernar }) {
  const q = (o) => `/cuadernillos/${id}/ver?plantilla=${o.pl || pl}${(o.clave !== undefined ? o.clave : clave) ? '&clave=1' : ''}${(o.enc !== undefined ? o.enc : encuadernar) ? '&encuadernar=1' : ''}`;
  const op = Object.entries(S.PLANTILLAS).map(([k, v]) => `<a href="${q({ pl: k })}" style="${k === pl ? 'background:#1a73e8;color:#fff' : ''}">${R.esc(v)}</a>`).join('');
  return `<div class="cbarra" style="position:sticky;top:0;z-index:9;display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:center;background:#202124;color:#fff;padding:10px;font:500 13px Inter,sans-serif">
  <style>@media print{.cbarra{display:none!important}} .cbarra a,.cbarra button{color:#fff;text-decoration:none;border:1px solid #5f6368;border-radius:16px;padding:6px 12px;background:none;font:inherit;cursor:pointer}</style>
  ${clave ? '<b style="color:#c4b5fd">EDICIÓN DEL DOCENTE · con respuestas y notas</b>' : (editable ? '<b>Edición del alumno</b>' : '')}<span>Diseño:</span>${op}
  <a href="${q({ enc: !encuadernar })}" title="Margen grande del lado del lomo, alternado en páginas pares e impares, para anillar. Imprimí doble faz." style="${encuadernar ? 'background:#1a73e8;color:#fff' : ''}">Encuadernar${encuadernar ? ': sí' : ''}</a>
  ${editable ? `<a href="${q({ clave: !clave })}">${clave ? 'Ver la edición del alumno' : 'Ver la edición del docente'}</a>` : ''}
  <button type="button" onclick="window.print()" style="background:#1a73e8;border-color:#1a73e8">Imprimir / guardar PDF</button>
  <span style="opacity:.7">En «Destino» elegí «Guardar como PDF»; márgenes: ninguno; activá «Gráficos de fondo».</span></div>`;
}

// ── Cambios del editor ───────────────────────────────────────────────────────────────────────
async function guardarCambio(x, user, accion, fn, { origen, resumen } = {}) {
  const antes = JSON.parse(JSON.stringify(x.c.piezas));
  const C = JSON.parse(JSON.stringify(x.c.piezas));
  const r = fn(C);
  await V.asegurarInicial(x.c, user._id);
  await CuadernilloVersion.create({ cuadernillo: x.c._id, piezas: antes, accion, user: user._id });
  x.c.piezas = C; x.c.markModified('piezas'); x.c.version += 1;
  if (accion === 'titulo') x.c.titulo = C.titulo;
  await x.c.save();
  // Versión (Ampliación 2 §4): a mano se juntan; la IA y lo demás quedan cada una con su resumen.
  await V.registrar(x.c, { user: user._id, rol: user.role, origen: origen || (/^ia:/.test(accion) ? 'ia' : 'mano'), resumen });
  // Para «Deshacer» se conservan los últimos 40 pasos (las versiones, todas).
  const viejas = await CuadernilloVersion.find({ cuadernillo: x.c._id, tipo: { $ne: 'version' } }).sort({ createdAt: -1 }).skip(40).select('_id').lean();
  if (viejas.length) await CuadernilloVersion.deleteMany({ _id: { $in: viejas.map(v => v._id) } });
  return r;
}

const imagenOk = (c) => (url) => (url.startsWith(`/archivos/${c.school}/cuadernillos/${c._id}/`) || url.startsWith('/archivos/banco/')) && fs.existsSync(path.join(PUB, url));

// POST /cuadernillos/:id/op { op, id, ... } — una operación del editor.
router.post('/:id/op', async (req, res) => {
  try {
    const x = await cargar(req, res, { editar: true });
    if (!x) return;
    const b = req.body || {}, ctx = { imagenOk: imagenOk(x.c) };
    const r = await guardarCambio(x, res.locals.user, str(b.op).slice(0, 20), (C) => {
      switch (b.op) {
        case 'reemplazar': return S.reemplazar(C, str(b.id), b.nuevo || {}, ctx);
        case 'agregar':    return S.agregar(C, { despuesDe: b.despuesDe ? str(b.despuesDe) : null, capitulo: str(b.capitulo), bloque: b.bloque, ejercicio: b.ejercicio }, ctx);
        case 'borrar':     return S.borrar(C, str(b.id));
        case 'duplicar':   return S.duplicar(C, str(b.id));
        case 'mover':      return S.mover(C, str(b.id), Number(b.dir));
        case 'ajustar':    return S.ajustar(C, str(b.id), b.opciones || {});
        case 'titulo': {
          C.titulo = str(b.titulo).trim().slice(0, 120) || C.titulo;
          C.subtitulo = str(b.subtitulo).trim().slice(0, 240);
          return true;
        }
        default: throw new S.ErrorEditor('Operación desconocida');
      }
    });
    res.json({ ok: true, piezas: x.c.piezas, version: x.c.version, nuevo: r && r.id ? r.id : null });
  } catch (err) {
    if (err instanceof S.ErrorEditor) return res.status(400).json({ error: err.message });
    logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar el cambio' });
  }
});

// POST /cuadernillos/:id/plantilla { plantilla }
router.post('/:id/plantilla', async (req, res) => {
  try {
    const x = await cargar(req, res, { editar: true });
    if (!x) return;
    const pl = str((req.body || {}).plantilla);
    if (!S.PLANTILLAS[pl]) return res.status(400).json({ error: 'Diseño desconocido' });
    x.c.plantilla = pl; await x.c.save();
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo cambiar el diseño' }); }
});

// POST /cuadernillos/:id/deshacer — vuelve a la versión anterior.
router.post('/:id/deshacer', async (req, res) => {
  try {
    const x = await cargar(req, res, { editar: true });
    if (!x) return;
    const v = await CuadernilloVersion.findOne({ cuadernillo: x.c._id, tipo: { $ne: 'version' } }).sort({ createdAt: -1, _id: -1 });
    if (!v) return res.status(400).json({ error: 'No hay nada para deshacer.' });
    x.c.piezas = v.piezas; x.c.markModified('piezas'); x.c.titulo = v.piezas.titulo || x.c.titulo; x.c.version += 1;
    await x.c.save(); await v.deleteOne();
    await V.registrar(x.c, { user: res.locals.user._id, rol: res.locals.user.role, origen: 'mano' });
    res.json({ ok: true, piezas: x.c.piezas, version: x.c.version, historial: await CuadernilloVersion.countDocuments({ cuadernillo: x.c._id, tipo: { $ne: 'version' } }) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo deshacer' }); }
});

// ── Versiones (Ampliación 2 §4) ──────────────────────────────────────────────────────────────
async function novedadBiblioteca(c) {
  if (!c.course || !c.base) return null;
  const lib = await Cuadernillo.findOne({ _id: c.base, course: null, estado: 'biblioteca' }).select('piezas version titulo').lean();
  if (!lib || lib.version <= (c.baseVersion || 0)) return null;
  const nuevos = V.nuevosDeBiblioteca(c, lib);
  return nuevos.length ? { bloques: nuevos.length, capitulos: [...new Set(nuevos.map(n => n.capTitulo))].slice(0, 6) } : null;
}

const versionVista = (v, nombres) => ({ id: String(v._id), numero: v.numero, nombre: v.nombre, origen: v.origen, origenTexto: V.ORIGEN[v.origen] || v.origen,
  resumen: v.resumen, autor: nombres.get(String(v.user)) || (v.origen === 'armador' ? 'Armador IA' : ''), rol: v.rol, fecha: v.actualizadoEl || v.createdAt, cambios: v.cambios });

router.get('/:id/versiones', async (req, res) => {
  try {
    const x = await cargar(req, res, { editar: true });
    if (!x) return;
    await V.asegurarInicial(x.c, res.locals.user._id);
    const vs = await CuadernilloVersion.find({ cuadernillo: x.c._id, tipo: 'version' }).sort({ numero: -1 }).select('-piezas').limit(300).lean();
    const User = require('../models/User');
    const us = await User.find({ _id: { $in: [...new Set(vs.map(v => String(v.user)).filter(id => mongoose.isValidObjectId(id)))] } }).select('name').lean();
    const nombres = new Map(us.map(u => [String(u._id), u.name]));
    res.json({ versiones: vs.map(v => versionVista(v, nombres)), novedadBiblioteca: await novedadBiblioteca(x.c) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo cargar' }); }
});

// Guardar versión con nombre («Antes del examen de diciembre»).
router.post('/:id/versiones', async (req, res) => {
  try {
    const x = await cargar(req, res, { editar: true });
    if (!x) return;
    const nombre = str((req.body || {}).nombre).trim().slice(0, 80);
    if (!nombre) return res.status(400).json({ error: 'Escribí un nombre para la versión.' });
    await V.asegurarInicial(x.c, res.locals.user._id);
    await V.registrar(x.c, { user: res.locals.user._id, rol: res.locals.user.role, origen: 'mano', nombre, resumen: 'Versión guardada con nombre' });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});

async function versionDe(x, vid) {
  if (!mongoose.isValidObjectId(vid)) return null;
  return CuadernilloVersion.findOne({ _id: vid, cuadernillo: x.c._id, tipo: 'version' }).lean();
}

// Ver una versión (solo lectura) con lo que cambió respecto de la actual.
router.get('/:id/versiones/:vid/ver', async (req, res) => {
  try {
    const x = await cargar(req, res, { editar: true, html: true });
    if (!x) return;
    const v = await versionDe(x, req.params.vid);
    if (!v) return res.status(404).send('Versión no encontrada');
    const d = V.comparar(v.piezas, x.c.piezas);
    const clave = req.query.clave === '1';
    const piezas = clave ? v.piezas : S.paraAlumno(v.piezas);
    const resumen = d.total ? d.capitulos.map(c => `${R.esc(c.titulo)}: ${[c.agregados && `${c.agregados} agregado${c.agregados > 1 ? 's' : ''} después`, c.borrados && `${c.borrados} borrado${c.borrados > 1 ? 's' : ''} después`, c.cambiados && `${c.cambiados} cambiado${c.cambiados > 1 ? 's' : ''} después`].filter(Boolean).join(', ')}`).join(' · ') : 'Igual a la actual.';
    const barraV = `<div class="cbarra" style="position:sticky;top:0;z-index:9;background:#3c2a00;color:#fff;padding:10px 14px;font:500 13px Inter,sans-serif;display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:center">
      <style>@media print{.cbarra{display:none!important}} .cbarra a,.cbarra button{color:#fff;text-decoration:none;border:1px solid #a18f6a;border-radius:16px;padding:6px 12px;background:none;font:inherit;cursor:pointer}</style>
      <b>Versión ${v.numero}${v.nombre ? ' · «' + R.esc(v.nombre) + '»' : ''}</b><span style="opacity:.85">${R.esc(V.ORIGEN[v.origen] || v.origen)} · ${R.esc(v.resumen || '')}</span>
      <span style="opacity:.85">Desde esta versión hasta hoy: ${resumen}</span>
      <a href="/cuadernillos/${x.c._id}/versiones/${v._id}/ver${clave ? '' : '?clave=1'}">${clave ? 'Edición del alumno' : 'Edición del docente'}</a>
      <button type="button" onclick="window.print()">Imprimir</button></div>`;
    res.set('Cache-Control', 'no-store').send(R.documento(piezas, { clave, plantilla: x.c.plantilla, css: css(x.c.plantilla), script: script(), escuela: res.locals.school ? res.locals.school.name : '', logo: logoEscuela(), barra: barraV }));
  } catch (err) { logDeRuta(err, res); res.status(500).send('Error del servidor'); }
});

// Volver a una versión: queda como una versión nueva (y se puede deshacer).
router.post('/:id/versiones/:vid/volver', async (req, res) => {
  try {
    const x = await cargar(req, res, { editar: true });
    if (!x) return;
    const v = await versionDe(x, req.params.vid);
    if (!v) return res.status(404).json({ error: 'Versión no encontrada' });
    await guardarCambio(x, res.locals.user, 'volver', (C) => { Object.keys(C).forEach(k => delete C[k]); Object.assign(C, JSON.parse(JSON.stringify(v.piezas))); return true; },
      { origen: 'restaurar', resumen: `Volvió a la versión ${v.numero}${v.nombre ? ' «' + v.nombre + '»' : ''}` });
    x.c.titulo = x.c.piezas.titulo || x.c.titulo; await x.c.save();
    res.json({ ok: true, piezas: x.c.piezas, version: x.c.version });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo volver a esa versión' }); }
});

// Novedades de la biblioteca: sumar a la copia del docente los bloques nuevos (lo suyo no se toca).
router.post('/:id/biblioteca/sumar', async (req, res) => {
  try {
    const x = await cargar(req, res, { editar: true });
    if (!x) return;
    if (!x.c.course || !x.c.base) return res.status(400).json({ error: 'Este cuadernillo no salió de la biblioteca.' });
    const lib = await Cuadernillo.findOne({ _id: x.c.base, course: null, estado: 'biblioteca' }).lean();
    if (!lib) return res.status(404).json({ error: 'El cuadernillo de la biblioteca ya no está.' });
    const nuevos = V.nuevosDeBiblioteca(x.c, lib);
    let n = 0;
    if (nuevos.length) await guardarCambio(x, res.locals.user, 'biblioteca', (C) => { n = V.sumarDeBiblioteca(C, lib, nuevos); return n; },
      { origen: 'biblioteca', resumen: `+${nuevos.length} bloque${nuevos.length > 1 ? 's' : ''} nuevo${nuevos.length > 1 ? 's' : ''} de la biblioteca` });
    x.c.baseVersion = lib.version; x.c.baseIds = V.idsDe(lib.piezas); await x.c.save();
    res.json({ ok: true, sumados: n, piezas: x.c.piezas, version: x.c.version });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo sumar' }); }
});
router.post('/:id/biblioteca/ignorar', async (req, res) => {
  try {
    const x = await cargar(req, res, { editar: true });
    if (!x || !x.c.base) return x ? res.status(400).json({ error: 'No salió de la biblioteca' }) : undefined;
    const lib = await Cuadernillo.findById(x.c.base).select('piezas version').lean();
    if (lib) { x.c.baseVersion = lib.version; x.c.baseIds = V.idsDe(lib.piezas); await x.c.save(); }
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo' }); }
});

// POST /cuadernillos/:id/imagen — sube una imagen (se guarda optimizada en WebP, máx. 1600 px).
const subida = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, /^image\/(jpeg|png|webp)$/.test(file.mimetype)) });
router.post('/:id/imagen', subida.single('imagen'), async (req, res) => {
  try {
    const x = await cargar(req, res, { editar: true });
    if (!x) return;
    if (!req.file) return res.status(400).json({ error: 'Elegí una imagen JPG, PNG o WebP de hasta 8 MB.' });
    const sharp = require('sharp');
    const dir = path.join(ARCHIVOS, String(x.c.school), 'cuadernillos', String(x.c._id));
    fs.mkdirSync(dir, { recursive: true });
    const nombre = crypto.randomUUID() + '.webp';
    let info;
    try { info = await sharp(req.file.buffer).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(dir, nombre)); }
    catch (e) { return res.status(400).json({ error: 'No se pudo leer la imagen.' }); }
    res.json({ ok: true, url: `/archivos/${x.c.school}/cuadernillos/${x.c._id}/${nombre}`, ancho: info.width, alto: info.height });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo subir la imagen' }); }
});

// POST /cuadernillos/:id/ia { accion, id, ... } — ayudas de la IA para un bloque o ejercicio.
router.post('/:id/ia', async (req, res) => {
  try {
    const x = await cargar(req, res, { editar: true });
    if (!x) return;
    if (!x.course) return res.status(400).json({ error: 'En la biblioteca, la IA se usa desde el Armador IA.' });
    if (!IA.configurada()) return res.status(503).json({ error: 'La IA no está configurada en el servidor.' });
    const u = res.locals.user;
    if (await I.pedidosHoy(u._id) >= I.topes(res.locals.school).diario) return res.status(429).json({ error: 'Llegaste al tope de pedidos de hoy.' });
    if (!(await I.puedeGastar(x.c.school))) return res.status(429).json({ error: 'La escuela llegó al tope mensual de IA.' });
    const b = req.body || {};
    const armado = CI.armarPedido(x.c.piezas, { accion: str(b.accion), id: str(b.id), cantidad: Number(b.cantidad) || 0, tipo: str(b.tipo), texto: str(b.texto).slice(0, 500), materia: x.course.name });
    if (armado.error) return res.status(400).json({ error: armado.error });
    const r = await IA.pedirJson(armado.mensajes, { maxTokens: 2500, temperature: 0.6, timeoutMs: 90000 });
    const reg = { school: x.c.school, course: x.course._id, user: u._id, materia: x.course.name,
      pedido: { tipo: 'cuadernillo', tema: armado.resumen, indicaciones: str(b.texto).slice(0, 400) },
      conversacion: armado.mensajes.map(m => ({ rol: m.role, texto: m.content })).concat(r.ok ? [{ rol: 'ia', texto: JSON.stringify(r.json) }] : []),
      tokensEntrada: r.uso ? r.uso.entrada : 0, tokensSalida: r.uso ? r.uso.salida : 0, costo: r.uso ? r.uso.costo : 0 };
    if (!r.ok) { await IdeaPedido.create({ ...reg, estado: 'error', error: r.error || 'falló' }); return res.status(502).json({ error: 'La IA no respondió. Probá de nuevo.' }); }
    const ctx = { imagenOk: imagenOk(x.c) };
    let nuevo;
    try {
      nuevo = await guardarCambio(x, u, 'ia:' + armado.accion, (C) => CI.aplicar(C, armado, r.json, ctx));
    } catch (e) {
      await IdeaPedido.create({ ...reg, estado: 'error', error: e.message });
      if (e instanceof S.ErrorEditor) return res.status(422).json({ error: 'La IA devolvió algo que no sirve. Probá de nuevo o con otras indicaciones.' });
      throw e;
    }
    await IdeaPedido.create({ ...reg, estado: 'creada', respuesta: r.json });
    res.json({ ok: true, piezas: x.c.piezas, version: x.c.version, nuevo: nuevo && nuevo.id ? nuevo.id : null, quedan: Math.max(0, I.topes(res.locals.school).diario - await I.pedidosHoy(u._id)) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo completar el pedido' }); }
});

// POST /cuadernillos/:id/publicar — deja la versión del alumno (sin clave ni bloques ocultos)
// adjunta a una actividad borrador oculta de la materia. Si ya estaba publicada, la actualiza.
router.post('/:id/publicar', async (req, res) => {
  try {
    const x = await cargar(req, res, { editar: true });
    if (!x) return;
    if (!x.course) return res.status(400).json({ error: 'Los cuadernillos de la biblioteca no se publican: cada docente publica su copia.' });
    const piezas = S.paraAlumno(x.c.piezas);
    const html = R.documento(piezas, { clave: false, plantilla: x.c.plantilla, css: css(x.c.plantilla), script: script(), escuela: res.locals.school ? res.locals.school.name : '', logo: logoEscuela(),
      barra: '<div class="cbarra" style="position:sticky;top:0;z-index:9;text-align:center;background:#202124;padding:10px"><style>@media print{.cbarra{display:none}}</style><button type="button" onclick="window.print()" style="background:#1a73e8;color:#fff;border:0;border-radius:16px;padding:8px 16px;font:600 14px Inter,sans-serif;cursor:pointer">Imprimir / guardar PDF</button></div>' });
    const dir = path.join(ARCHIVOS, String(x.c.school), 'cuadernillos', String(x.c._id));
    fs.mkdirSync(dir, { recursive: true });
    const nombre = `cuadernillo-v${x.c.version}.html`;
    fs.writeFileSync(path.join(dir, nombre), html);
    const adj = { type: 'file', name: `${x.c.titulo.slice(0, 80)}.html`, url: `/archivos/${x.c.school}/cuadernillos/${x.c._id}/${nombre}`, mime: 'text/html' };
    let act = x.c.activity ? await Activity.findOne({ _id: x.c.activity, course: x.course._id }) : null;
    const actualizado = !!act;
    if (act) { act.attachments = [adj]; await act.save(); }
    else {
      act = await Activity.create({ course: x.course._id, author: res.locals.user._id, title: `Cuadernillo: ${x.c.titulo}`.slice(0, 200),
        description: `${x.c.piezas.subtitulo || ''}\n\nAbrí el adjunto para leerlo o imprimirlo («Imprimir / guardar PDF»).`.trim(), type: 'tarea', points: null,
        visibleOverride: false, availableFrom: new Date(), attachments: [adj] });
    }
    x.c.activity = act._id; x.c.estado = 'publicado'; x.c.publicadoEn = new Date(); await x.c.save();
    res.json({ ok: true, activity: String(act._id), actualizado });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo publicar' }); }
});

// DELETE /cuadernillos/:id — borra una copia propia (la actividad publicada queda).
router.delete('/:id', async (req, res) => {
  try {
    const x = await cargar(req, res, { editar: true });
    if (!x) return;
    await CuadernilloVersion.deleteMany({ cuadernillo: x.c._id });
    await x.c.deleteOne();
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo borrar' }); }
});

module.exports = router;
module.exports._ = { corresponde, script, css };
