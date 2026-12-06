// Superadmin → Ideas IA (specs/ideas-con-ia.spec.md, "Lo que ve Walter", y
// specs/motor-documentos.spec.md): todas las peticiones, hacia dónde va cada docente, consumo y
// topes (D3), herramientas del motor, procesar lo ya subido (D-M2) y el diseño curricular (D2).
const express  = require('express');
const mongoose = require('mongoose');
const multer   = require('multer');
const path     = require('path');
const fs       = require('fs');
const crypto   = require('crypto');

const School         = require('../models/School');
const Activity       = require('../models/Activity');
const Course         = require('../models/Course');
const DocumentoTexto = require('../models/DocumentoTexto');
const IdeaPedido     = require('../models/IdeaPedido');
const Cuadernillo    = require('../models/Cuadernillo');
const { requireAuth }       = require('../middleware/auth');
const { requireSuperAdmin } = require('../middleware/superadmin');
const { logAudit }   = require('../middleware/audit');
const { logDeRuta }  = require('../middleware/route-log');
const { invalidateSchool } = require('../middleware/cache');
const IA    = require('../services/ia/texto');
const I     = require('../services/ideas');
const motor = require('../services/motor');
const E     = require('../services/motor/extraer');
const ocrP  = require('../services/motor/ocrProveedor');
const CS    = require('../services/cuadernillo');
const PLAN  = require('../config/dcpMaterias');

const router = express.Router();
router.use(requireAuth, requireSuperAdmin);
const valido = (id) => mongoose.isValidObjectId(id);
const str = (x) => (x == null ? '' : String(x));

async function escuelaElegida(req) {
  const escuelas = await School.find().select('name modules').sort({ name: 1 }).lean();
  const id = valido(req.query.escuela || req.body?.escuela) ? String(req.query.escuela || req.body.escuela) : (escuelas[0] && String(escuelas[0]._id));
  return { escuelas, escuela: escuelas.find(e => String(e._id) === id) || null };
}

