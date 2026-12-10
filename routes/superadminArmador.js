// Armador IA (specs/armador-ia.spec.md): pantalla del superadministrador para conectar proveedores de
// IA, definir tareas (modelo + prompt + tipo), subir archivos de trabajo, lanzar trabajos y revisar
// el banco de imágenes y los cuadernillos que quedan en revisión.
const express  = require('express');
const mongoose = require('mongoose');
const multer   = require('multer');
const path     = require('path');
const fs       = require('fs');
const crypto   = require('crypto');

const School      = require('../models/School');
const Cuadernillo = require('../models/Cuadernillo');
const Conexion    = require('../models/ArmadorConexion');
const Tarea       = require('../models/ArmadorTarea');
const Fuente      = require('../models/ArmadorFuente');
const Trabajo     = require('../models/ArmadorTrabajo');
const BancoImagen = require('../models/BancoImagen');
const DcpTemario  = require('../models/DcpTemario');
const DocumentoTexto = require('../models/DocumentoTexto');
const { requireAuth }       = require('../middleware/auth');
const { requireSuperAdmin } = require('../middleware/superadmin');
const { logAudit }          = require('../middleware/audit');
const { logDeRuta }         = require('../middleware/route-log');
const { cifrar }  = require('../services/armador/cifrado');
const CL   = require('../services/armador/cliente');
const REP  = require('../services/armador/repetidos');
const PDF  = require('../services/armador/pdf');
const cola = require('../services/armador/cola');
const PIL  = require('../services/armador/piloto');
const PLAN = require('../config/dcpMaterias');
const TM   = require('../services/armador/temario');
const FU   = require('../services/armador/fuentes');
const E    = require('../services/motor/extraer');

const router = express.Router();
router.use(requireAuth, requireSuperAdmin);
const valido = (id) => mongoose.isValidObjectId(id);
const str = (x) => (x == null ? '' : String(x));
const num = (x, def, min, max) => { const n = Number(x); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };
const PUB = path.join(__dirname, '../public');
// Los libros y apuntes de trabajo NO van a public/: no tienen que poder bajarse por URL.
const RAIZ = path.join(__dirname, '..');
const DIR_FUENTES = path.join(RAIZ, 'archivos', 'armador', 'fuentes');

const conexionVista = (c) => ({ id: String(c._id), nombre: c.nombre, proveedor: c.proveedor, baseUrl: c.baseUrl, jsonNativo: c.jsonNativo, tieneClave: !!c.claveCifrada,
  claveFin: c.claveFin, modelos: c.modelos || [], probadoEn: c.probadoEn, probadoOk: c.probadoOk, probadoMsg: c.probadoMsg });
const trabajoVista = (t) => ({ id: String(t._id), tarea: t.tareaFoto, estado: t.estado, avance: t.avance, costo: t.costo, pasos: t.pasos, error: t.error, respuestaFallida: t.respuestaFallida || '', piloto: !!t.piloto, tareaId: String(t.tarea),
  fuentes: (t.fuentes || []).map(f => ({ nombre: f.nombre, desde: f.desde, hasta: f.hasta })), destino: t.destino, parametros: t.parametros,
  resultado: { cuadernillo: t.resultado && t.resultado.cuadernillo ? String(t.resultado.cuadernillo) : null, imagenes: (t.resultado && t.resultado.imagenes || []).length,
    texto: t.resultado ? t.resultado.texto : '', informe: t.resultado ? t.resultado.informe : null }, creado: t.createdAt, fin: t.fin });

// La pantalla vive en el Centro de IA; el navegador conserva el #pestaña y el Centro lo traduce.
router.get('/', (req, res) => res.redirect('/superadmin/ia?viejo=armador'));

// Un archivo de trabajo para la pantalla, con su ficha, si está repetido y lo que ya se hizo con él.
function fuenteVista(f, uso, porId) {
  const u = uso.get(String(f._id)) || {};
  const igual = f.parecidoA && porId.get(String(f.parecidoA));
  const fi = f.ficha || {};
  return { id: String(f._id), nombre: f.nombre, archivo: f.archivo || f.nombre, origen: f.origen && f.origen.url ? { autor: f.origen.autor, curso: f.origen.curso, actividad: f.origen.actividad } : null, tipo: f.tipo, paginas: f.paginas, bytes: f.bytes, notas: f.notas, creado: f.createdAt,
    ficha: { estado: fi.estado || '', titulo: fi.titulo || '', autor: fi.autor || '', resumen: fi.resumen || '', etiquetas: fi.etiquetas || [], error: fi.error || '',
      sectores: (fi.sectores || []).map(k => ({ id: k, nombre: (PLAN.SECTORES[k] || {}).nombre || k })) },
    parecido: igual ? { id: String(igual._id), nombre: (igual.ficha && igual.ficha.titulo) || igual.nombre, exacto: !!(f.hash && f.hash === igual.hash) } : null,
    uso: { imagenes: u.imagenes || 0, capturas: u.capturas || 0, ejercicios: u.ejercicios || 0, rangosImagenes: u.rangosImagenes || [], rangosCapturas: u.rangosCapturas || [], rangosEjercicios: u.rangosEjercicios || [], cuadernillos: u.cuadernillos || 0, escuelas: (f.escuelas || []).length } };
}

