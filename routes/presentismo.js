// Presentismo del personal (specs/presentismo.spec.md).
//
// Dos routers:
//   /presentismo             lo de cada persona: su historial y "Avisar a secretaría".
//   /secretaria/presentismo  el tablero de Secretaria/Directivo/Admin: marcar, licencias,
//                            suplencias, horario laboral, asignación virtual y el mes por persona.
// Todo cuelga del módulo `presentismo`, que prende el superadmin.

const express  = require('express');
const mongoose = require('mongoose');

const User              = require('../models/User');
const Course            = require('../models/Course');
const PresenciaDia      = require('../models/PresenciaDia');
const Licencia          = require('../models/Licencia');
const Suplencia         = require('../models/Suplencia');
const HorarioLaboral    = require('../models/HorarioLaboral');
const AsignacionVirtual = require('../models/AsignacionVirtual');

const { requireAuth }        = require('../middleware/auth');
const { requireModulo }      = require('../middleware/modulos');
const { sectionGuard }       = require('../middleware/sections');
const { loadPreceptorScope } = require('../middleware/preceptor');
const { requireSecretaria }  = require('../middleware/secretaria');
const { logAudit }           = require('../middleware/audit');
const { logDeRuta }          = require('../middleware/route-log');
const Reloj             = require('../models/Reloj');
const FichadaReloj      = require('../models/FichadaReloj');
const { opcionActiva }  = require('../config/modulos');
const P = require('../services/presentismo');
const D = require('../services/presentismoDatos');
const R  = require('../services/reloj');
const RI = require('../services/relojIngesta');
const L = require('../services/libroTemas');

const oid = (id) => new mongoose.Types.ObjectId(String(id));
const str = (x) => (x == null ? '' : String(x));
const valido = (id) => mongoose.isValidObjectId(id);

// ── /presentismo: lo de cada persona ─────────────────────────────────────────────────────────

const mio = express.Router();
mio.use(requireAuth, requireModulo('presentismo'));
mio.use((req, res, next) => (['student', 'superadmin'].includes(res.locals.user.role) ? res.status(403).send('Acceso denegado') : next()));

// GET /presentismo — la línea del día (va en el header) y las últimas dos semanas.
mio.get('/', async (req, res) => {
  try {
    const hoy = L.hoyEscuela();
    const desde = L.sumarDias(hoy, -13);
    const m = await D.estados({ school: res.locals.user.school, personas: [res.locals.user], desde, hasta: hoy, hoy });
    const dias = (m.get(String(res.locals.user._id)) || []).filter(d => d.estado !== 'noCorresponde' || d.entrada).reverse();
    res.render('presentismo/mio', { dias, etiqueta: P.ETIQUETA_ESTADO, etiquetaLicencia: P.ETIQUETA_LICENCIA, fechaCorta: L.fechaCorta });
  } catch (err) { logDeRuta(err, res); res.status(500).send('Error del servidor'); }
});

// POST /presentismo/avisar — body { texto }. Le llega a secretaría en el tablero del día.
mio.post('/avisar', async (req, res) => {
  try {
    const u = res.locals.user;
    if (!u.school) return res.status(400).json({ error: 'Tu usuario no tiene escuela.' });
    const texto = str((req.body || {}).texto).replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!texto) return res.status(400).json({ error: 'Escribí el aviso.' });
    const hoy = L.hoyEscuela();
    const actual = await PresenciaDia.findOne({ persona: u._id, fecha: hoy }).select('avisos').lean();
    if (actual && (actual.avisos || []).length >= 5) return res.status(429).json({ error: 'Ya mandaste varios avisos hoy.' });
    await PresenciaDia.updateOne({ persona: u._id, fecha: hoy },
      { $setOnInsert: { school: u.school }, $push: { avisos: { texto, fecha: new Date() } } }, { upsert: true });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo avisar' }); }
});

// ── /secretaria/presentismo: el tablero ──────────────────────────────────────────────────────

const panel = express.Router();
panel.use(requireAuth, requireSecretaria, requireModulo('presentismo'), sectionGuard('secretaria'), loadPreceptorScope);