// Datos de Ideas IA de una escuela (peticiones, docentes, consumo, topes, motor, DCP, plan y
// biblioteca). Los usa el Centro de IA (routes/superadminIA.js).
async function datosIdeas(escuela, docente) {
  let datos = null, plan = null;
  {
      const sid = escuela._id;
      const filtro = { school: sid };
      if (valido(docente)) filtro.user = new mongoose.Types.ObjectId(docente);
      const desde = new Date(Date.now() - 31 * 24 * 3600 * 1000);
      const [pedidos, porDocente, consumo, estados, curriculares, herramientas] = await Promise.all([
        IdeaPedido.find(filtro).sort({ createdAt: -1 }).limit(60).populate('user', 'name').lean(),
        IdeaPedido.aggregate([{ $match: { school: sid, createdAt: { $gte: desde } } },
          { $group: { _id: { user: '$user', tipo: '$pedido.tipo' }, n: { $sum: 1 }, creadas: { $sum: { $cond: [{ $eq: ['$estado', 'creada'] }, 1, 0] } },
            descartadas: { $sum: { $cond: [{ $eq: ['$estado', 'descartada'] }, 1, 0] } }, costo: { $sum: '$costo' }, temas: { $push: '$pedido.tema' } } }]),
        I.consumoMes(sid),
        DocumentoTexto.aggregate([{ $match: { school: sid } }, { $group: { _id: '$estado', n: { $sum: 1 }, tokens: { $sum: '$tokens' }, ficha: { $sum: '$fichaTokens' } } }]),
        DocumentoTexto.find({ school: sid, origen: 'curricular' }).select('orientacion nombre estado url').lean(),
        E.herramientas(),
      ]);
      // Cuadernillos de la biblioteca (specs/cuadernillo-ia.spec.md) y cuántas copias hicieron los docentes.
      const biblioteca = await Cuadernillo.find({ school: sid, course: null }).select('titulo estado materiaClave planMateria plantilla piezas.capitulos createdAt').sort({ createdAt: -1 }).lean();
      const copias = await Cuadernillo.aggregate([{ $match: { school: sid, base: { $in: biblioteca.map(b => b._id) } } }, { $group: { _id: '$base', n: { $sum: 1 }, publicados: { $sum: { $cond: [{ $eq: ['$estado', 'publicado'] }, 1, 0] } } } }]);
      const nCopias = new Map(copias.map(c => [String(c._id), c]));
      plan = armarPlan(escuela, biblioteca, nCopias, curriculares);
      const User = require('../models/User');
      const nombres = new Map((await User.find({ _id: { $in: porDocente.map(p => p._id.user) } }).select('name').lean()).map(u => [String(u._id), u.name]));
      const docentes = new Map();
      for (const p of porDocente) {
        const k = String(p._id.user);
        const d = docentes.get(k) || { id: k, nombre: nombres.get(k) || '—', n: 0, creadas: 0, descartadas: 0, costo: 0, tipos: {}, temas: [] };
        d.n += p.n; d.creadas += p.creadas; d.descartadas += p.descartadas; d.costo += p.costo; d.tipos[p._id.tipo] = p.n; d.temas.push(...p.temas);
        docentes.set(k, d);
      }
      datos = { plan, cuadernillos: biblioteca.map(b => ({ id: String(b._id), titulo: b.titulo, revision: b.estado === 'revision', materiaClave: b.materiaClave, planMateria: b.planMateria ? (PLAN.MATERIAS[b.planMateria] || {}).nombre || '' : '', plantilla: b.plantilla, capitulos: (b.piezas.capitulos || []).length, fecha: b.createdAt, copias: (nCopias.get(String(b._id)) || {}).n || 0, publicados: (nCopias.get(String(b._id)) || {}).publicados || 0 })),
        cuadernilloActivo: !!(escuela.modules && escuela.modules.ideas && escuela.modules.ideas.cuadernillo), pedidos, docentes: [...docentes.values()].sort((a, b) => b.n - a.n), consumo, topes: I.topes(escuela), estados, curriculares, herramientas,
        docentesActivos: docentes.size, convertidas: pedidos.length ? Math.round(100 * pedidos.filter(p => p.estado === 'creada').length / pedidos.length) : 0 };
    }
  return datos;
}

// La pantalla vieja ahora vive en el Centro de IA (Walter, 2026-12-05: «una sola entrada»).
router.get('/', (req, res) => {
  const q = new URLSearchParams({ s: 'uso' });
  if (valido(req.query.escuela)) q.set('escuela', req.query.escuela);
  if (valido(req.query.docente)) q.set('docente', req.query.docente);
  res.redirect('/superadmin/ia?' + q.toString());
});

// Ver la conversación completa de un pedido.
router.get('/pedido/:id', async (req, res) => {
  if (!valido(req.params.id)) return res.status(404).json({ error: 'No existe' });
  const p = await IdeaPedido.findById(req.params.id).populate('user', 'name').lean();
  if (!p) return res.status(404).json({ error: 'No existe' });
  res.json({ docente: p.user ? p.user.name : '', materia: p.materia, pedido: p.pedido, conversacion: p.conversacion, respuesta: p.respuesta, estado: p.estado, costo: p.costo });
});

