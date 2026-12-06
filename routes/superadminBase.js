// Superadmin → Base de conocimiento (specs/base-conocimiento.spec.md): estado por escuela, base de
// la provincia (DCP), libros del Armador asignados a escuelas, caché y ajustes.
const express  = require('express');
const mongoose = require('mongoose');

const School         = require('../models/School');
const DocumentoTexto = require('../models/DocumentoTexto');
const BaseFragmento  = require('../models/BaseFragmento');
const BaseAjustes    = require('../models/BaseAjustes');
const BaseConsulta   = require('../models/BaseConsulta');
const IACache        = require('../models/IACache');
const ArmadorFuente  = require('../models/ArmadorFuente');
const ArmadorConexion = require('../models/ArmadorConexion');
const { requireAuth }       = require('../middleware/auth');
const { requireSuperAdmin } = require('../middleware/superadmin');
const { logAudit }          = require('../middleware/audit');
const { logDeRuta }         = require('../middleware/route-log');
const BI  = require('../services/base/indice');
const MOT = require('../services/motor');

const router = express.Router();
router.use(requireAuth, requireSuperAdmin);
const valido = (id) => mongoose.isValidObjectId(id);
const num = (x, def, min, max) => { const n = Number(x); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };

router.get('/', (req, res) => res.redirect('/superadmin/ia?viejo=base'));   // vive en el Centro de IA

