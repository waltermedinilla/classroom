// Base de conocimiento del docente (specs/base-conocimiento.spec.md): subir archivos propios (B4:
// solo los ve él), buscar en provincia + escuela + propios, y preguntarle a la IA con citas.
const express  = require('express');
const mongoose = require('mongoose');
const multer   = require('multer');
const path     = require('path');
const fs       = require('fs');
const crypto   = require('crypto');

const DocumentoTexto = require('../models/DocumentoTexto');
const BaseFragmento  = require('../models/BaseFragmento');
const BaseConsulta   = require('../models/BaseConsulta');
const ArmadorFuente  = require('../models/ArmadorFuente');
const { requireAuth }       = require('../middleware/auth');
const { requireModuloPara } = require('../middleware/modulos');
const { opcionActiva }      = require('../config/modulos');
const { logDeRuta }         = require('../middleware/route-log');
const E   = require('../services/motor/extraer');
const MOT = require('../services/motor');
const BI  = require('../services/base/indice');
const BB  = require('../services/base/buscar');
const IA  = require('../services/ia/texto');
const I   = require('../services/ideas');

const router = express.Router();
const moduloIdeas = requireModuloPara('ideas');
router.use(requireAuth, (req, res, next) => moduloIdeas(req, res, (e) => {
  if (e) return next(e);
  if (!res.locals.school || !opcionActiva(res.locals.school, 'ideas', 'base')) return res.status(404).json({ error: 'La base de conocimiento no está habilitada en esta escuela.' });
  if (res.locals.user.role === 'student') return res.status(403).json({ error: 'Solo para docentes.' });
  next();
}));
const valido = (id) => mongoose.isValidObjectId(id);
const RAIZ = path.join(__dirname, '..');
const yo = (res) => res.locals.user._id, escuela = (res) => res.locals.school._id;

// B5: espacio por docente y por escuela (ajustes del superadmin).
async function espacio(res) {
  const aj = await BI.ajustes();
  const [mio, esc] = await Promise.all([
    DocumentoTexto.aggregate([{ $match: { owner: yo(res), ambito: 'docente' } }, { $group: { _id: null, b: { $sum: '$bytes' } } }]),
    DocumentoTexto.aggregate([{ $match: { school: escuela(res), ambito: 'docente' } }, { $group: { _id: null, b: { $sum: '$bytes' } } }]),
  ]);
  return { usado: mio[0] ? mio[0].b : 0, tope: aj.mbDocente * 1048576, escuela: esc[0] ? esc[0].b : 0, topeEscuela: aj.gbEscuela * 1073741824 };
}

router.get('/', (req, res) => res.render('base/index', { iaLista: IA.configurada() }));