// Topes (D3).
router.post('/topes', async (req, res) => {
  try {
    const b = req.body || {};
    if (!valido(b.escuela)) return res.status(400).json({ error: 'Escuela inválida' });
    const n = (x, min, max) => { const v = Number(x); return Number.isFinite(v) && v >= min && v <= max ? v : null; };
    const set = {};
    if (n(b.topeDiario, 1, 500) != null) set['modules.ideas.topeDiario'] = n(b.topeDiario, 1, 500);
    if (n(b.topeMensualUsd, 0, 1000) != null) set['modules.ideas.topeMensualUsd'] = n(b.topeMensualUsd, 0, 1000);
    if (n(b.ocrMensualUsd, 0, 100) != null) set['modules.ideas.ocrMensualUsd'] = n(b.ocrMensualUsd, 0, 100);
    if (!Object.keys(set).length) return res.status(400).json({ error: 'Valores inválidos' });
    await School.updateOne({ _id: b.escuela }, { $set: set });
    invalidateSchool(b.escuela);
    logAudit(req, 'ideas.topes', [], set);
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});

// D-M2: procesar los archivos YA subidos, solo cuando el superadmin lo pide.
router.post('/procesar', async (req, res) => {
  try {
    const b = req.body || {};
    if (!valido(b.escuela)) return res.status(400).json({ error: 'Escuela inválida' });
    const cursos = await Course.find({ school: b.escuela }).select('_id').lean();
    const acts = await Activity.find({ course: { $in: cursos.map(c => c._id) }, 'attachments.type': 'file' }).select('course attachments').lean();
    let n = 0;
    for (const a of acts) n += await motor.registrarAdjuntos(a, b.escuela);
    logAudit(req, 'ideas.procesar', [], { archivos: n });
    res.json({ ok: true, archivos: n });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo encolar' }); }
});

router.post('/fichas', async (req, res) => {
  const b = req.body || {};
  if (!valido(b.escuela)) return res.status(400).json({ error: 'Escuela inválida' });
  if (!IA.configurada()) return res.status(503).json({ error: 'La IA no está configurada.' });
  const n = await motor.completarFichas(b.escuela, { puedeGastar: I.puedeGastar });
  res.json({ ok: true, fichas: n });
});

// D2: diseño curricular por escuela y orientación.
const ARCHIVOS = path.join(__dirname, '../public/archivos');
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => { const d = path.join(ARCHIVOS, 'curricular'); fs.mkdirSync(d, { recursive: true }); cb(null, d); },
    filename: (req, file, cb) => cb(null, crypto.randomUUID() + path.extname(file.originalname || '').toLowerCase().slice(0, 6)),
  }),
  limits: { fileSize: 40 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, /\.(pdf|docx?|odt)$/i.test(file.originalname || '')),
});
router.post('/curricular', upload.single('archivo'), async (req, res) => {
  try {
    const b = req.body || {};
    const orientacion = str(b.orientacion).replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!valido(b.escuela) || !orientacion || !req.file) return res.status(400).json({ error: 'Elegí la escuela, escribí la orientación y subí el archivo.' });
    await motor.registrar({ school: b.escuela, origen: 'curricular', orientacion, nombre: req.file.originalname,
      url: `/archivos/curricular/${req.file.filename}`, mime: req.file.mimetype, pedidoPor: res.locals.user._id });
    logAudit(req, 'ideas.curricular', [], { orientacion });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo subir' }); }
});