router.get('/datos', async (req, res) => {
  try {
    const aj = await BI.ajustes();
    const mes = new Date(); mes.setDate(1); mes.setHours(0, 0, 0, 0);
    const [escuelas, porEscuela, docentes, prov, libros, conexiones, cache, consultas, sinVec, total] = await Promise.all([
      School.find().select('name').sort({ name: 1 }).lean(),
      BaseFragmento.aggregate([{ $match: { ambito: { $in: ['escuela', 'docente'] } } }, { $unwind: '$escuelas' }, { $group: { _id: '$escuelas', f: { $sum: 1 } } }]),
      DocumentoTexto.aggregate([{ $match: { ambito: 'docente' } }, { $group: { _id: '$school', n: { $sum: 1 }, b: { $sum: '$bytes' }, p: { $sum: { $cond: [{ $in: ['$estado', ['pendiente', 'procesando']] }, 1, 0] } }, docentes: { $addToSet: '$owner' } } }]),
      BaseFragmento.aggregate([{ $match: { ambito: 'provincia' } }, { $group: { _id: '$origen.id', nombre: { $first: '$nombre' }, f: { $sum: 1 }, pags: { $max: '$pagina' } } }, { $sort: { nombre: 1 } }]),
      ArmadorFuente.find().select('nombre tipo paginas escuelas').sort({ createdAt: -1 }).lean(),
      ArmadorConexion.find().select('nombre proveedor modelos').lean(),
      IACache.aggregate([{ $group: { _id: '$tipo', n: { $sum: 1 }, a: { $sum: '$aciertos' }, ahorro: { $sum: { $multiply: ['$costo', '$aciertos'] } } } }]),
      BaseConsulta.aggregate([{ $match: { createdAt: { $gte: mes } } }, { $group: { _id: null, n: { $sum: 1 }, c: { $sum: { $cond: ['$cache', 1, 0] } }, usd: { $sum: '$costo' } } }]),
      BaseFragmento.countDocuments({ modeloVec: { $ne: aj.modelo || '___' } }), BaseFragmento.countDocuments(),
    ]);
    const fragPor = new Map(porEscuela.map(x => [String(x._id), x.f])), docPor = new Map(docentes.map(x => [String(x._id), x]));
    const librosF = await BaseFragmento.aggregate([{ $match: { 'origen.tipo': 'libro' } }, { $group: { _id: '$origen.id', f: { $sum: 1 } } }]);
    const lf = new Map(librosF.map(x => [String(x._id), x.f]));
    const pendDcp = await DocumentoTexto.countDocuments({ origen: 'curricular', estado: 'listo', indice: { $in: ['', 'error'] } });
    const cs = consultas[0] || { n: 0, c: 0, usd: 0 };
    res.json({
      ajustes: { conexion: aj.conexion ? String(aj.conexion) : '', modelo: aj.modelo, dimensiones: aj.dimensiones, precio: aj.precio, cacheDias: aj.cacheDias, mbDocente: aj.mbDocente, gbEscuela: aj.gbEscuela,
        gastoMes: aj.mes === new Date().toISOString().slice(0, 7) ? Math.round((aj.gastoMes || 0) * 10000) / 10000 : 0 },
      conexiones: conexiones.map(c => ({ id: String(c._id), nombre: c.nombre, modelos: (c.modelos || []).map(m => m.id) })),
      escuelas: escuelas.map(e => { const d = docPor.get(String(e._id)) || {}; return { id: String(e._id), nombre: e.name, fragmentos: fragPor.get(String(e._id)) || 0, archivos: d.n || 0, bytes: d.b || 0, pendientes: d.p || 0, docentes: (d.docentes || []).length }; }),
      provincia: prov.map(p => ({ id: String(p._id), nombre: p.nombre, fragmentos: p.f, paginas: p.pags })), pendDcp,
      libros: libros.map(l => ({ id: String(l._id), nombre: l.nombre, tipo: l.tipo, paginas: l.paginas, escuelas: (l.escuelas || []).map(String), fragmentos: lf.get(String(l._id)) || 0 })),
      cache: cache.map(c => ({ tipo: c._id || 'otro', n: c.n, aciertos: c.a, ahorro: Math.round(c.ahorro * 10000) / 10000 })),
      consultas: { n: cs.n, cache: cs.c, usd: Math.round(cs.usd * 10000) / 10000 },
      vectores: { total, sinVector: aj.modelo ? sinVec : total },
    });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo cargar' }); }
});

router.post('/ajustes', async (req, res) => {
  try {
    const b = req.body || {}, aj = await BI.ajustes();
    const set = { cacheDias: num(b.cacheDias, 30, 1, 365), mbDocente: num(b.mbDocente, 500, 10, 20000), gbEscuela: num(b.gbEscuela, 10, 1, 1000), precio: num(b.precio, 0.01, 0, 100), dimensiones: num(b.dimensiones, 512, 64, 4096) };
    if (b.conexion === '' || b.conexion == null) { set.conexion = null; set.modelo = ''; }
    else if (valido(b.conexion) && await ArmadorConexion.exists({ _id: b.conexion })) { set.conexion = b.conexion; set.modelo = String(b.modelo || '').trim().slice(0, 120); }
    else return res.status(400).json({ error: 'Elegí una conexión válida.' });
    // Cambiar de modelo o de dimensiones invalida los vectores: se recalculan de a poco.
    if (set.modelo !== aj.modelo || set.dimensiones !== aj.dimensiones) await BaseFragmento.updateMany({}, { $set: { modeloVec: '' } });
    await BaseAjustes.updateOne({ clave: 'global' }, { $set: set }, { upsert: true });
    logAudit(req, 'base.ajustes', [], { modelo: set.modelo, dimensiones: set.dimensiones });
    BI.despertar();
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});

// Libros del Armador: a qué escuelas se suman.
router.post('/libros/:id', async (req, res) => {
  try {
    const L = valido(req.params.id) && await ArmadorFuente.findById(req.params.id);
    if (!L) return res.status(404).json({ error: 'No existe' });
    const ids = (Array.isArray((req.body || {}).escuelas) ? req.body.escuelas : []).filter(valido);
    L.escuelas = (await School.find({ _id: { $in: ids } }).select('_id').lean()).map(s => s._id);
    await L.save();
    const n = await BI.indexarLibro(L).catch(e => { throw Object.assign(new Error(e.message), { usuario: true }); });
    BI.despertar();
    logAudit(req, 'base.libro', [], { libro: L.nombre, escuelas: L.escuelas.length });
    res.json({ ok: true, fragmentos: n });
  } catch (err) { if (err.usuario) return res.status(400).json({ error: err.message }); logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});

// Indexar lo que ya estaba subido: DCP leídos antes de que existiera la base, y cuadernillos.
router.post('/procesar', async (req, res) => {
  try {
    const dcp = await DocumentoTexto.find({ origen: 'curricular', estado: 'listo', indice: { $in: ['', 'error'] } }).limit(50);
    let n = 0;
    for (const d of dcp) {
      try { await BI.indexarDocumento(d); d.indice = 'listo'; n++; } catch (e) { d.indice = 'error'; d.detalle = e.message.slice(0, 200); }
      await d.save();
    }
    // DCP que todavía no pasaron por el motor.
    await DocumentoTexto.updateMany({ origen: 'curricular', estado: { $in: ['error', 'sinHerramienta'] } }, { $set: { estado: 'pendiente' } });
    MOT.despertar();
    const c = await BI.sincronizarCuadernillos();
    BI.despertar();
    logAudit(req, 'base.procesar', [], { dcp: n, cuadernillos: c });
    res.json({ ok: true, dcp: n, cuadernillos: c });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo procesar' }); }
});

router.post('/cache/vaciar', async (req, res) => {
  try { const r = await IACache.deleteMany({ tipo: 'pregunta' }); logAudit(req, 'base.cache.vaciar', [], { n: r.deletedCount }); res.json({ ok: true, n: r.deletedCount }); }
  catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo vaciar' }); }
});

module.exports = router;