const ROLES_MARCAN = ['secretaria', 'directivo', 'admin'];   // D1 (+ control total)
const ROLES_VIRTUAL = ['directivo', 'admin'];
const puedeMarcar = (u) => ROLES_MARCAN.includes(u.role);
const alcance = (req, res) => (res.locals.user.role === 'secretaria' ? req.scopeDivisionIds : null);

// La persona tiene que estar en el personal que le toca a quien mira. Devuelve el doc o null.
async function personaVisible(req, res, id) {
  if (!valido(id)) return null;
  const lista = await D.personalVisible(res.locals.user.school, alcance(req, res));
  return lista.find(p => String(p._id) === String(id)) || null;
}
const sinEscuela = (res) => { if (!res.locals.user.school) { res.status(400).json({ error: 'Tu usuario no tiene escuela asignada.' }); return true; } return false; };

// GET /secretaria/presentismo?fecha=&rol=
panel.get('/', async (req, res) => {
  try {
    const school = res.locals.user.school;
    if (!school) return res.render('secretaria/no-scope', { motivo: 'sin-escuela' });
    const hoy = L.hoyEscuela();
    const fecha = L.fechaValida(str(req.query.fecha)) && str(req.query.fecha) <= hoy ? str(req.query.fecha) : hoy;
    let personas = await D.personalVisible(school, alcance(req, res));
    const m = await D.estados({ school, personas, desde: fecha, hasta: fecha, hoy });
    const rol = str(req.query.rol);
    let filas = personas.map(p => ({ persona: p, ...(m.get(String(p._id)) || [])[0] }))
      .filter(f => f.estado && (f.estado !== 'noCorresponde' || f.entrada || (f.avisos || []).length));
    if (rol) filas = filas.filter(f => f.persona.role === rol);
    const ORDEN = { sinRegistro: 0, ausente: 1, licencia: 2, todavia: 3, virtual: 4, establecimiento: 5, noCorresponde: 6 };
    filas.sort((a, b) => ORDEN[a.estado] - ORDEN[b.estado] || a.persona.name.localeCompare(b.persona.name, 'es'));

    // Licencias vigentes ese día con su suplencia (o sin ella).
    const ids = personas.map(p => p._id);
    const licencias = await Licencia.find({ persona: { $in: ids }, anulada: false, desde: { $lte: fecha }, hasta: { $gte: fecha } })
      .populate('persona', 'name role').lean();
    const sups = licencias.length ? await Suplencia.find({ licencia: { $in: licencias.map(l => l._id) }, terminadaEl: null })
      .populate('suplente', 'name').populate('materias', 'name').lean() : [];
    const conMaterias = new Set((await Course.find({ $or: [{ owner: { $in: ids } }, { coTeachers: { $in: ids } }] }).select('owner coTeachers').lean())
      .flatMap(c => [c.owner, ...(c.coTeachers || [])]).filter(Boolean).map(String));
    const licenciasDia = licencias.map(l => ({ ...l, suplencias: sups.filter(s => String(s.licencia) === String(l._id)),
      tieneMaterias: conMaterias.has(String(l.persona._id)) }));

    const conReloj = opcionActiva(res.locals.school, 'presentismo', 'reloj');
    const reloj = conReloj ? await resumenReloj(school) : null;
    res.render('secretaria/presentismo', {
      activePage: 'presentismo', fecha, hoy, filas, rol, licenciasDia, conReloj, reloj,
      resumen: P.resumen(filas), personas, roles: [...new Set(personas.map(p => p.role))],
      etiqueta: P.ETIQUETA_ESTADO, etiquetaLicencia: P.ETIQUETA_LICENCIA, tiposLicencia: P.TIPOS_LICENCIA,
      fechaCorta: L.fechaCorta, ahora: P.horaEscuela(),
      puedeMarcar: puedeMarcar(res.locals.user), puedeVirtual: ROLES_VIRTUAL.includes(res.locals.user.role),
    });
  } catch (err) { logDeRuta(err, res); res.status(500).send('Error del servidor'); }
});

