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

const router = express.Router();
router.use(requireAuth, requireSuperAdmin);
const valido = (id) => mongoose.isValidObjectId(id);
const str = (x) => (x == null ? '' : String(x));

async function escuelaElegida(req) {
  const escuelas = await School.find().select('name modules').sort({ name: 1 }).lean();
  const id = valido(req.query.escuela || req.body?.escuela) ? String(req.query.escuela || req.body.escuela) : (escuelas[0] && String(escuelas[0]._id));
  return { escuelas, escuela: escuelas.find(e => String(e._id) === id) || null };
}

router.get('/', async (req, res) => {
  try {
    const { escuelas, escuela } = await escuelaElegida(req);
    let datos = null;
    if (escuela) {
      const sid = escuela._id;
      const filtro = { school: sid };
      if (valido(req.query.docente)) filtro.user = new mongoose.Types.ObjectId(req.query.docente);
      const desde = new Date(Date.now() - 31 * 24 * 3600 * 1000);
      const [pedidos, porDocente, consumo, estados, curriculares, herramientas] = await Promise.all([
        IdeaPedido.find(filtro).sort({ createdAt: -1 }).limit(60).populate('user', 'name').lean(),
        IdeaPedido.aggregate([{ $match: { school: sid, createdAt: { $gte: desde } } },
          { $group: { _id: { user: '$user', tipo: '$pedido.tipo' }, n: { $sum: 1 }, creadas: { $sum: { $cond: [{ $eq: ['$estado', 'creada'] }, 1, 0] } },
            descartadas: { $sum: { $cond: [{ $eq: ['$estado', 'descartada'] }, 1, 0] } }, costo: { $sum: '$costo' }, temas: { $push: '$pedido.tema' } } }]),
        I.consumoMes(sid),
        DocumentoTexto.aggregate([{ $match: { school: sid } }, { $group: { _id: '$estado', n: { $sum: 1 }, tokens: { $sum: '$tokens' }, ficha: { $sum: '$fichaTokens' } } }]),
        DocumentoTexto.find({ school: sid, origen: 'curricular' }).select('orientacion nombre estado').lean(),
        E.herramientas(),
      ]);
      const User = require('../models/User');
      const nombres = new Map((await User.find({ _id: { $in: porDocente.map(p => p._id.user) } }).select('name').lean()).map(u => [String(u._id), u.name]));
      const docentes = new Map();
      for (const p of porDocente) {
        const k = String(p._id.user);
        const d = docentes.get(k) || { id: k, nombre: nombres.get(k) || '—', n: 0, creadas: 0, descartadas: 0, costo: 0, tipos: {}, temas: [] };
        d.n += p.n; d.creadas += p.creadas; d.descartadas += p.descartadas; d.costo += p.costo; d.tipos[p._id.tipo] = p.n; d.temas.push(...p.temas);
        docentes.set(k, d);
      }
      datos = { pedidos, docentes: [...docentes.values()].sort((a, b) => b.n - a.n), consumo, topes: I.topes(escuela), estados, curriculares, herramientas,
        docentesActivos: docentes.size, convertidas: pedidos.length ? Math.round(100 * pedidos.filter(p => p.estado === 'creada').length / pedidos.length) : 0 };
    }
    res.render('superadmin/ideas', { activePage: 'ideas', escuelas, escuela, datos, iaConfigurada: IA.configurada(), ocrProveedor: ocrP.configurado(),
      tipos: I.TIPOS, docenteFiltro: str(req.query.docente) });
  } catch (err) { logDeRuta(err, res); res.status(500).send('Error del servidor'); }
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

module.exports = router;