// ── Plan de cuadernillos (specs/cuadernillo-ia.spec.md, «Plan de cuadernillos») ─────────────────
const sinTilde = (x) => str(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// Arma el plan de una escuela: sus especialidades, el PDF del DCP de cada una, las materias por año y
// el estado de cada cuadernillo (en la biblioteca / en preparación / pendiente), con las copias.
function armarPlan(escuela, biblioteca, nCopias, curriculares) {
  const ideas = (escuela.modules && escuela.modules.ideas) || {};
  const sectores = (ideas.sectores || []).filter(s => PLAN.SECTORES[s]);
  const preparando = new Set(ideas.cuadernilloPreparando || []);
  const porMateria = new Map();
  for (const b of biblioteca) {
    const id = b.planMateria && PLAN.MATERIAS[b.planMateria] ? b.planMateria : null;
    if (id) { if (!porMateria.has(id)) porMateria.set(id, []); porMateria.get(id).push(b); }
  }
  const tot = { materias: 0, biblioteca: 0, preparando: 0, pendientes: 0, copias: 0 };
  const lista = sectores.map(sid => {
    const S = PLAN.SECTORES[sid];
    const dcp = curriculares.find(d => sinTilde(d.orientacion + ' ' + d.nombre).includes(S.claveDcp));
    const materias = S.materias.map(m => {
      // Lo que armó el Armador IA y está en revisión cuenta como «en preparación» (los docentes no lo ven).
      const todos = porMateria.get(m.id) || [];
      const libs = todos.filter(b => b.estado !== 'revision');
      const copias = libs.reduce((a, b) => a + ((nCopias.get(String(b._id)) || {}).n || 0), 0);
      const estado = libs.length ? 'biblioteca' : (preparando.has(m.id) || todos.length) ? 'preparando' : 'pendiente';
      return { ...m, campoNombre: PLAN.CAMPOS[m.campo], estado, copias, cuadernillos: libs.map(b => ({ id: String(b._id), titulo: b.titulo })) };
    });
    const c = { materias: materias.length, biblioteca: materias.filter(m => m.estado === 'biblioteca').length, preparando: materias.filter(m => m.estado === 'preparando').length };
    c.pendientes = c.materias - c.biblioteca - c.preparando;
    for (const k of ['materias', 'biblioteca', 'preparando', 'pendientes']) tot[k] += c[k];
    tot.copias += materias.reduce((a, m) => a + m.copias, 0);
    return { id: sid, nombre: S.nombre, icono: S.icono, color: S.color, dcp: dcp ? { url: dcp.url, nombre: dcp.nombre } : null, cuenta: c,
      anios: [3, 4, 5, 6].map(a => ({ anio: a, materias: materias.filter(m => m.anio === a) })).filter(x => x.materias.length) };
  });
  return { sectores: lista, totales: tot, disponibles: Object.entries(PLAN.SECTORES).map(([id, x]) => ({ id, nombre: x.nombre, activo: sectores.includes(id) })),
    materiasImport: lista.flatMap(s => s.anios.flatMap(a => a.materias.map(m => ({ id: m.id, texto: `${s.nombre} · ${m.anio}.° · ${m.nombre}` })))) };
}

// POST /superadmin/ideas/plan/sectores { escuela, sectores: [...] } — especialidades de la escuela.
router.post('/plan/sectores', async (req, res) => {
  try {
    const b = req.body || {};
    if (!valido(b.escuela)) return res.status(400).json({ error: 'Escuela no válida' });
    const sectores = (Array.isArray(b.sectores) ? b.sectores : []).map(str).filter(s => PLAN.SECTORES[s]);
    await School.updateOne({ _id: b.escuela }, { $set: { 'modules.ideas.sectores': [...new Set(sectores)] } });
    logAudit(req, 'ideas.plan.sectores', [], { sectores });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});

// POST /superadmin/ideas/plan/preparando { escuela, materia, on } — marcar «en preparación».
router.post('/plan/preparando', async (req, res) => {
  try {
    const b = req.body || {};
    if (!valido(b.escuela) || !PLAN.MATERIAS[str(b.materia)]) return res.status(400).json({ error: 'Materia no válida' });
    await School.updateOne({ _id: b.escuela }, b.on ? { $addToSet: { 'modules.ideas.cuadernilloPreparando': str(b.materia) } } : { $pull: { 'modules.ideas.cuadernilloPreparando': str(b.materia) } });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});

// Cuadernillos (specs/cuadernillo-ia.spec.md, D2): Walter importa los que arma Claude (JSON de piezas)
// en la biblioteca de una escuela; se muestran en las materias cuyo nombre tenga alguna de las claves.
const subidaJson = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, /\.json$/i.test(file.originalname || '')) });
router.post('/cuadernillos', subidaJson.single('archivo'), async (req, res) => {
  try {
    const b = req.body || {};
    const planMateria = PLAN.MATERIAS[str(b.planMateria)] ? str(b.planMateria) : '';
    // Si se eligió la materia del plan y no se escribieron claves, se usa el nombre de la materia.
    const clave = (str(b.materiaClave).replace(/\s+/g, ' ').trim() || (planMateria ? PLAN.MATERIAS[planMateria].nombre : '')).slice(0, 200);
    if (!valido(b.escuela) || !clave || !req.file) return res.status(400).json({ error: 'Elegí la escuela, la materia del plan (o escribí para qué materias es) y subí el archivo .json.' });
    let j;
    try { j = JSON.parse(req.file.buffer.toString('utf8')); } catch (e) { return res.status(400).json({ error: 'El archivo no es un JSON válido.' }); }
    const piezas = CS.normalizar(j);
    if (!piezas.capitulos.length) return res.status(400).json({ error: 'El cuadernillo no tiene capítulos.' });
    const pl = CS.PLANTILLAS[b.plantilla] ? b.plantilla : 'revista';
    const c = await Cuadernillo.create({ school: b.escuela, course: null, owner: null, estado: 'biblioteca', materiaClave: clave, planMateria, titulo: piezas.titulo, plantilla: pl, piezas, importadoPor: res.locals.user._id });
    await require('../services/cuadernilloVersiones').registrar(c, { user: res.locals.user._id, rol: 'superadmin', origen: 'importado', resumen: 'Cuadernillo importado a la biblioteca' });
    logAudit(req, 'ideas.cuadernillo.importar', [], { titulo: piezas.titulo, clave });
    res.json({ ok: true, id: String(c._id), titulo: piezas.titulo, capitulos: piezas.capitulos.length });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo importar' }); }
});
// Ver un cuadernillo de la biblioteca (con la clave) desde el superadmin.
router.get('/cuadernillos/:id/ver', async (req, res) => {
  try {
    if (!valido(req.params.id)) return res.status(404).send('No encontrado');
    const c = await Cuadernillo.findById(req.params.id).lean();
    if (!c) return res.status(404).send('No encontrado');
    const R = require('../public/js/cuadernillo/render');
    const { script, css } = require('./cuadernillos')._;
    const pl = CS.PLANTILLAS[req.query.plantilla] ? req.query.plantilla : c.plantilla;
    res.send(R.documento(c.piezas, { clave: req.query.clave !== '0', plantilla: pl, css: css(pl), script: script() }));
  } catch (err) { logDeRuta(err, res); res.status(500).send('Error del servidor'); }
});
router.post('/cuadernillos/:id/clave', async (req, res) => {
  try {
    const b = req.body || {};
    const set = {};
    if (b.materiaClave !== undefined) { const clave = str(b.materiaClave).replace(/\s+/g, ' ').trim().slice(0, 200); if (!clave) return res.status(400).json({ error: 'Escribí para qué materias es.' }); set.materiaClave = clave; }
    if (b.planMateria !== undefined) set.planMateria = PLAN.MATERIAS[str(b.planMateria)] ? str(b.planMateria) : '';
    if (!valido(req.params.id) || !Object.keys(set).length) return res.status(400).json({ error: 'Nada para guardar.' });
    await Cuadernillo.updateOne({ _id: req.params.id, course: null }, { $set: set });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});
router.post('/cuadernillos/:id/borrar', async (req, res) => {
  try {
    if (!valido(req.params.id)) return res.status(400).json({ error: 'Cuadernillo no válido' });
    const c = await Cuadernillo.findOneAndDelete({ _id: req.params.id, course: null });
    if (c) logAudit(req, 'ideas.cuadernillo.borrar', [], { titulo: c.titulo });
    res.json({ ok: true });   // Las copias de los docentes quedan (son suyas).
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo borrar' }); }
});

router.datosIdeas = datosIdeas;
router.escuelaElegida = escuelaElegida;
module.exports = router;