// POST /secretaria/presentismo/marcar — { persona, fecha, entrada?, salida?, motivo? }
// Mientras no esté el reloj, la presencia la marca la Secretaria (D1).
panel.post('/marcar', async (req, res) => {
  if (!puedeMarcar(res.locals.user)) return res.status(403).json({ error: 'No tenés permiso para marcar.' });
  if (sinEscuela(res)) return;
  try {
    const b = req.body || {};
    const p = await personaVisible(req, res, b.persona);
    if (!p) return res.status(403).json({ error: 'Esa persona no está a tu cargo.' });
    const hoy = L.hoyEscuela();
    const fecha = str(b.fecha) || hoy;
    if (!L.fechaValida(fecha) || fecha > hoy) return res.status(400).json({ error: 'Fecha inválida.' });
    const set = { school: res.locals.user.school, fuente: 'manual', ausente: false, por: res.locals.user._id };
    if (b.entrada !== undefined) {
      if (b.entrada && !P.horaValida(b.entrada)) return res.status(400).json({ error: 'Hora de entrada inválida (HH:MM).' });
      set.entrada = b.entrada || null;
    }
    if (b.salida !== undefined) {
      if (b.salida && !P.horaValida(b.salida)) return res.status(400).json({ error: 'Hora de salida inválida (HH:MM).' });
      set.salida = b.salida || null;
    }
    if (b.motivo !== undefined) set.motivo = str(b.motivo).trim().slice(0, 200);
    const actual = await PresenciaDia.findOne({ persona: p._id, fecha }).lean();
    const entrada = set.entrada !== undefined ? set.entrada : actual && actual.entrada;
    const salida = set.salida !== undefined ? set.salida : actual && actual.salida;
    if (salida && !entrada) return res.status(400).json({ error: 'Primero marcá la entrada.' });
    if (entrada && salida && salida <= entrada) return res.status(400).json({ error: 'La salida tiene que ser después de la entrada.' });
    await PresenciaDia.updateOne({ persona: p._id, fecha }, { $set: set }, { upsert: true });
    logAudit(req, 'presentismo.marcar', [{ type: 'user', id: p._id, name: p.name }], { fecha, entrada: entrada || null, salida: salida || null });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo marcar' }); }
});

// POST /secretaria/presentismo/ausente — { persona, fecha, motivo, deshacer? }
panel.post('/ausente', async (req, res) => {
  if (!puedeMarcar(res.locals.user)) return res.status(403).json({ error: 'No tenés permiso.' });
  if (sinEscuela(res)) return;
  try {
    const b = req.body || {};
    const p = await personaVisible(req, res, b.persona);
    if (!p) return res.status(403).json({ error: 'Esa persona no está a tu cargo.' });
    const fecha = str(b.fecha);
    if (!L.fechaValida(fecha) || fecha > L.hoyEscuela()) return res.status(400).json({ error: 'Fecha inválida.' });
    const ausente = !b.deshacer;
    await PresenciaDia.updateOne({ persona: p._id, fecha },
      { $set: { school: res.locals.user.school, ausente, entrada: null, salida: null, motivo: str(b.motivo).trim().slice(0, 200), por: res.locals.user._id } },
      { upsert: true });
    logAudit(req, 'presentismo.ausente', [{ type: 'user', id: p._id, name: p.name }], { fecha, deshacer: !ausente });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});

// POST /secretaria/presentismo/licencia — { persona, desde, hasta, tipo, nota } (D3)
panel.post('/licencia', async (req, res) => {
  if (!puedeMarcar(res.locals.user)) return res.status(403).json({ error: 'No tenés permiso para cargar licencias.' });
  if (sinEscuela(res)) return;
  try {
    const p = await personaVisible(req, res, (req.body || {}).persona);
    if (!p) return res.status(403).json({ error: 'Esa persona no está a tu cargo.' });
    const v = P.validarLicencia(req.body);
    if (!v.ok) return res.status(400).json({ error: v.error });
    const lic = await Licencia.create({ ...v.licencia, school: res.locals.user.school, persona: p._id, por: res.locals.user._id });
    logAudit(req, 'presentismo.licencia', [{ type: 'user', id: p._id, name: p.name }], { tipo: v.licencia.tipo, desde: v.licencia.desde, hasta: v.licencia.hasta });
    res.json({ ok: true, id: String(lic._id) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo cargar la licencia' }); }
});

panel.post('/licencia/:id/anular', async (req, res) => {
  if (!puedeMarcar(res.locals.user)) return res.status(403).json({ error: 'No tenés permiso.' });
  if (!valido(req.params.id)) return res.status(404).json({ error: 'No existe.' });
  try {
    const lic = await Licencia.findOne({ _id: req.params.id, school: res.locals.user.school });
    if (!lic || !(await personaVisible(req, res, lic.persona))) return res.status(404).json({ error: 'No existe.' });
    lic.anulada = true; await lic.save();
    // Una licencia anulada no deja suplencias abiertas.
    const sups = await Suplencia.find({ licencia: lic._id, terminadaEl: null });
    for (const s of sups) { s.terminadaEl = new Date(); await s.save(); D.olvidarSuplencias(s.suplente); }
    const p = await User.findById(lic.persona).select('name').lean();
    logAudit(req, 'presentismo.licencia_anular', [{ type: 'user', id: lic.persona, name: p ? p.name : '' }], { desde: lic.desde, hasta: lic.hasta });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo anular' }); }
});

// GET /secretaria/presentismo/licencia/:id/suplencia — datos para el formulario: las materias
// del titular y quiénes pueden suplir (personal de la escuela).
panel.get('/licencia/:id/suplencia', async (req, res) => {
  if (!valido(req.params.id)) return res.status(404).json({ error: 'No existe.' });
  try {
    const lic = await Licencia.findOne({ _id: req.params.id, school: res.locals.user.school, anulada: false }).lean();
    if (!lic || !(await personaVisible(req, res, lic.persona))) return res.status(404).json({ error: 'No existe.' });
    const [materias, candidatos] = await Promise.all([
      Course.find({ $or: [{ owner: lic.persona }, { coTeachers: lic.persona }] }).populate('division', 'name').select('name division').sort({ name: 1 }).lean(),
      User.find({ school: res.locals.user.school, active: { $ne: false }, _id: { $ne: lic.persona },
        role: { $in: ['teacher', 'jefe', 'jefetaller', 'directivo', 'preceptor'] } }).select('name').sort({ name: 1 }).lean(),
    ]);
    res.json({ licencia: { desde: lic.desde, hasta: lic.hasta },
      materias: materias.map(m => ({ id: String(m._id), name: `${m.name}${m.division ? ' · ' + m.division.name : ''}` })),
      candidatos: candidatos.map(u => ({ id: String(u._id), name: u.name })) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo cargar' }); }
});

// POST /secretaria/presentismo/suplencia — { licencia, suplente, desde?, hasta?, materias? } (D6)
panel.post('/suplencia', async (req, res) => {
  if (!puedeMarcar(res.locals.user)) return res.status(403).json({ error: 'No tenés permiso para asignar suplencias.' });
  if (sinEscuela(res)) return;
  try {
    const b = req.body || {};
    if (!valido(b.licencia) || !valido(b.suplente)) return res.status(400).json({ error: 'Elegí la licencia y el suplente.' });
    const school = res.locals.user.school;
    const lic = await Licencia.findOne({ _id: b.licencia, school, anulada: false }).lean();
    if (!lic || !(await personaVisible(req, res, lic.persona))) return res.status(404).json({ error: 'La licencia no existe.' });
    if (String(b.suplente) === String(lic.persona)) return res.status(400).json({ error: 'El suplente no puede ser el titular.' });
    const suplente = await User.findOne({ _id: b.suplente, school, active: { $ne: false } }).select('name role').lean();
    if (!suplente || ['student', 'superadmin', 'celador'].includes(suplente.role)) return res.status(400).json({ error: 'Ese suplente no es válido.' });
    const v = P.validarSuplencia(b, lic);
    if (!v.ok) return res.status(400).json({ error: v.error });
    // Solo materias del TITULAR: un id de otra materia se descarta.
    const delTitular = (await Course.find({ $or: [{ owner: lic.persona }, { coTeachers: lic.persona }] }).select('_id').lean()).map(c => String(c._id));
    const pedidas = Array.isArray(b.materias) && b.materias.length ? b.materias.map(String) : delTitular;
    const materias = pedidas.filter(id => delTitular.includes(id));
    if (!materias.length) return res.status(400).json({ error: 'El titular no tiene materias para cubrir.' });
    const s = await Suplencia.create({ school, licencia: lic._id, titular: lic.persona, suplente: suplente._id,
      materias: materias.map(oid), desde: v.desde, hasta: v.hasta, por: res.locals.user._id });
    D.olvidarSuplencias(suplente._id);
    logAudit(req, 'presentismo.suplencia', [{ type: 'user', id: suplente._id, name: suplente.name }],
      { titular: String(lic.persona), materias: materias.length, desde: v.desde, hasta: v.hasta });
    res.json({ ok: true, id: String(s._id) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo asignar la suplencia' }); }
});

// POST /secretaria/presentismo/suplencia/:id — { terminar: true } | { hasta }
panel.post('/suplencia/:id', async (req, res) => {
  if (!puedeMarcar(res.locals.user)) return res.status(403).json({ error: 'No tenés permiso.' });
  if (!valido(req.params.id)) return res.status(404).json({ error: 'No existe.' });
  try {
    const s = await Suplencia.findOne({ _id: req.params.id, school: res.locals.user.school, terminadaEl: null });
    if (!s || !(await personaVisible(req, res, s.titular))) return res.status(404).json({ error: 'No existe.' });
    const b = req.body || {};
    if (b.terminar) s.terminadaEl = new Date();
    else {
      const hasta = str(b.hasta);
      if (!L.fechaValida(hasta) || hasta < s.desde) return res.status(400).json({ error: 'Fecha inválida.' });
      s.hasta = hasta;
    }
    await s.save();
    D.olvidarSuplencias(s.suplente);
    const sup = await User.findById(s.suplente).select('name').lean();
    logAudit(req, 'presentismo.suplencia_cambiar', [{ type: 'user', id: s.suplente, name: sup ? sup.name : '' }], b.terminar ? { terminada: true } : { hasta: s.hasta });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo cambiar' }); }
});

// POST /secretaria/presentismo/horario/:persona — { dias: [{ dia, entrada, salida }] }
panel.post('/horario/:persona', async (req, res) => {
  if (!puedeMarcar(res.locals.user)) return res.status(403).json({ error: 'No tenés permiso.' });
  if (sinEscuela(res)) return;
  try {
    const p = await personaVisible(req, res, req.params.persona);
    if (!p) return res.status(403).json({ error: 'Esa persona no está a tu cargo.' });
    const v = P.validarHorarioLaboral((req.body || {}).dias);
    if (!v.ok) return res.status(400).json({ error: v.error });
    if (!v.dias.length) await HorarioLaboral.deleteOne({ persona: p._id });
    else await HorarioLaboral.updateOne({ persona: p._id }, { $set: { school: res.locals.user.school, dias: v.dias, por: res.locals.user._id } }, { upsert: true });
    logAudit(req, 'presentismo.horario', [{ type: 'user', id: p._id, name: p.name }], { dias: v.dias.length });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar el horario' }); }
});

// POST /secretaria/presentismo/virtual — { persona, fecha, nota, borrar? } (directivo y admin)
panel.post('/virtual', async (req, res) => {
  if (!ROLES_VIRTUAL.includes(res.locals.user.role)) return res.status(403).json({ error: 'Solo dirección o administración asignan trabajo virtual.' });
  if (sinEscuela(res)) return;
  try {
    const b = req.body || {};
    const p = await personaVisible(req, res, b.persona);
    if (!p) return res.status(403).json({ error: 'Esa persona no está en la escuela.' });
    const fecha = str(b.fecha);
    if (!L.fechaValida(fecha)) return res.status(400).json({ error: 'Fecha inválida.' });
    if (b.borrar) await AsignacionVirtual.deleteOne({ persona: p._id, fecha });
    else await AsignacionVirtual.updateOne({ persona: p._id, fecha },
      { $set: { school: res.locals.user.school, nota: str(b.nota).trim().slice(0, 120), por: res.locals.user._id } }, { upsert: true });
    logAudit(req, 'presentismo.virtual', [{ type: 'user', id: p._id, name: p.name }], { fecha, borrar: !!b.borrar });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});

// GET /secretaria/presentismo/persona/:id?mes=YYYY-MM[&csv=1] — el mes de una persona (F3).
panel.get('/persona/:id', async (req, res) => {
  try {
    const p = await personaVisible(req, res, req.params.id);
    if (!p) return res.status(403).send('Acceso denegado');
    const hoy = L.hoyEscuela();
    const mes = /^\d{4}-\d{2}$/.test(str(req.query.mes)) ? str(req.query.mes) : hoy.slice(0, 7);
    const dias = P.diasDelMes(mes).filter(f => f <= hoy);
    const m = dias.length ? await D.estados({ school: res.locals.user.school, personas: [p], desde: dias[0], hasta: dias[dias.length - 1], hoy }) : new Map();
    const filas = (m.get(String(p._id)) || []).filter(d => d.estado !== 'noCorresponde' || d.entrada);
    if (req.query.csv) {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="presentismo-${mes}.csv"`);
      return res.send(P.csvDelMes(p.name, filas));
    }
    const horario = await HorarioLaboral.findOne({ persona: p._id }).lean();
    const [y, mm] = mes.split('-').map(Number);
    const otro = (d) => { const t = new Date(Date.UTC(y, mm - 1 + d, 1)); return t.toISOString().slice(0, 7); };
    res.render('secretaria/presentismo-persona', {
      activePage: 'presentismo', persona: p, mes, filas, resumen: P.resumen(filas), horario,
      anterior: otro(-1), siguiente: otro(1) <= hoy.slice(0, 7) ? otro(1) : null,
      etiqueta: P.ETIQUETA_ESTADO, etiquetaLicencia: P.ETIQUETA_LICENCIA, fechaCorta: L.fechaCorta,
      puedeMarcar: puedeMarcar(res.locals.user), puedeVirtual: ROLES_VIRTUAL.includes(res.locals.user.role), hoy,
    });
  } catch (err) { logDeRuta(err, res); res.status(500).send('Error del servidor'); }
});

// ── Reloj de control de personal (specs/control-personal-zkteco.spec.md) ─────────────────────

const ROLES_REGISTRAN_RELOJ = ['directivo', 'admin'];
const conRelojOpc = (res) => opcionActiva(res.locals.school, 'presentismo', 'reloj');

// Lo que se muestra del reloj principal de la escuela (el más reciente en hablar) y los sin dueño.
async function resumenReloj(school) {
  const relojes = await Reloj.find({ school, activo: true }).sort({ ultimoContacto: -1 }).lean();
  const sinDueno = await FichadaReloj.aggregate([
    { $match: { school: oid(school), persona: null } },
    { $sort: { fechaHora: -1 } },
    { $group: { _id: '$pin', n: { $sum: 1 }, ultimas: { $push: '$fechaHora' } } },
    { $sort: { _id: 1 } }, { $limit: 100 },
  ]);
  return {
    relojes: relojes.map(r => ({ ...r, sinContacto: R.sinContacto(r.ultimoContacto), desfase: R.desfaseTexto(r.desfaseSeg), claveHash: undefined })),
    sinDueno: sinDueno.map(x => ({ pin: x._id, n: x.n, ultimas: x.ultimas.slice(0, 3) })),
  };
}

// GET /secretaria/presentismo/reloj — estado del reloj, fichadas sin dueño, últimas fichadas.
panel.get('/reloj', async (req, res) => {
  try {
    if (!conRelojOpc(res)) return res.status(404).send('No encontrado');
    const school = res.locals.user.school;
    if (!school) return res.render('secretaria/no-scope', { motivo: 'sin-escuela' });
    const hoy = L.hoyEscuela();
    const [info, ultimas, hoyN, personas, pines, vinculadosPin] = await Promise.all([
      resumenReloj(school),
      FichadaReloj.find({ school }).sort({ fechaHora: -1 }).limit(15).populate('persona', 'name').lean(),
      FichadaReloj.countDocuments({ school, fecha: hoy }),
      D.personalVisible(school, alcance(req, res)),
      FichadaReloj.distinct('pin', { school, fecha: { $gte: L.sumarDias(hoy, -30) } }),
      FichadaReloj.distinct('pin', { school, fecha: { $gte: L.sumarDias(hoy, -30) }, persona: { $ne: null } }),
    ]);
    res.render('secretaria/presentismo-reloj', {
      activePage: 'presentismo', ...info, ultimas, hoyN, personas, pines: pines.length, vinculados: vinculadosPin.length,
      puedeMarcar: puedeMarcar(res.locals.user), puedeRegistrar: ROLES_REGISTRAN_RELOJ.includes(res.locals.user.role),
      verificacion: R.verificacionTexto, servidor: req.get('host') || 'sanjose.escuela.site', claveNueva: null,
    });
  } catch (err) { logDeRuta(err, res); res.status(500).send('Error del servidor'); }
});

// POST /secretaria/presentismo/reloj/vincular — { pin, persona }
panel.post('/reloj/vincular', async (req, res) => {
  if (!conRelojOpc(res)) return res.status(404).json({ error: 'No disponible' });
  if (!puedeMarcar(res.locals.user)) return res.status(403).json({ error: 'No tenés permiso.' });
  if (sinEscuela(res)) return;
  try {
    const b = req.body || {};
    const pin = R.pinLimpio(b.pin);
    if (!pin) return res.status(400).json({ error: 'Falta el número.' });
    const p = await personaVisible(req, res, b.persona);
    if (!p) return res.status(403).json({ error: 'Esa persona no está a tu cargo.' });
    const dias = await RI.vincular(res.locals.user.school, pin, p._id, res.locals.user._id);
    logAudit(req, 'reloj.vincular', [{ type: 'user', id: p._id, name: p.name }], { pin, dias });
    res.json({ ok: true, dias });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo vincular' }); }
});

// POST /secretaria/presentismo/reloj/registrar — { nombre, serie, via } (directivo / admin)
panel.post('/reloj/registrar', async (req, res) => {
  if (!conRelojOpc(res)) return res.status(404).json({ error: 'No disponible' });
  if (!ROLES_REGISTRAN_RELOJ.includes(res.locals.user.role)) return res.status(403).json({ error: 'Lo registra el directivo o el administrador.' });
  if (sinEscuela(res)) return;
  try {
    const b = req.body || {};
    const serie = R.serieLimpia(b.serie);
    const nombre = str(b.nombre).trim().slice(0, 60) || 'Reloj';
    const via = b.via === 'programa' ? 'programa' : 'adms';
    if (serie.length < 4) return res.status(400).json({ error: 'Revisá el número de serie (Menú → Información del sistema).' });
    const otro = await Reloj.findOne({ serie }).lean();
    if (otro && String(otro.school) !== String(res.locals.user.school)) return res.status(409).json({ error: 'Ese número de serie ya está registrado en otra escuela.' });
    const clave = via === 'programa' ? R.generarClave() : null;
    const set = { school: res.locals.user.school, nombre, via, activo: true, por: res.locals.user._id };
    if (clave) set.claveHash = R.hashClave(clave);
    await Reloj.updateOne({ serie }, { $set: set }, { upsert: true });
    logAudit(req, 'reloj.registrar', [], { serie, nombre, via });
    res.json({ ok: true, clave });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo registrar' }); }
});

// POST /secretaria/presentismo/reloj/:id/clave — nueva clave para el programa (la vieja deja de andar).
panel.post('/reloj/:id/clave', async (req, res) => {
  if (!conRelojOpc(res)) return res.status(404).json({ error: 'No disponible' });
  if (!ROLES_REGISTRAN_RELOJ.includes(res.locals.user.role)) return res.status(403).json({ error: 'No tenés permiso.' });
  try {
    if (!valido(req.params.id)) return res.status(404).json({ error: 'No existe' });
    const clave = R.generarClave();
    const r = await Reloj.updateOne({ _id: req.params.id, school: res.locals.user.school }, { $set: { claveHash: R.hashClave(clave), via: 'programa' } });
    if (!r.matchedCount) return res.status(404).json({ error: 'No existe' });
    logAudit(req, 'reloj.clave', [], { reloj: req.params.id });
    res.json({ ok: true, clave });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo' }); }
});

// POST /secretaria/presentismo/reloj/:id/quitar — deja de aceptar sus fichadas (no borra las guardadas).
panel.post('/reloj/:id/quitar', async (req, res) => {
  if (!conRelojOpc(res)) return res.status(404).json({ error: 'No disponible' });
  if (!ROLES_REGISTRAN_RELOJ.includes(res.locals.user.role)) return res.status(403).json({ error: 'No tenés permiso.' });
  try {
    if (!valido(req.params.id)) return res.status(404).json({ error: 'No existe' });
    const r = await Reloj.updateOne({ _id: req.params.id, school: res.locals.user.school }, { $set: { activo: false } });
    if (!r.matchedCount) return res.status(404).json({ error: 'No existe' });
    logAudit(req, 'reloj.quitar', [], { reloj: req.params.id });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo' }); }
});

module.exports = { mio, panel };
