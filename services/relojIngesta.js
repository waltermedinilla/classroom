// Reloj de control de personal: lo que toca la base (specs/control-personal-zkteco.spec.md).
// Las dos vías (el reloj manda solo / el programa de la escuela) terminan acá: guardar sin
// duplicar, vincular cada número con una persona y actualizar la línea del día (PresenciaDia).

const FichadaReloj = require('../models/FichadaReloj');
const RelojVinculo = require('../models/RelojVinculo');
const PresenciaDia = require('../models/PresenciaDia');
const Reloj        = require('../models/Reloj');
const User         = require('../models/User');
const R = require('./reloj');

const S = (x) => String(x);

// Los ROLES del personal (los mismos que el presentismo). Un alumno nunca se vincula.
const ROLES_PERSONAL = ['admin', 'directivo', 'jefetaller', 'teacher', 'preceptor', 'jefe', 'soe', 'secretaria', 'celador'];

// pin → persona para una escuela: primero lo elegido a mano, después el DNI.
async function resolverPines(school, pines) {
  const unicos = [...new Set(pines)];
  const res = new Map();
  if (!unicos.length) return res;
  const vinculos = await RelojVinculo.find({ school, pin: { $in: unicos } }).lean();
  for (const v of vinculos) res.set(v.pin, v.persona);
  const faltan = unicos.filter(p => !res.has(p));
  if (faltan.length) {
    // El DNI puede estar guardado con puntos o espacios: se compara solo por los dígitos.
    const personas = await User.find({ school, active: { $ne: false }, role: { $in: ROLES_PERSONAL }, dni: { $nin: [null, ''] } }).select('dni').lean();
    const porDni = new Map(personas.map(p => [R.pinLimpio(p.dni), p._id]));
    for (const p of faltan) if (porDni.has(p)) res.set(p, porDni.get(p));
  }
  return res;
}

// Recalcula la línea del día de una persona en una fecha a partir de TODAS sus fichadas.
// Lo que marcó la Secretaria a mano manda: el reloj solo deja anotado lo suyo al lado.
async function actualizarDia(school, persona, fecha) {
  const fichadas = await FichadaReloj.find({ school, persona, fecha }).select('fechaHora').lean();
  const { entrada, salida } = R.entradaSalida(fichadas.map(f => f.fechaHora.slice(11)));
  if (!entrada) return;
  const actual = await PresenciaDia.findOne({ persona, fecha }).lean();
  const set = { school, relojEntrada: entrada, relojSalida: salida };
  const manual = actual && actual.fuente === 'manual' && actual.entrada;
  if (!manual) Object.assign(set, { entrada, salida, fuente: 'reloj' });
  await PresenciaDia.updateOne({ persona, fecha }, { $set: set }, { upsert: true });
}

// Guarda fichadas de un reloj. `fichadas` = [{ pin, fechaHora, estado, verificacion }] ya leídas.
// Devuelve { guardadas, repetidas, rechazadas }.
async function ingresar(reloj, fichadas, via, { ahora = new Date() } = {}) {
  const local = R.ahoraLocal(ahora);
  const validas = fichadas.filter(f => f && f.pin && R.fechaAceptable(f.fechaHora, local));
  const rechazadas = fichadas.length - validas.length;
  if (!validas.length) return { guardadas: 0, repetidas: 0, rechazadas };

  const personas = await resolverPines(reloj.school, validas.map(f => f.pin));
  const docs = validas.map(f => ({
    school: reloj.school, reloj: reloj._id, pin: f.pin, fechaHora: f.fechaHora, fecha: f.fechaHora.slice(0, 10),
    estado: f.estado || 0, verificacion: f.verificacion || 0, persona: personas.get(f.pin) || null, via,
  }));
  let guardadas = 0;
  try {
    const r = await FichadaReloj.insertMany(docs, { ordered: false });
    guardadas = r.length;
  } catch (e) {
    // Duplicados (el reloj reenvía): se ignoran; cualquier otro error sí se propaga.
    if (!(e && (e.code === 11000 || (e.writeErrors || []).every(w => (w.code || (w.err && w.err.code)) === 11000)))) throw e;
    guardadas = (e.insertedDocs || []).length || (e.result && e.result.insertedCount) || 0;
  }

  // Días a recalcular: cada persona vinculada × cada fecha que tocó esta tanda.
  const dias = new Set(docs.filter(d => d.persona).map(d => `${S(d.persona)}|${d.fecha}`));
  for (const k of dias) { const [p, f] = k.split('|'); await actualizarDia(reloj.school, p, f); }

  // Estado del reloj: última fichada y hora corrida (con la fichada más reciente, si llegó al momento).
  const ultima = validas.map(f => f.fechaHora).sort().pop();
  const set = { ultimoContacto: ahora };
  const d = R.desfase(ultima, local);
  if (d != null) set.desfaseSeg = d;
  set.ultimaFichada = ahora;
  await Reloj.updateOne({ _id: reloj._id }, { $set: set });
  return { guardadas, repetidas: docs.length - guardadas, rechazadas };
}

// Vincula a mano un número del reloj con una persona y reprocesa sus fichadas viejas.
async function vincular(school, pin, persona, por) {
  await RelojVinculo.updateOne({ school, pin }, { $set: { persona, por } }, { upsert: true });
  await FichadaReloj.updateMany({ school, pin }, { $set: { persona } });
  const fechas = await FichadaReloj.distinct('fecha', { school, pin });
  for (const f of fechas) await actualizarDia(school, persona, f);
  return fechas.length;
}

// Contacto sin fichadas (saludo o pulso): solo el estado y la dirección de internet.
async function contacto(reloj, ip, ahora = new Date()) {
  const set = { ultimoContacto: ahora };
  if (ip && reloj.ip && ip !== reloj.ip) set.ipCambio = ahora;
  if (ip) set.ip = ip;
  await Reloj.updateOne({ _id: reloj._id }, { $set: set });
}

module.exports = { ROLES_PERSONAL, resolverPines, actualizarDia, ingresar, vincular, contacto };