// Mis archivos.
router.get('/mios', async (req, res) => {
  try {
    const docs = await DocumentoTexto.find({ owner: yo(res), ambito: 'docente' }).select('nombre estado indice paginas bytes detalle createdAt').sort({ createdAt: -1 }).lean();
    const frag = await BaseFragmento.aggregate([{ $match: { owner: yo(res), ambito: 'docente' } }, { $group: { _id: '$origen.id', n: { $sum: 1 } } }]);
    const nf = new Map(frag.map(x => [String(x._id), x.n]));
    res.json({ archivos: docs.map(d => ({ id: String(d._id), nombre: d.nombre, estado: d.estado, indice: d.indice, paginas: d.paginas, bytes: d.bytes, fragmentos: nf.get(String(d._id)) || 0, detalle: d.detalle, creado: d.createdAt })),
      espacio: await espacio(res) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo cargar' }); }
});

const subida = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => { const d = path.join(RAIZ, 'archivos', 'base', String(req.res.locals.school._id), String(req.res.locals.user._id)); fs.mkdirSync(d, { recursive: true }); cb(null, d); },
    filename: (req, file, cb) => cb(null, crypto.randomUUID() + (path.extname(file.originalname || '').toLowerCase().replace(/[^.\w]/g, '') || '')),
  }),
  limits: { fileSize: 100 * 1024 * 1024, files: 10 },
  fileFilter: (req, file, cb) => cb(null, !!E.tipoDe(file.originalname, file.mimetype)),
});
router.post('/subir', (req, res) => subida.array('archivos', 10)(req, res, async (err) => {
  const borrar = () => (req.files || []).forEach(f => fs.rm(f.path, () => {}));
  try {
    if (err) { borrar(); return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Cada archivo puede pesar hasta 100 MB.' : 'No se pudo subir.' }); }
    if (!req.files || !req.files.length) return res.status(400).json({ error: 'Elegí archivos PDF, Word, PowerPoint, planillas, imágenes o texto.' });
    const e = await espacio(res), total = req.files.reduce((a, f) => a + f.size, 0);
    if (e.usado + total > e.tope) { borrar(); return res.status(413).json({ error: `No te alcanza el espacio: usás ${Math.round(e.usado / 1048576)} MB de ${Math.round(e.tope / 1048576)} MB.` }); }
    if (e.escuela + total > e.topeEscuela) { borrar(); return res.status(413).json({ error: 'La escuela llegó a su espacio para la base de conocimiento. Avisale al administrador.' }); }
    for (const f of req.files) {
      const rel = path.relative(RAIZ, f.path).split(path.sep).join('/');
      await DocumentoTexto.create({ school: escuela(res), owner: yo(res), ambito: 'docente', origen: 'base', nombre: Buffer.from(f.originalname, 'latin1').toString('utf8').slice(0, 160),
        url: rel, mime: f.mimetype, bytes: f.size, pedidoPor: yo(res), estado: 'pendiente' });
    }
    MOT.despertar();
    res.json({ ok: true, n: req.files.length });
  } catch (e2) { borrar(); logDeRuta(e2, res); res.status(500).json({ error: 'No se pudieron subir' }); }
}));

router.post('/:id/borrar', async (req, res) => {
  try {
    const d = valido(req.params.id) && await DocumentoTexto.findOne({ _id: req.params.id, owner: yo(res), ambito: 'docente' });
    if (!d) return res.status(404).json({ error: 'No existe' });
    const ruta = MOT.rutaDe(d.url);
    if (ruta) fs.rm(ruta, () => {});
    await BI.borrarOrigen('documento', d._id);   // BC-R3: fragmentos y caché
    await d.deleteOne();
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo borrar' }); }
});

// Buscar (sin IA salvo el vector de la consulta, que cuesta fracciones de centavo y queda en caché).
router.get('/buscar', async (req, res) => {
  try {
    const filtro = ['todo', 'provincia', 'escuela', 'mios'].includes(req.query.filtro) ? req.query.filtro : 'todo';
    const r = await BB.buscar({ q: req.query.q, school: escuela(res), user: yo(res), filtro, limite: 10 });
    res.json({ resultados: r.map(({ texto, updatedAt, ...x }) => x) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo buscar' }); }
});

// Preguntar a la IA: respuesta con citas [n]. Cuenta en el gasto de IA de la escuela.
router.post('/preguntar', async (req, res) => {
  try {
    const q = String((req.body || {}).q || '').trim().slice(0, 300);
    if (q.length < 4) return res.status(400).json({ error: 'Escribí la pregunta.' });
    if (!IA.configurada()) return res.status(503).json({ error: 'La IA no está configurada.' });
    if (!(await I.puedeGastar(escuela(res)))) return res.status(429).json({ error: 'La escuela llegó al tope mensual de IA.' });
    const filtro = ['todo', 'provincia', 'escuela', 'mios'].includes((req.body || {}).filtro) ? req.body.filtro : 'todo';
    const aj = await BI.ajustes();
    const r = await BB.preguntar({ q, school: escuela(res), user: yo(res), filtro, modelo: IA.modelo(), diasCache: aj.cacheDias,
      pedir: (m) => IA.pedirJson(m, { maxTokens: 900, temperature: 0.2 }) });
    await BaseConsulta.create({ school: escuela(res), user: yo(res), pregunta: q, fuentes: (r.fuentes || []).length, cache: !!r.cache, costo: r.costo || 0, error: r.error || '' });
    if (r.error) return res.status(502).json({ error: 'La IA no respondió. Probá de nuevo.', fuentes: r.fuentes });
    res.json(r);
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo preguntar' }); }
});

// Abrir la fuente de un resultado, en su página. Se vuelve a controlar el alcance (BC-R1).
router.get('/abrir/:frag', async (req, res) => {
  try {
    const f = valido(req.params.frag) && await BaseFragmento.findOne({ $and: [{ _id: req.params.frag }, BB.alcance({ school: escuela(res), user: yo(res) })] }).select('origen pagina hash ambito').lean();
    if (!f) return res.status(404).send('No encontrado');
    const pag = f.pagina ? `#page=${f.pagina}` : '';
    if (f.origen.tipo === 'cuadernillo') return res.redirect(`/cuadernillos/${f.origen.id}/ver`);
    if (f.origen.tipo === 'libro') {
      const L = await ArmadorFuente.findById(f.origen.id).lean();
      if (!L) return res.status(404).send('El archivo ya no está');
      return res.redirect(`/base/archivo/libro/${L._id}${pag}`);
    }
    const d = await DocumentoTexto.findById(f.origen.id).select('url owner ambito').lean();
    if (!d) return res.status(404).send('El archivo ya no está');
    if (d.ambito === 'docente') return res.redirect(`/base/archivo/doc/${d._id}${pag}`);
    return res.redirect(d.url + pag);   // DCP: ya es público
  } catch (err) { logDeRuta(err, res); res.status(500).send('No se pudo abrir'); }
});

// Archivos que no están en public/: un archivo propio (solo su dueño) o un libro asignado a la escuela.
router.get('/archivo/:tipo/:id', async (req, res) => {
  try {
    if (!valido(req.params.id)) return res.status(404).send('No encontrado');
    let ruta = null, nombre = 'archivo';
    if (req.params.tipo === 'doc') {
      const d = await DocumentoTexto.findOne({ _id: req.params.id, owner: yo(res), ambito: 'docente' }).lean();
      if (d) { ruta = MOT.rutaDe(d.url); nombre = d.nombre; }
    } else if (req.params.tipo === 'libro') {
      const L = await ArmadorFuente.findOne({ _id: req.params.id, escuelas: escuela(res) }).lean();
      if (L) { ruta = path.join(RAIZ, L.url); nombre = L.nombre; }
    }
    if (!ruta || !fs.existsSync(ruta)) return res.status(404).send('No encontrado');
    res.set('Cache-Control', 'private, no-store');
    res.set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(nombre)}`);
    res.sendFile(ruta);
  } catch (err) { logDeRuta(err, res); res.status(500).send('No se pudo abrir'); }
});

module.exports = router;