// Todo lo que necesita la pantalla.
router.get('/datos', async (req, res) => {
  try {
    const [conexiones, tareas, fuentes, trabajos, nBanco, escuelas, revision, herr] = await Promise.all([
      Conexion.find().sort({ nombre: 1 }), Tarea.find().sort({ createdAt: 1 }).lean(), Fuente.find().sort({ createdAt: -1 }).lean(),
      Trabajo.find().sort({ createdAt: -1 }).limit(40).lean(), BancoImagen.countDocuments(), School.find().select('name modules.ideas.sectores').sort({ name: 1 }).lean(),
      Cuadernillo.find({ course: null }).select('titulo estado planMateria school updatedAt controlDcp.porcentaje').sort({ updatedAt: -1 }).limit(100).lean(), PDF.herramientas(),
    ]);
    const uso = await FU.usoDe(fuentes, { Trabajo, BancoImagen });
    const porId = new Map(fuentes.map(f => [String(f._id), f]));
    const mes = new Date(); mes.setDate(1); mes.setHours(0, 0, 0, 0);
    const gastoMes = (await Trabajo.aggregate([{ $match: { createdAt: { $gte: mes } } }, { $group: { _id: null, c: { $sum: '$costo' } } }]))[0];
    res.json({
      proveedores: CL.PROVEEDORES, tipos: Tarea.TIPOS, prompts: require('../config/armadorPrompts'), conexiones: conexiones.map(conexionVista),
      tareas: tareas.map(t => ({ ...t, id: String(t._id), conexion: String(t.conexion) })),
      fuentes: fuentes.map(f => fuenteVista(f, uso, porId)),
      trabajos: trabajos.map(trabajoVista), banco: nBanco, gastoMes: gastoMes ? Math.round(gastoMes.c * 100) / 100 : 0,
      escuelas: escuelas.map(e => ({ id: String(e._id), nombre: e.name, sectores: (e.modules && e.modules.ideas && e.modules.ideas.sectores) || [] })),
      plan: Object.entries(PLAN.SECTORES).map(([id, s]) => ({ id, nombre: s.nombre, materias: s.materias.map(m => ({ id: m.id, nombre: m.nombre, anio: m.anio })) })),
      cuadernillos: revision.map(c => ({ id: String(c._id), titulo: c.titulo, estado: c.estado, school: String(c.school), materia: c.planMateria ? PLAN.nombreConEspecialidad(c.planMateria) : '', dcp: c.controlDcp ? c.controlDcp.porcentaje : null })),
      herramientas: herr, piloto: await pilotoVista(),
    });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo cargar' }); }
});

// ── Piloto automático ────────────────────────────────────────────────────────────────────────
async function pilotoVista() {
  const p = await PIL.piloto();
  const Trabajo = require('../models/ArmadorTrabajo');
  const hoy = new Date(`${require('../services/libroTemas').hoyEscuela()}T03:00:00.000Z`), mes = new Date(hoy.getTime()); mes.setUTCDate(1);
  const suma = async (desde) => { const r = await Trabajo.aggregate([{ $match: { piloto: true, createdAt: { $gte: desde } } }, { $group: { _id: null, c: { $sum: '$costo' } } }]); return r[0] ? Math.round(r[0].c * 1e4) / 1e4 : 0; };
  const trs = await Trabajo.find({ _id: { $in: p.cola.map(x => x.trabajo).filter(Boolean) } }).select('avance estado').lean();
  const av = new Map(trs.map(t => [String(t._id), t.avance]));
  const vivos = new Set(trs.filter(t => ['cola', 'corriendo'].includes(t.estado)).map(t => String(t._id)));
  return {
    encendido: p.encendido, school: p.school ? String(p.school) : '', sectores: p.sectores, paginas: p.paginas, plantilla: p.plantilla,
    tareaRedactor: p.tareaRedactor ? String(p.tareaRedactor) : '', tareaControl: p.tareaControl ? String(p.tareaControl) : '',
    horaDesde: p.horaDesde, horaHasta: p.horaHasta, dias: p.dias, maxDia: p.maxDia, aLaVez: p.aLaVez || 2, topeDiaUsd: p.topeDiaUsd, topeMesUsd: p.topeMesUsd,
    coberturaMin: p.coberturaMin, maxVueltas: p.maxVueltas, reusar: p.reusar, pausadoHasta: p.pausadoHasta, estadoTexto: p.estadoTexto,
    gastoHoy: await suma(hoy), gastoMes: await suma(mes),
    cola: p.cola.slice().sort((a, b) => a.orden - b.orden).map(x => ({ planMateria: x.planMateria, nombre: (PLAN.MATERIAS[x.planMateria] || {}).nombre || x.planMateria,
      anio: (PLAN.MATERIAS[x.planMateria] || {}).anio || '',
      // La misma materia existe en varias especialidades (p. ej. Dibujo Técnico Asistido): sin esto no se distinguen.
      especialidad: (PLAN.SECTORES[(PLAN.MATERIAS[x.planMateria] || {}).sector || String(x.planMateria).split(':')[0]] || {}).nombre || '',
      estado: x.estado, cuadernillo: x.cuadernillo ? String(x.cuadernillo) : null, dcp: x.dcp, costo: x.costo,
      mensaje: x.mensaje, errores: x.errores || 0, corriendo: !!(x.trabajo && vivos.has(String(x.trabajo))), vueltas: x.vueltas, avance: x.trabajo ? av.get(String(x.trabajo)) || 0 : null, terminadoEl: x.terminadoEl })),
  };
}

router.post('/piloto', async (req, res) => {
  try {
    const b = req.body || {}, p = await PIL.piloto();
    if (b.school !== undefined) {
      const sch = valido(b.school) ? await School.findById(b.school).select('_id').lean() : null;
      if (String(p.school || '') !== String(sch ? sch._id : '')) p.cola = [];   // otra escuela: fila nueva
      p.school = sch ? sch._id : null;
    }
    if (Array.isArray(b.sectores)) { p.sectores = b.sectores.filter(x => PLAN.SECTORES[x]); p.cola = p.cola.filter(x => x.estado !== 'fila'); }
    for (const k of ['tareaRedactor', 'tareaControl']) if (b[k] !== undefined) {
      const t = valido(b[k]) ? await Tarea.findById(b[k]).lean() : null;
      if (b[k] && (!t || t.tipo !== (k === 'tareaRedactor' ? 'cuadernillo' : 'control_dcp'))) return res.status(400).json({ error: k === 'tareaRedactor' ? 'El Redactor tiene que ser una tarea «Armar cuadernillo».' : 'El Controlador tiene que ser una tarea «Control contra el DCP».' });
      p[k] = t ? t._id : null;
    }
    const N = { paginas: [8, 40], horaDesde: [0, 23], horaHasta: [0, 23], maxDia: [1, 50], aLaVez: [1, 3], topeDiaUsd: [0, 100], topeMesUsd: [0, 1000], coberturaMin: [0, 100], maxVueltas: [0, 5] };
    for (const [k, [a, z]] of Object.entries(N)) if (b[k] !== undefined) p[k] = num(b[k], p[k], a, z);
    if (b.plantilla && ['revista', 'simple', 'tecnica'].includes(b.plantilla)) p.plantilla = b.plantilla;
    if (Array.isArray(b.dias)) p.dias = b.dias.map(Number).filter(d => d >= 0 && d <= 6);
    if (b.reusar !== undefined) p.reusar = !!b.reusar;
    if (b.encendido !== undefined) {
      if (b.encendido && (!p.school || !p.tareaRedactor || !p.tareaControl)) return res.status(400).json({ error: 'Para encenderlo elegí la escuela y las dos tareas (Redactor y Controlador).' });
      p.encendido = !!b.encendido; if (p.encendido) p.pausadoHasta = null;
    }
    if (p.school) await PIL.armarFila(p);
    p.markModified('cola');
    await p.save();
    logAudit(req, 'armador.piloto', [], { encendido: p.encendido, school: String(p.school || '') });
    if (p.encendido) setImmediate(() => PIL.turno());
    res.json({ ok: true, piloto: await pilotoVista() });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});

// Una materia de la fila: subir, bajar, reintentar (si se frenó) o saltear.
router.post('/piloto/materia', async (req, res) => {
  try {
    const { planMateria, accion } = req.body || {};
    const p = await PIL.piloto();
    const it = p.cola.find(x => x.planMateria === planMateria);
    if (!it) return res.status(404).json({ error: 'No está en la fila' });
    const fila = p.cola.filter(x => x.estado === 'fila').sort((a, b) => a.orden - b.orden);
    if (accion === 'subir' || accion === 'bajar') {
      const i = fila.indexOf(it), j = accion === 'subir' ? i - 1 : i + 1;
      if (i >= 0 && fila[j]) { const o = it.orden; it.orden = fila[j].orden; fila[j].orden = o; }
    } else if (accion === 'reintentar' || accion === 'saltear') {
      // Cuando un paso falla, la materia se queda en ese paso (armando, controlando, completando) y el
      // piloto lo reintenta solo; recién a los 3 errores pasa a «frenada». Hay que aceptar todos esos.
      const EN_CURSO = ['armando', 'controlando', 'completando'];
      const tr = it.trabajo && await Trabajo.findById(it.trabajo).select('estado').lean();
      const corriendo = tr && ['cola', 'corriendo'].includes(tr.estado);
      if (accion === 'reintentar') {
        if (corriendo) return res.status(400).json({ error: 'Esa materia se está armando ahora mismo: esperá a que termine.' });
        if (['frenada', 'salteada'].includes(it.estado)) Object.assign(it, { estado: 'fila', errores: 0, mensaje: '', trabajo: null, orden: Math.min(it.orden, fila[0] ? fila[0].orden - 1 : it.orden) });
        else if (it.estado === 'fila') Object.assign(it, { errores: 0, mensaje: '', orden: Math.min(it.orden, fila[0] ? fila[0].orden - 1 : it.orden) });
        else if (EN_CURSO.includes(it.estado)) Object.assign(it, { errores: 0, mensaje: '', trabajo: null });   // repite el mismo paso en la próxima vuelta
        else return res.status(400).json({ error: 'Esa materia ya terminó: no hay nada para reintentar.' });
      } else {
        if (!['fila', 'frenada', ...EN_CURSO].includes(it.estado)) return res.status(400).json({ error: it.estado === 'salteada' ? 'Ya estaba salteada.' : 'Esa materia ya terminó: no hace falta saltearla.' });
        if (corriendo) await Trabajo.updateOne({ _id: it.trabajo, estado: 'cola' }, { $set: { estado: 'cancelado', fin: new Date() } }).then(() => Trabajo.updateOne({ _id: it.trabajo, estado: 'corriendo' }, { $set: { cancelar: true } }));
        Object.assign(it, { estado: 'salteada', trabajo: null, mensaje: 'Salteada a mano.' });
      }
    } else return res.status(400).json({ error: 'No se puede' });
    p.markModified('cola'); await p.save();
    if (accion !== 'subir' && accion !== 'bajar') PIL.turno().catch(() => {});   // que no espere al próximo minuto
    res.json({ ok: true, piloto: await pilotoVista() });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo' }); }
});

// ── Conexiones ───────────────────────────────────────────────────────────────────────────────
router.post('/conexiones', async (req, res) => {
  try {
    const b = req.body || {};
    const c = b.id && valido(b.id) ? await Conexion.findById(b.id) : new Conexion({ creadoPor: res.locals.user._id });
    if (!c) return res.status(404).json({ error: 'No existe' });
    const prov = CL.PROVEEDORES[b.proveedor] ? b.proveedor : 'otro';
    const url = str(b.baseUrl || CL.PROVEEDORES[prov].baseUrl).trim().replace(/\/+$/, '');
    // Solo https. Las pruebas locales (nunca producción) pueden apuntar a una IA falsa en 127.0.0.1.
    const local = process.env.NODE_ENV !== 'production' && process.env.ARMADOR_HTTP_LOCAL === '1' && /^http:\/\/127\.0\.0\.1:\d+(\/[\w./-]*)?$/.test(url);
    if (!local && !/^https:\/\/[\w.-]+(:\d+)?(\/[\w./-]*)?$/.test(url)) return res.status(400).json({ error: 'La dirección tiene que empezar con https://' });
    c.nombre = str(b.nombre).trim().slice(0, 60) || CL.PROVEEDORES[prov].nombre;
    c.proveedor = prov; c.baseUrl = url; c.jsonNativo = b.jsonNativo === undefined ? CL.PROVEEDORES[prov].jsonNativo : !!b.jsonNativo;
    // La clave solo se cambia si viene una nueva; nunca se devuelve.
    const k = str(b.clave).trim();
    if (k) { if (k.length < 12 || k.length > 400 || /\s/.test(k)) return res.status(400).json({ error: 'Esa clave no parece válida.' }); c.claveCifrada = cifrar(k); c.claveFin = k.slice(-4); c.probadoEn = null; c.probadoOk = false; }
    if (Array.isArray(b.modelos)) c.modelos = b.modelos.map(m => ({ id: str(m.id).trim().slice(0, 120), vision: !!m.vision })).filter(m => m.id).slice(0, 300);
    await c.save();
    logAudit(req, 'armador.conexion', [], { nombre: c.nombre, proveedor: prov, claveNueva: !!k });
    res.json({ ok: true, conexion: conexionVista(c) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});

router.post('/conexiones/:id/modelos', async (req, res) => {
  try {
    const c = valido(req.params.id) && await Conexion.findById(req.params.id);
    if (!c) return res.status(404).json({ error: 'No existe' });
    const r = await CL.listarModelos(c);
    if (!r.ok) return res.status(502).json({ error: r.error });
    const antes = new Map((c.modelos || []).map(m => [m.id, m.vision]));
    c.modelos = r.modelos.map(m => ({ id: m.id, vision: antes.has(m.id) ? antes.get(m.id) : m.vision })).slice(0, 300);
    await c.save();
    res.json({ ok: true, conexion: conexionVista(c) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo' }); }
});

router.post('/conexiones/:id/probar', async (req, res) => {
  try {
    const c = valido(req.params.id) && await Conexion.findById(req.params.id);
    if (!c) return res.status(404).json({ error: 'No existe' });
    // Se prueba con un modelo que la plataforma USA con esta conexión (el de una tarea activa o, si solo
    // sirve a la base de conocimiento, su modelo de embeddings): antes se probaba el primero de la lista,
    // que podía ser uno que la cuenta no atiende por chat, y la conexión figuraba caída estando bien.
    const tareaUsa = await Tarea.findOne({ conexion: c._id, activa: true }).sort({ createdAt: 1 }).select('modelo').lean();
    const base = await require('../models/BaseAjustes').findOne({ clave: 'global', conexion: c._id }).select('modelo dimensiones').lean();
    const pedido = str((req.body || {}).modelo);
    const deEmb = !pedido && !tareaUsa && base && base.modelo;
    const modelo = pedido || (tareaUsa && tareaUsa.modelo) || (deEmb ? base.modelo : ((c.modelos || []).find(m => !/embed/i.test(m.id)) || {}).id);
    if (!modelo) return res.status(400).json({ error: 'Cargá o traé al menos un modelo.' });
    const t0 = Date.now();
    let bien = false, r;
    if (deEmb || /embed/i.test(modelo)) {
      r = await CL.embeddings(c, modelo, ['prueba'], { dimensions: base && base.dimensiones });
      bien = !!(r.ok && r.vectores && r.vectores.length);
    } else {
      r = await CL.chat(c, modelo, [{ role: 'user', content: 'Respondé solo este JSON: {"ok": true}' }], { json: true, maxTokens: 1500, timeoutMs: 60000 });   // con 40 tokens los modelos que razonan no llegaban a contestar
      bien = !!(r.ok && r.json);   // contestó un JSON: anda (no importa si escribió «ok» de otra forma)
    }
    c.probadoEn = new Date(); c.probadoOk = bien; c.probadoMsg = r.ok ? `${modelo} respondió en ${((Date.now() - t0) / 1000).toFixed(1)} s` : r.error;
    await c.save();
    res.json({ ok: c.probadoOk, mensaje: c.probadoMsg, conexion: conexionVista(c) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo probar' }); }
});

router.post('/conexiones/:id/borrar', async (req, res) => {
  try {
    if (!valido(req.params.id)) return res.status(400).json({ error: 'No válido' });
    if (await Tarea.exists({ conexion: req.params.id })) return res.status(400).json({ error: 'Hay tareas que usan esta conexión: cambialas o borralas primero.' });
    await Conexion.deleteOne({ _id: req.params.id });
    logAudit(req, 'armador.conexion.borrar', [], {});
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo borrar' }); }
});

// ── Tareas ───────────────────────────────────────────────────────────────────────────────────
router.post('/tareas', async (req, res) => {
  try {
    const b = req.body || {};
    const t = b.id && valido(b.id) ? await Tarea.findById(b.id) : new Tarea({ creadoPor: res.locals.user._id });
    if (!t) return res.status(404).json({ error: 'No existe' });
    if (!Tarea.TIPOS.includes(b.tipo)) return res.status(400).json({ error: 'Elegí qué hace la tarea.' });
    const c = valido(b.conexion) && await Conexion.findById(b.conexion);
    if (!c) return res.status(400).json({ error: 'Elegí la conexión.' });
    const modelo = str(b.modelo).trim().slice(0, 120);
    if (!modelo) return res.status(400).json({ error: 'Elegí el modelo.' });
    Object.assign(t, { nombre: str(b.nombre).trim().slice(0, 80) || 'Tarea', tipo: b.tipo, conexion: c._id, modelo, prompt: str(b.prompt).slice(0, 6000),
      temperatura: num(b.temperatura, 0.5, 0, 2), maxTokens: num(b.maxTokens, 6000, 256, 64000), precioEntrada: num(b.precioEntrada, 0, 0, 1000),
      precioSalida: num(b.precioSalida, 0, 0, 1000), topeUsd: num(b.topeUsd, 1, 0, 100), activa: b.activa !== false });
    await t.save();
    logAudit(req, 'armador.tarea', [], { nombre: t.nombre, tipo: t.tipo });
    res.json({ ok: true, id: String(t._id) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});
router.post('/tareas/:id/borrar', async (req, res) => {
  try { if (valido(req.params.id)) await Tarea.deleteOne({ _id: req.params.id }); res.json({ ok: true }); }
  catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo borrar' }); }
});

// ── Modelos recomendados de OpenCode Go (config/armadorRecomendados.js) ──────────────────────
// GET: qué modelo usaría cada tarea según lo que la cuenta tiene habilitado. POST: lo aplica —
// cambia el modelo (y los precios) de la tarea principal de cada tipo o la crea si no hay, sin tocar
// sus indicaciones; y deja el Redactor y la Controladora del piloto y el modelo de la base si faltaban.
const REC = require('../config/armadorRecomendados');
async function planRecomendado(c) {
  let disp = (c.modelos || []).map(m => m.id);
  const r = await CL.listarModelos(c).catch(() => ({ ok: false }));
  if (r.ok) { disp = r.modelos.map(m => m.id); c.modelos = r.modelos; await c.save().catch(() => {}); }
  const plan = REC.plan(disp);
  const piloto = await require('../models/ArmadorPiloto').findOne({ clave: 'global' }).lean();
  const actuales = {};
  for (const tipo of Object.keys(plan)) {
    const fija = tipo === 'cuadernillo' ? piloto && piloto.tareaRedactor : tipo === 'control_dcp' ? piloto && piloto.tareaControl : null;
    actuales[tipo] = (fija && await Tarea.findById(fija).lean()) || await Tarea.findOne({ tipo, activa: true }).sort({ createdAt: 1 }).lean();
  }
  return { plan, actuales, piloto, verificado: !!r.ok };
}
router.get('/recomendados', async (req, res) => {
  try {
    const c = valido(req.query.conexion) && await Conexion.findById(req.query.conexion);
    if (!c) return res.status(400).json({ error: 'Elegí la conexión de OpenCode Go.' });
    const { plan, actuales, verificado } = await planRecomendado(c);
    res.json({ verificado, embeddings: REC.EMBEDDINGS, tareas: Object.entries(plan).map(([tipo, p]) => ({ tipo, nombre: p.nombre, modelo: p.modelo, precio: p.precio, porque: p.porque,
      actual: actuales[tipo] ? { nombre: actuales[tipo].nombre, modelo: actuales[tipo].modelo } : null })) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo armar la recomendación' }); }
});
router.post('/recomendados', async (req, res) => {
  try {
    const c = valido(req.body && req.body.conexion) && await Conexion.findById(req.body.conexion);
    if (!c) return res.status(400).json({ error: 'Elegí la conexión de OpenCode Go.' });
    if (!c.claveCifrada) return res.status(400).json({ error: 'La conexión no tiene clave.' });
    const { plan, actuales } = await planRecomendado(c);
    const PROMPTS = require('../config/armadorPrompts');
    const hechos = [], ids = {};
    for (const [tipo, p] of Object.entries(plan)) {
      if (!p.modelo) continue;
      const datos = { conexion: c._id, modelo: p.modelo, precioEntrada: p.precio[0], precioSalida: p.precio[1] };
      let t = actuales[tipo] && await Tarea.findById(actuales[tipo]._id);
      if (t) { const antes = t.modelo; Object.assign(t, datos, { activa: true }); await t.save(); hechos.push(`${t.nombre}: ${antes === p.modelo ? 'ya usaba' : `${antes} →`} ${p.modelo}`); }
      else { t = await Tarea.create({ ...datos, nombre: p.nombre, tipo, prompt: PROMPTS[tipo] || '', temperatura: p.temperatura, maxTokens: p.maxTokens, topeUsd: p.topeUsd, creadoPor: res.locals.user._id }); hechos.push(`${p.nombre} (nueva): ${p.modelo}`); }
      ids[tipo] = t._id;
    }
    const Piloto = require('../models/ArmadorPiloto');
    const pil = await Piloto.findOne({ clave: 'global' });
    if (pil) { if (!pil.tareaRedactor && ids.cuadernillo) pil.tareaRedactor = ids.cuadernillo; if (!pil.tareaControl && ids.control_dcp) pil.tareaControl = ids.control_dcp; await pil.save(); }
    const BA = require('../models/BaseAjustes');
    const base = await BA.findOne({ clave: 'global' });
    if (base && !base.modelo) { base.conexion = c._id; base.modelo = REC.EMBEDDINGS.modelo; base.precio = REC.EMBEDDINGS.precio; await base.save(); hechos.push(`Base de conocimiento: ${REC.EMBEDDINGS.modelo}`); }
    logAudit(req, 'armador.recomendados', [], { conexion: c.nombre, hechos });
    res.json({ ok: true, hechos });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudieron aplicar' }); }
});

// ── Archivos de trabajo ──────────────────────────────────────────────────────────────────────
const subida = multer({
  storage: multer.diskStorage({ destination: (req, file, cb) => { fs.mkdirSync(DIR_FUENTES, { recursive: true }); cb(null, DIR_FUENTES); },
    filename: (req, file, cb) => cb(null, crypto.randomUUID() + (path.extname(file.originalname || '').toLowerCase().replace(/[^.\w]/g, '') || '')) }),
  limits: { fileSize: 200 * 1024 * 1024, files: 10 },
  fileFilter: (req, file, cb) => cb(null, !!E.tipoDe(file.originalname, file.mimetype)),
});
// La ficha de un libro la arma una tarea de texto: la Controladora del piloto o, si no hay, la primera
// tarea activa que no sea de imágenes (con su conexión cargada).
async function tareaParaFicha() {
  const p = await PIL.piloto();
  const ids = [p.tareaControl, p.tareaRedactor].filter(Boolean);
  const cand = [...(ids.length ? await Tarea.find({ _id: { $in: ids }, activa: true }).lean() : []), ...await Tarea.find({ activa: true, tipo: { $nin: ['imagenes', 'capturas'] } }).sort({ createdAt: 1 }).lean()];
  for (const t of cand) { const c = await Conexion.findById(t.conexion).lean(); if (c && c.claveCifrada) return { t, c }; }
  return null;
}
async function lanzarFicha(fuentes, user) {
  const tc = await tareaParaFicha();
  if (!tc) return 0;
  for (const f of fuentes) {
    await Trabajo.create({ tarea: tc.t._id, tareaFoto: { nombre: tc.t.nombre, tipo: tc.t.tipo, modelo: tc.t.modelo, conexion: tc.c.nombre },
      fuentes: [{ fuente: f._id, nombre: f.nombre, desde: 1, hasta: Math.min(f.paginas || 1, 12) }], destino: {}, parametros: { accion: 'ficha' }, lanzadoPor: user });
    await Fuente.updateOne({ _id: f._id }, { $set: { 'ficha.estado': 'pendiente' } });
  }
  cola.despertar();
  return fuentes.length;
}

router.post('/fuentes', subida.array('archivos', 10), async (req, res) => {
  try {
    if (!req.files || !req.files.length) return res.status(400).json({ error: 'Elegí archivos PDF, Word, imágenes o texto (hasta 200 MB cada uno).' });
    const creadas = [], repetidas = [], sacados = [];
    for (const f of req.files) {
      const archivo = Buffer.from(f.originalname, 'latin1').toString('utf8').slice(0, 200);
      // Un archivo idéntico (mismo contenido) no se guarda dos veces.
      const hash = await FU.hashArchivo(f.path).catch(() => '');
      const ya = hash && await Fuente.findOne({ hash }).select('nombre ficha.titulo').lean();
      if (ya) { fs.rm(f.path, () => {}); repetidas.push((ya.ficha && ya.ficha.titulo) || ya.nombre); continue; }
      const tipo = E.tipoDe(f.originalname, f.mimetype);
      let paginas = 0;
      if (tipo === 'pdf') paginas = await PDF.paginas(f.path).catch(() => 0);
      const nueva = await Fuente.create({ nombre: FU.limpiarNombre(archivo), archivo, hash, url: `archivos/armador/fuentes/${f.filename}`, mime: f.mimetype, tipo, paginas, bytes: f.size, subidoPor: res.locals.user._id });
      // Mismo libro en otro archivo (otra edición o escaneo): se saca el que sobra (services/armador/repetidos).
      const otros = await Fuente.find({ _id: { $ne: nueva._id } }).select('nombre paginas ficha.titulo createdAt').lean();
      const igual = otros.filter(o => FU.parecido(nueva, o)).sort((a, b) => a.createdAt - b.createdAt)[0];
      const r = igual ? await REP.resolver(nueva._id, igual._id) : null;
      if (r) { sacados.push(r); if (r.sacadoId === String(nueva._id)) { repetidas.push(r.queda); continue; } }
      else if (igual) await Fuente.updateOne({ _id: nueva._id }, { $set: { parecidoA: igual._id } });
      creadas.push(nueva);
    }
    const fichas = creadas.length ? await lanzarFicha(creadas, res.locals.user._id) : 0;
    logAudit(req, 'armador.fuentes', [], { n: creadas.length, repetidas: repetidas.length, sacados: sacados.map(x => x.sacado) });
    res.json({ ok: true, n: creadas.length, repetidas, fichas });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudieron subir' }); }
});
// ── Traer los PDF que subieron los docentes ──────────────────────────────────────────────────────
// Solo los adjuntos de las actividades (material que el docente ya publicó a su curso). Las entregas
// de los alumnos y los archivos privados de la base de conocimiento de cada docente NO se listan.
const Activity = require('../models/Activity');
const Course = require('../models/Course');
const User = require('../models/User');
router.get('/docentes-pdf', async (req, res) => {
  try {
    const acts = await Activity.find({ attachments: { $elemMatch: { type: 'file', $or: [{ mime: 'application/pdf' }, { name: /\.pdf$/i }] } } })
      .select('title course author attachments createdAt').sort({ createdAt: -1 }).limit(2000).lean();
    const [cursos, autores, ya] = await Promise.all([
      Course.find({ _id: { $in: [...new Set(acts.map(a => String(a.course)))] } }).select('name school').populate('school', 'name').lean(),
      User.find({ _id: { $in: [...new Set(acts.map(a => String(a.author)))] } }).select('name lastName nombre apellido email').lean(),
      Fuente.find({ 'origen.url': { $gt: '' } }).select('origen.url').lean(),
    ]);
    const cur = new Map(cursos.map(c => [String(c._id), c])), aut = new Map(autores.map(u => [String(u._id), u]));
    const traidos = new Set(ya.map(f => f.origen && f.origen.url).filter(Boolean));
    const vistos = new Set(), lista = [];
    for (const a of acts) for (const x of a.attachments) {
      if (x.type !== 'file' || !(/pdf/i.test(x.mime) || /\.pdf$/i.test(x.name)) || vistos.has(x.url)) continue;
      vistos.add(x.url);
      const ruta = path.join(PUB, String(x.url).replace(/^\/+/, ''));
      let bytes = 0; try { bytes = fs.statSync(ruta).size; } catch (e) { continue; }   // el archivo ya no está
      const c = cur.get(String(a.course)) || {}, u = aut.get(String(a.author)) || {};
      lista.push({ url: x.url, nombre: x.name, bytes, actividad: a.title, curso: c.name || '', escuela: (c.school && c.school.name) || '',
        docente: [u.name || u.nombre, u.lastName || u.apellido].filter(Boolean).join(' ') || u.email || '', fecha: a.createdAt, traido: traidos.has(x.url) });
    }
    res.json({ archivos: lista });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo' }); }
});
router.post('/docentes-pdf/traer', async (req, res) => {
  try {
    const urls = (Array.isArray((req.body || {}).urls) ? req.body.urls : []).map(str).slice(0, 100);
    const creadas = [], repetidas = [];
    for (const url of urls) {
      const act = await Activity.findOne({ attachments: { $elemMatch: { url, type: 'file' } } }).select('title course author attachments').lean();
      if (!act) continue;   // solo URLs que son adjuntos de una actividad (no cualquier ruta del servidor)
      const x = act.attachments.find(a => a.url === url);
      const ruta = path.join(PUB, String(url).replace(/^\/+/, ''));
      if (!ruta.startsWith(PUB + path.sep) || !fs.existsSync(ruta)) continue;
      const hash = await FU.hashArchivo(ruta).catch(() => '');
      const ya = hash && await Fuente.findOne({ hash }).select('nombre ficha.titulo').lean();
      if (ya) { repetidas.push((ya.ficha && ya.ficha.titulo) || ya.nombre); continue; }
      const nombreArchivo = `${crypto.randomUUID()}.pdf`;
      fs.mkdirSync(DIR_FUENTES, { recursive: true });
      fs.copyFileSync(ruta, path.join(DIR_FUENTES, nombreArchivo));
      const [c, u] = await Promise.all([Course.findById(act.course).select('name').lean(), User.findById(act.author).select('name lastName nombre apellido email').lean()]);
      const nueva = await Fuente.create({ nombre: FU.limpiarNombre(x.name), archivo: x.name, hash, url: `archivos/armador/fuentes/${nombreArchivo}`, mime: 'application/pdf', tipo: 'pdf',
        paginas: await PDF.paginas(path.join(DIR_FUENTES, nombreArchivo)).catch(() => 0), bytes: fs.statSync(ruta).size, subidoPor: res.locals.user._id,
        origen: { url, actividad: act.title || '', curso: (c && c.name) || '', autor: u ? ([u.name || u.nombre, u.lastName || u.apellido].filter(Boolean).join(' ') || u.email || '') : '' } });
      creadas.push(nueva);
    }
    const fichas = creadas.length ? await lanzarFicha(creadas, res.locals.user._id) : 0;
    logAudit(req, 'armador.fuentes', [], { n: creadas.length, repetidas: repetidas.length, deDocentes: true });
    res.json({ ok: true, n: creadas.length, repetidas, fichas });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudieron traer' }); }
});

// Para los que se subieron antes: calcula el contenido (repetidos exactos) y manda a armar las fichas que faltan.
router.post('/fuentes/etiquetar', async (req, res) => {
  try {
    const todas = await Fuente.find().sort({ createdAt: 1 });
    const vistos = new Map();
    let repetidos = 0;
    for (const f of todas) {
      if (!f.hash) { f.hash = await FU.hashArchivo(path.join(RAIZ, f.url)).catch(() => ''); if (!f.archivo) f.archivo = f.nombre; f.nombre = FU.limpiarNombre(f.nombre); await f.save(); }
      if (f.hash && vistos.has(f.hash)) { repetidos++; if (String(f.parecidoA || '') !== String(vistos.get(f.hash))) { f.parecidoA = vistos.get(f.hash); await f.save(); } }
      else if (f.hash) vistos.set(f.hash, f._id);
    }
    // Los repetidos que ya estaban marcados se sacan (salvo que los dos tengan trabajo hecho).
    let sacados = 0;
    for (const f of await Fuente.find({ parecidoA: { $ne: null } }).select('parecidoA').lean()) if (await REP.resolver(f._id, f.parecidoA)) sacados++;
    const faltan = todas.filter(f => !f.ficha || !['lista', 'pendiente'].includes(f.ficha.estado));
    const n = await lanzarFicha(faltan, res.locals.user._id);
    if (faltan.length && !n) return res.status(400).json({ error: 'Para armar las fichas hace falta una tarea de texto activa (por ejemplo el Redactor o el Controlador).' });
    res.json({ ok: true, fichas: n, repetidos, sacados });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo' }); }
});
router.post('/fuentes/:id/borrar', async (req, res) => {
  try {
    const f = valido(req.params.id) && await Fuente.findById(req.params.id);
    if (f) { fs.rm(path.join(RAIZ, f.url), () => {}); await require('../services/base/indice').borrarOrigen('libro', f._id); await f.deleteOne(); }
    res.json({ ok: true });   // Las imágenes del banco que salieron de este archivo quedan.
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo borrar' }); }
});

// ── Trabajos ─────────────────────────────────────────────────────────────────────────────────
// Las tareas de imágenes y capturas le mandan páginas como imágenes: con un modelo que no ve imágenes el
// proveedor contesta 400 a cada pedido. Se avisa antes de lanzar (si el modelo está en la lista de la conexión).
const VISION = ['imagenes', 'capturas'];
function sinVision(t, c) {
  if (!VISION.includes(t.tipo)) return '';
  const m = (c.modelos || []).find(x => x.id === t.modelo);
  if (!m || m.vision) return '';
  const con = (c.modelos || []).filter(x => x.vision).slice(0, 3).map(x => x.id);
  return `El modelo «${t.modelo}» de la tarea «${t.nombre}» no ve imágenes, y esta tarea manda las páginas como imágenes. Editá la tarea y elegí uno marcado con 👁${con.length ? ` (por ejemplo ${con.join(', ')})` : ''}.`;
}
router.post('/trabajos', async (req, res) => {
  try {
    const b = req.body || {};
    const t = valido(b.tarea) && await Tarea.findById(b.tarea).lean();
    if (!t || !t.activa) return res.status(400).json({ error: 'Elegí una tarea activa.' });
    const c = await Conexion.findById(t.conexion).lean();
    if (!c || !c.claveCifrada) return res.status(400).json({ error: 'La conexión de esa tarea no tiene clave.' });
    if (sinVision(t, c)) return res.status(400).json({ error: sinVision(t, c) });
    const fuentes = [];
    for (const x of (Array.isArray(b.fuentes) ? b.fuentes : []).slice(0, 10)) {
      const f = valido(x.id) && await Fuente.findById(x.id).lean();
      if (!f) continue;
      const max = f.paginas || 1, desde = num(x.desde, 1, 1, max), hasta = num(x.hasta, max, desde, max);
      fuentes.push({ fuente: f._id, nombre: f.nombre, desde, hasta });
    }
    const d = b.destino || {};
    const destino = { school: valido(d.school) ? d.school : null, planMateria: PLAN.MATERIAS[str(d.planMateria)] ? str(d.planMateria) : '', cuadernillo: valido(d.cuadernillo) ? d.cuadernillo : null };
    const faltan = { imagenes: !fuentes.length && 'Elegí al menos un archivo.', capturas: !fuentes.length && 'Elegí al menos un archivo PDF.',
      cuadernillo: (!destino.planMateria || !destino.school) && 'Elegí la escuela y la materia del plan.', ejercicios: !fuentes.length && 'Elegí al menos un archivo (sin cuadernillo, los ejercicios del libro van al banco de ejercicios).',
      control_dcp: !destino.cuadernillo && 'Elegí el cuadernillo.', libre: false }[t.tipo];
    if (faltan) return res.status(400).json({ error: faltan });
    const P = b.parametros || {};
    const parametros = { paginas: num(P.paginas, 20, 8, 40), enfoque: ['teoria', 'equilibrado', 'practica'].includes(P.enfoque) ? P.enfoque : 'equilibrado', ejes: str(P.ejes).slice(0, 1500),
      observaciones: str(P.observaciones).slice(0, 1500), cantidad: String(P.cantidad) === '0' ? 0 : num(P.cantidad, 20, 1, 500),   // 0 = todo lo que encuentre (lo frena el tope de gasto) plantilla: ['revista', 'simple', 'tecnica'].includes(P.plantilla) ? P.plantilla : 'revista',
      tipos: (Array.isArray(P.tipos) ? P.tipos : []).map(str).filter(x => /^[a-z]{2,12}$/.test(x)).slice(0, 9), capitulo: P.capitulo === '' || P.capitulo == null ? null : num(P.capitulo, null, 0, 20),
      portada: str(P.portada).slice(0, 40) };
    const tr = await Trabajo.create({ tarea: t._id, tareaFoto: { nombre: t.nombre, tipo: t.tipo, modelo: t.modelo, conexion: c.nombre }, fuentes, destino, parametros, lanzadoPor: res.locals.user._id });
    logAudit(req, 'armador.trabajo', [], { tarea: t.nombre, tipo: t.tipo });
    cola.despertar();
    res.json({ ok: true, id: String(tr._id) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo lanzar' }); }
});
router.get('/trabajos/:id', async (req, res) => {
  try {
    const t = valido(req.params.id) && await Trabajo.findById(req.params.id).lean();
    if (!t) return res.status(404).json({ error: 'No existe' });
    const imagenes = t.resultado && t.resultado.imagenes && t.resultado.imagenes.length ? await BancoImagen.find({ _id: { $in: t.resultado.imagenes } }).lean() : [];
    res.json({ trabajo: trabajoVista(t), imagenes: imagenes.map(bancoVista) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo' }); }
});
// Varios libros × varias tareas de una vez (Libros y archivos → «Lanzar tareas»): un trabajo por libro y
// tarea. Páginas: «seguir» arranca después de lo último que esa clase de tarea ya hizo en el libro (si ya
// lo hizo entero, se saltea) o «todo». cantidad 0 = todo lo que encuentre.
router.post('/trabajos-lote', async (req, res) => {
  try {
    const b = req.body || {};
    const fuentes = await Fuente.find({ _id: { $in: (Array.isArray(b.fuentes) ? b.fuentes : []).filter(valido).slice(0, 100) } }).lean();
    const tareas = await Tarea.find({ _id: { $in: (Array.isArray(b.tareas) ? b.tareas : []).filter(valido).slice(0, 10) }, activa: true, tipo: { $in: ['imagenes', 'capturas', 'ejercicios', 'libre'] } }).lean();
    if (!fuentes.length || !tareas.length) return res.status(400).json({ error: 'Elegí al menos un libro y una tarea.' });
    const cantidad = String(b.cantidad) === '0' ? 0 : num(b.cantidad, 40, 1, 500);
    const uso = await FU.usoDe(fuentes, { Trabajo, BancoImagen });
    const avisos = []; let n = 0, salteados = 0;
    for (const t of tareas) {
      const c = await Conexion.findById(t.conexion).lean();
      if (!c || !c.claveCifrada) { avisos.push(`«${t.nombre}»: su conexión no tiene clave`); continue; }
      if (sinVision(t, c)) { avisos.push(sinVision(t, c)); continue; }
      for (const f of fuentes) {
        if (['imagenes', 'capturas'].includes(t.tipo) && f.tipo !== 'pdf' && !(t.tipo === 'imagenes' && f.tipo === 'imagen')) continue;
        const max = f.paginas || 1;
        let desde = 1;
        if (b.paginas !== 'todo') {
          const u = uso.get(String(f._id)) || {};
          const rs = t.tipo === 'imagenes' ? u.rangosImagenes : t.tipo === 'capturas' ? u.rangosCapturas : t.tipo === 'ejercicios' ? u.rangosEjercicios : [];
          const ultima = (rs || []).reduce((a, r) => Math.max(a, r[1]), 0);
          if (ultima >= max && f.paginas) { salteados++; continue; }
          desde = ultima ? ultima + 1 : 1;
        }
        await Trabajo.create({ tarea: t._id, tareaFoto: { nombre: t.nombre, tipo: t.tipo, modelo: t.modelo, conexion: c.nombre },
          fuentes: [{ fuente: f._id, nombre: f.nombre, desde, hasta: max }], destino: {}, parametros: { cantidad, plantilla: 'revista' }, lanzadoPor: res.locals.user._id });
        n++;
      }
    }
    if (n) { logAudit(req, 'armador.trabajo', [], { lote: n, libros: fuentes.length, tareas: tareas.map(t => t.nombre).join(', ') }); cola.despertar(); }
    res.json({ ok: true, lanzados: n, salteados, avisos });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo' }); }
});

// Repetir un trabajo que falló o se canceló: mismos archivos, destino y parámetros. Se puede elegir
// otra tarea del mismo tipo (p. ej. la misma con otro modelo). Los del piloto se manejan desde la fila.
router.post('/trabajos/:id/repetir', async (req, res) => {
  try {
    const o = valido(req.params.id) && await Trabajo.findById(req.params.id).lean();
    if (!o) return res.status(404).json({ error: 'No existe' });
    if (o.piloto) return res.status(400).json({ error: 'Este trabajo es del piloto: reintentá o salteá la materia desde «Piloto automático».' });
    if (!['error', 'cancelado'].includes(o.estado)) return res.status(400).json({ error: 'Solo se repite un trabajo que falló o se canceló.' });
    const pedida = valido((req.body || {}).tarea) ? req.body.tarea : o.tarea;
    const t = await Tarea.findById(pedida).lean();
    if (!t || !t.activa) return res.status(400).json({ error: 'Elegí una tarea activa.' });
    if (t.tipo !== (o.tareaFoto || {}).tipo) return res.status(400).json({ error: 'La tarea tiene que ser del mismo tipo.' });
    const c = await Conexion.findById(t.conexion).lean();
    if (!c || !c.claveCifrada) return res.status(400).json({ error: 'La conexión de esa tarea no tiene clave.' });
    if (sinVision(t, c)) return res.status(400).json({ error: sinVision(t, c) });
    const tr = await Trabajo.create({ tarea: t._id, tareaFoto: { nombre: t.nombre, tipo: t.tipo, modelo: t.modelo, conexion: c.nombre }, fuentes: o.fuentes, destino: o.destino,
      parametros: o.parametros, lanzadoPor: res.locals.user._id });
    logAudit(req, 'armador.trabajo', [], { tarea: t.nombre, tipo: t.tipo, repite: String(o._id) });
    cola.despertar();
    res.json({ ok: true, id: String(tr._id) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo repetir' }); }
});
router.post('/trabajos/:id/cancelar', async (req, res) => {
  try {
    await Trabajo.updateOne({ _id: req.params.id, estado: 'cola' }, { $set: { estado: 'cancelado', fin: new Date() } });
    await Trabajo.updateOne({ _id: req.params.id, estado: 'corriendo' }, { $set: { cancelar: true } });
    // Si nadie lo está corriendo (el proceso se reinició y no late), se cancela acá mismo: si no, el
    // pedido de cancelar no lo leería nadie.
    const viejo = new Date(Date.now() - 2 * 60 * 1000);
    await Trabajo.updateOne({ _id: req.params.id, estado: 'corriendo', $or: [{ latido: { $lt: viejo } }, { latido: null }] }, { $set: { estado: 'cancelado', fin: new Date() } });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo' }); }
});

// ── Temarios del DCP (Diseños curriculares → Temarios por materia) ────────────────────────────
// Hash del texto del DCP por materia y escuela, para saber si un temario quedó viejo. Sacar el texto del
// PDF lleva un rato: se guarda 10 minutos.
const hashMemo = new Map();
async function hashDcp(planMateria, school) {
  const k = `${planMateria}|${school}`, h = hashMemo.get(k);
  if (h && Date.now() - h.t < 10 * 60000) return h.v;
  const tx = await TM.textoDcp({ DocumentoTexto }, planMateria, school);
  const v = tx ? TM.hashDe(tx) : '';
  hashMemo.set(k, { v, t: Date.now() });
  return v;
}
const estadoTemario = (tem, hash) => (!hash ? (tem ? 'sinpdf' : 'sindcp') : !tem ? 'sin' : tem.editado ? (tem.hash === hash ? 'editado' : 'editadoviejo') : tem.hash === hash ? 'listo' : 'cambio');
async function escuelaDe(req) {
  const id = str(req.query.escuela || (req.body || {}).escuela);
  return valido(id) ? School.findById(id).select('name modules.ideas.sectores').lean() : null;
}
const materiasDe = (esc) => ((esc && esc.modules && esc.modules.ideas && esc.modules.ideas.sectores) || []).filter(x => PLAN.SECTORES[x])
  .flatMap(sec => PLAN.SECTORES[sec].materias.map(m => PLAN.MATERIAS[m.id] || m).filter(m => m && m.id));

router.get('/temarios', async (req, res) => {
  try {
    const esc = await escuelaDe(req);
    if (!esc) return res.json({ materias: [] });
    const lista = materiasDe(esc);
    const tems = new Map((await DcpTemario.find({ planMateria: { $in: lista.map(m => m.id) } }).select('planMateria hash editado ejes.temas.codigo ejes.codigo sacadoEl').lean()).map(x => [x.planMateria, x]));
    const materias = [];
    for (const m of lista) {
      const tem = tems.get(m.id), hash = await hashDcp(m.id, esc._id);
      materias.push({ planMateria: m.id, nombre: m.nombre, especialidad: (PLAN.SECTORES[m.sector] || {}).nombre || '', anio: m.anio,
        estado: estadoTemario(tem, hash), ejes: tem ? tem.ejes.length : 0, temas: tem ? tem.ejes.reduce((a, e) => a + e.temas.length, 0) : 0, sacadoEl: tem && tem.sacadoEl });
    }
    const tareas = await Tarea.find({ activa: true, tipo: { $in: ['control_dcp', 'cuadernillo'] } }).select('nombre modelo tipo').lean();
    const p = await PIL.piloto();
    res.json({ materias, tareas: tareas.map(t => ({ id: String(t._id), nombre: t.nombre, modelo: t.modelo, tipo: t.tipo })), tareaSugerida: p.tareaControl ? String(p.tareaControl) : (tareas[0] ? String(tareas[0]._id) : '') });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo' }); }
});

router.get('/temarios/:pm', async (req, res) => {
  try {
    const pm = str(req.params.pm), m = PLAN.MATERIAS[pm];
    if (!m) return res.status(404).json({ error: 'No existe la materia' });
    const esc = await escuelaDe(req);
    const tem = await DcpTemario.findOne({ planMateria: pm }).lean();
    const hash = esc ? await hashDcp(pm, esc._id) : '';
    // Cobertura: el último control del cuadernillo de la biblioteca de esta escuela para la materia.
    let cobertura = null;
    if (esc) {
      const c = await Cuadernillo.findOne({ school: esc._id, course: null, planMateria: pm, 'controlDcp.items': { $exists: true } }).sort({ updatedAt: -1 }).select('titulo controlDcp temario').lean();
      if (c) {
        const cap = new Map(); ((c.temario && c.temario.mapa) || []).forEach((l, i) => l.forEach(cod => cap.set(cod, i + 1)));
        cobertura = { titulo: c.titulo, porcentaje: c.controlDcp.porcentaje, fecha: c.controlDcp.fecha, actual: !!(tem && c.controlDcp.temarioFirma && c.controlDcp.temarioFirma === TM.firma(tem)),
          items: Object.fromEntries((c.controlDcp.items || []).filter(x => x.codigo).map(x => [x.codigo, { estado: x.estado, donde: x.donde, capitulo: cap.get(x.codigo) || null }])) };
      }
    }
    res.json({ planMateria: pm, nombre: m.nombre, especialidad: (PLAN.SECTORES[m.sector] || {}).nombre || '', estado: estadoTemario(tem, hash),
      temario: tem ? { ejes: tem.ejes, modelo: tem.modelo, sacadoEl: tem.sacadoEl, editado: tem.editado, editadoEl: tem.editadoEl, costo: tem.costo } : null, cobertura });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo' }); }
});

// Guardar lo corregido a mano: se renumera (1, 1.1…) en el orden en que quedó y no se vuelve a sacar solo.
router.post('/temarios/:pm', async (req, res) => {
  try {
    const pm = str(req.params.pm);
    if (!PLAN.MATERIAS[pm]) return res.status(404).json({ error: 'No existe la materia' });
    const ejes = (Array.isArray((req.body || {}).ejes) ? req.body.ejes : []).slice(0, 20).map((e, i) => ({
      codigo: String(i + 1), nombre: str(e.nombre).replace(/\s+/g, ' ').trim().slice(0, 200),
      temas: (Array.isArray(e.temas) ? e.temas : []).map(x => str(typeof x === 'string' ? x : x && x.texto).replace(/\s+/g, ' ').trim().slice(0, 400)).filter(Boolean).slice(0, 40),
    })).filter(e => e.nombre && e.temas.length).map((e, i) => ({ codigo: String(i + 1), nombre: e.nombre, temas: e.temas.map((tx, j) => ({ codigo: `${i + 1}.${j + 1}`, texto: tx })) }));
    if (!ejes.length) return res.status(400).json({ error: 'El temario necesita al menos un eje con un tema.' });
    const esc = await escuelaDe(req);
    const ya = await DcpTemario.findOne({ planMateria: pm }).select('hash').lean();
    const hash = (ya && ya.hash) || (esc ? await hashDcp(pm, esc._id) : '');
    await DcpTemario.updateOne({ planMateria: pm }, { $set: { ejes, hash, editado: true, editadoPor: res.locals.user._id, editadoEl: new Date() }, $setOnInsert: { sacadoEl: new Date(), modelo: 'a mano' } }, { upsert: true });
    logAudit(req, 'armador.temario', [], { planMateria: pm, ejes: ejes.length, temas: ejes.reduce((a, e) => a + e.temas.length, 0) });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});

// Sacar (o volver a sacar) temarios con la IA: un trabajo por materia, con la tarea elegida.
router.post('/temarios-sacar', async (req, res) => {
  try {
    const b = req.body || {};
    const esc = await escuelaDe(req);
    if (!esc) return res.status(400).json({ error: 'Elegí la escuela (de su PDF sale el texto del DCP).' });
    const t = valido(b.tarea) && await Tarea.findOne({ _id: b.tarea, activa: true, tipo: { $in: ['control_dcp', 'cuadernillo'] } }).lean();
    if (!t) return res.status(400).json({ error: 'Elegí una tarea Redactor o Controlador activa: con su modelo se saca el temario.' });
    const c = await Conexion.findById(t.conexion).lean();
    if (!c || !c.claveCifrada) return res.status(400).json({ error: 'La conexión de esa tarea no tiene clave.' });
    let lista;
    if (b.faltantes) {
      const ya = new Set((await DcpTemario.find({}).select('planMateria').lean()).map(x => x.planMateria));
      lista = [];
      for (const m of materiasDe(esc)) if (!ya.has(m.id) && await hashDcp(m.id, esc._id)) lista.push(m.id);
    } else lista = PLAN.MATERIAS[str(b.planMateria)] ? [str(b.planMateria)] : [];
    if (!lista.length) return res.status(400).json({ error: b.faltantes ? 'No falta sacar ninguno (o las materias que faltan no tienen el DCP en PDF).' : 'Elegí la materia.' });
    const ocupadas = new Set((await Trabajo.find({ estado: { $in: ['cola', 'corriendo'] }, 'parametros.accion': 'temario' }).select('destino.planMateria').lean()).map(x => x.destino.planMateria));
    let n = 0;
    for (const pm of lista) {
      if (ocupadas.has(pm)) continue;
      await Trabajo.create({ tarea: t._id, tareaFoto: { nombre: t.nombre, tipo: t.tipo, modelo: t.modelo, conexion: c.nombre }, fuentes: [],
        destino: { school: esc._id, planMateria: pm, cuadernillo: null }, parametros: { accion: 'temario', forzar: !!b.forzar }, lanzadoPor: res.locals.user._id });
      n++;
    }
    logAudit(req, 'armador.temario.sacar', [], { materias: n, tarea: t.nombre });
    cola.despertar();
    res.json({ ok: true, lanzados: n });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo' }); }
});

// ── Banco de imágenes ────────────────────────────────────────────────────────────────────────
const bancoVista = (i) => ({ id: String(i._id), url: i.url, ancho: i.ancho, alto: i.alto, tipo: i.tipo, titulo: i.titulo, descripcion: i.descripcion, tags: i.tags, fuente: i.fuente, creado: i.createdAt, origen: i.origen || 'libro', autor: i.autor || '' });
router.get('/banco', async (req, res) => {
  try {
    const q = str(req.query.q).trim().slice(0, 80);
    const filtro = q ? { $or: [{ tags: q.toLowerCase() }, { titulo: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }] } : {};
    // Filtro por origen (specs/cuadernillo-fuentes.spec.md): de libros, del material del profe o (fase 2) notas.
    const origen = ['libro', 'docente', 'web'].includes(req.query.origen) ? req.query.origen : '';
    if (origen === 'libro') filtro.origen = { $nin: ['docente', 'web'] }; else if (origen) filtro.origen = origen;
    const [lista, porOrigen] = await Promise.all([BancoImagen.find(filtro).sort({ createdAt: -1 }).limit(200).lean(),
      BancoImagen.aggregate([{ $group: { _id: '$origen', n: { $sum: 1 } } }])]);
    const cuentas = { libro: 0, docente: 0, web: 0 };
    porOrigen.forEach(x => { cuentas[x._id === 'docente' || x._id === 'web' ? x._id : 'libro'] += x.n; });
    cuentas.notas = await require('../models/NotaWeb').countDocuments({ estado: 'ok' });
    res.json({ imagenes: lista.map(bancoVista), cuentas });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo' }); }
});
// Recomprimir las imágenes que ya estaban en el banco con el preset «banco» (el mismo criterio que las
// subidas de docentes y alumnos). Corre en segundo plano: responde enseguida y deja el ahorro en el log.
let comprimiendo = false;
router.post('/banco/comprimir', async (req, res) => {
  if (comprimiendo) return res.json({ ok: true, yaCorria: true });
  comprimiendo = true;
  const lista = await BancoImagen.find().select('url').lean();
  res.json({ ok: true, imagenes: lista.length });
  const IO = require('../services/imageOptimizer');
  let antes = 0, despues = 0;
  try {
    for (const im of lista) {
      const ruta = path.join(PUB, String(im.url).replace(/^\/+/, ''));
      try {
        const buf = fs.readFileSync(ruta);
        const o = await IO.optimizar(buf, 'banco', path.basename(ruta), { tolerante: true });
        antes += buf.length;
        if (!o.optimizada || o.bytes >= buf.length * 0.95) { despues += buf.length; continue; }
        const nueva = ruta.replace(/\.[a-z]+$/i, '.webp');
        fs.writeFileSync(nueva, o.buffer);
        if (nueva !== ruta) fs.rm(ruta, () => {});
        await BancoImagen.updateOne({ _id: im._id }, { $set: { url: String(im.url).replace(/\.[a-z]+$/i, '.webp'), ancho: o.width, alto: o.height } });
        despues += o.bytes;
      } catch (e) { /* archivo que falta o roto: se saltea */ }
    }
    require('../config/logger').info(`banco: recomprimido ${lista.length} imágenes, ${Math.round(antes / 1048576)} MB → ${Math.round(despues / 1048576)} MB`);
    logAudit(req, 'armador.banco.comprimir', [], { imagenes: lista.length, antesMB: Math.round(antes / 1048576), despuesMB: Math.round(despues / 1048576) });
  } finally { comprimiendo = false; }
});
router.post('/banco/:id', async (req, res) => {
  try {
    const b = req.body || {};
    await BancoImagen.updateOne({ _id: req.params.id }, { $set: { titulo: str(b.titulo).slice(0, 140), descripcion: str(b.descripcion).slice(0, 600),
      tags: (Array.isArray(b.tags) ? b.tags : str(b.tags).split(',')).map(x => str(x).trim().toLowerCase().slice(0, 40)).filter(Boolean).slice(0, 12) } });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});
router.post('/banco/:id/borrar', async (req, res) => {
  try {
    const i = valido(req.params.id) && await BancoImagen.findById(req.params.id);
    if (i) { await i.deleteOne(); }   // El archivo queda: puede estar en cuadernillos ya publicados.
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo borrar' }); }
});

// ── Cuadernillos en revisión → biblioteca ────────────────────────────────────────────────────
router.post('/cuadernillos/:id/estado', async (req, res) => {
  try {
    const e = ['revision', 'biblioteca'].includes((req.body || {}).estado) ? req.body.estado : null;
    if (!e || !valido(req.params.id)) return res.status(400).json({ error: 'No válido' });
    await Cuadernillo.updateOne({ _id: req.params.id, course: null }, { $set: { estado: e } });
    logAudit(req, 'armador.cuadernillo.estado', [], { estado: e });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo' }); }
});

// ── Notas de actualidad y sitios de confianza (specs/cuadernillo-fuentes.spec.md, C2) ──────────
const NotaWeb = require('../models/NotaWeb');
const NotaSitio = require('../models/NotaSitio');
const NW = require('../services/armador/notasWeb');
router.get('/notas', async (req, res) => {
  try {
    const [notas, sitios] = await Promise.all([NotaWeb.find({ estado: 'ok' }).sort({ createdAt: -1 }).limit(200).lean(), NW.sitios(NotaSitio)]);
    res.json({ notas: notas.map(n => ({ id: String(n._id), url: n.url, sitio: n.sitioNombre || n.sitio, titulo: n.titulo, bajada: n.bajada, parrafo: n.parrafo, fecha: n.fecha, imagen: n.imagen, planMateria: n.planMateria })),
      sitios: sitios.map(x => ({ id: String(x._id), dominio: x.dominio, nombre: x.nombre, abierto: x.abierto, rss: x.rss, activo: x.activo })) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo cargar' }); }
});
// Quitar una nota: no se vuelve a usar y sale de los cuadernillos que todavía están en revisión.
router.post('/notas/:id/quitar', async (req, res) => {
  try {
    if (!/^[0-9a-f]{24}$/.test(req.params.id)) return res.status(400).json({ error: 'Nota no válida' });
    const n = await NotaWeb.findByIdAndUpdate(req.params.id, { $set: { estado: 'quitada' } }).lean();
    if (!n) return res.status(404).json({ error: 'No existe' });
    const Cuadernillo = require('../models/Cuadernillo');
    let sacada = 0;
    for (const c of await Cuadernillo.find({ estado: 'revision', 'piezas.capitulos.bloques.nota': String(n._id) })) {
      c.piezas.capitulos.forEach(k => { const antes = k.bloques.length; k.bloques = k.bloques.filter(b => !(b.tipo === 'noticia' && b.nota === String(n._id))); sacada += antes - k.bloques.length; });
      c.markModified('piezas'); await c.save();
    }
    logAudit(req, 'armador.notaQuitada', [], { url: n.url, sacada });
    res.json({ ok: true, sacada });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo quitar' }); }
});
router.post('/sitios', async (req, res) => {
  try {
    const b = req.body || {};
    if (b.quitar) { await NotaSitio.deleteOne({ _id: b.quitar }); logAudit(req, 'armador.sitio', [], { quitar: b.quitar }); return res.json({ ok: true }); }
    let dom = String(b.dominio || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(dom)) return res.status(400).json({ error: 'Escribí el dominio, por ejemplo «losandes.com.ar».' });
    const rss = String(b.rss || '').trim();
    if (rss && !/^https?:\/\/[^\s]+$/.test(rss)) return res.status(400).json({ error: 'El canal RSS tiene que ser una dirección web.' });
    const x = await NotaSitio.findOneAndUpdate({ dominio: dom }, { $set: { nombre: String(b.nombre || dom).trim().slice(0, 60), abierto: !!b.abierto, rss, activo: b.activo !== false } }, { upsert: true, new: true });
    logAudit(req, 'armador.sitio', [], { dominio: dom, abierto: !!b.abierto });
    res.json({ ok: true, id: String(x._id) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});

module.exports = router;
