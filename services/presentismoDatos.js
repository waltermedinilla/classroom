// Presentismo: junta de Mongo lo que necesita services/presentismo.js (puro).
// specs/presentismo.spec.md.

const mongoose = require('mongoose');
const User              = require('../models/User');
const Course            = require('../models/Course');
const Horario           = require('../models/Horario');
const IngresoDiario     = require('../models/IngresoDiario');
const CalendarioEscolar = require('../models/CalendarioEscolar');
const PresenciaDia      = require('../models/PresenciaDia');
const Licencia          = require('../models/Licencia');
const Suplencia         = require('../models/Suplencia');
const HorarioLaboral    = require('../models/HorarioLaboral');
const AsignacionVirtual = require('../models/AsignacionVirtual');
const P = require('./presentismo');
const L = require('./libroTemas');

const oid = (id) => new mongoose.Types.ObjectId(String(id));
const S = (x) => String(x);

// Todo el personal: cualquiera de la escuela que no sea alumno (ni superadmin).
const ROLES_PERSONAL = ['admin', 'directivo', 'jefetaller', 'teacher', 'preceptor', 'jefe', 'soe', 'secretaria', 'celador'];

// personas: [{ _id, name, role }]. scopeDivisionIds: para la Secretaria (null = todo).
// Devuelve la lista de personas que le tocan a quien mira.
async function personalVisible(school, scopeDivisionIds = null) {
  const personas = await User.find({ school, active: { $ne: false }, role: { $in: ROLES_PERSONAL } })
    .select('name role roles').sort({ name: 1 }).lean();
  if (!scopeDivisionIds) return personas;
  // Secretaria (alcance por cursos): los docentes que dictan en sus cursos, y todo el personal
  // que no tiene materias (celadores, preceptores…), que no depende de un curso.
  const cursos = await Course.find({ school, division: { $in: scopeDivisionIds.map(oid) } }).select('owner coTeachers').lean();
  const docentesAlcance = new Set(cursos.flatMap(c => [c.owner, ...(c.coTeachers || [])]).filter(Boolean).map(S));
  const conMaterias = new Set((await Course.find({ school }).select('owner coTeachers').lean())
    .flatMap(c => [c.owner, ...(c.coTeachers || [])]).filter(Boolean).map(S));
  return personas.filter(p => docentesAlcance.has(S(p._id)) || !conMaterias.has(S(p._id)));
}

// El contexto de la escuela para un rango de fechas: grilla y calendario.
async function contextoEscuela(school, desde, hasta) {
  const [grilla, cal] = await Promise.all([
    Horario.findOne({ school }).lean(),
    CalendarioEscolar.find({ school, fecha: { $gte: desde, $lte: hasta } }).lean(),
  ]);
  return { grilla, calendario: new Map(cal.map(c => [c.fecha, c])) };
}

// Estados de varias personas en varias fechas. Devuelve Map personaId → [estado por fecha].
async function estados({ school, personas, desde, hasta, hoy = L.hoyEscuela(), ahoraHHMM = P.horaEscuela() }) {
  const ids = personas.map(p => oid(p._id));
  const { grilla, calendario } = await contextoEscuela(school, desde, hasta);
  const [materias, suplencias, horarios, marcas, ingresos, licencias, asignaciones] = await Promise.all([
    Course.find({ $or: [{ owner: { $in: ids } }, { coTeachers: { $in: ids } }] }).select('owner coTeachers horarioClases').lean(),
    Suplencia.find({ suplente: { $in: ids }, terminadaEl: null, desde: { $lte: hasta }, hasta: { $gte: desde } }).lean(),
    HorarioLaboral.find({ persona: { $in: ids } }).lean(),
    PresenciaDia.find({ persona: { $in: ids }, fecha: { $gte: desde, $lte: hasta } }).lean(),
    IngresoDiario.find({ user: { $in: ids }, fecha: { $gte: desde, $lte: hasta } }).lean(),
    Licencia.find({ persona: { $in: ids }, anulada: false, desde: { $lte: hasta }, hasta: { $gte: desde } }).lean(),
    AsignacionVirtual.find({ persona: { $in: ids }, fecha: { $gte: desde, $lte: hasta } }).lean(),
  ]);
  // Las materias que cubre por suplencia (solo los días de la suplencia).
  const idsSup = [...new Set(suplencias.flatMap(s => s.materias.map(S)))];
  const matSup = idsSup.length ? await Course.find({ _id: { $in: idsSup.map(oid) } }).select('horarioClases').lean() : [];
  const porIdMat = new Map(matSup.map(m => [S(m._id), m]));

  const de = (lista, campo, id) => lista.filter(x => S(x[campo]) === id);
  const fechas = [];
  for (let f = desde; f <= hasta; f = L.sumarDias(f, 1)) fechas.push(f);

  const out = new Map();
  for (const p of personas) {
    const id = S(p._id);
    const propias = materias.filter(m => S(m.owner) === id || (m.coTeachers || []).some(t => S(t) === id));
    const hl = horarios.find(h => S(h.persona) === id) || null;
    const mar = new Map(de(marcas, 'persona', id).map(m => [m.fecha, m]));
    const ing = new Map(de(ingresos, 'user', id).map(m => [m.fecha, m]));
    const lic = de(licencias, 'persona', id);
    const asi = new Set(de(asignaciones, 'persona', id).map(a => a.fecha));
    const sups = de(suplencias, 'suplente', id);
    out.set(id, fechas.map(fecha => {
      const cal = calendario.get(fecha);
      const delSup = sups.filter(s => s.desde <= fecha && fecha <= s.hasta).flatMap(s => s.materias.map(m => porIdMat.get(S(m)))).filter(Boolean);
      const horario = P.horarioDelDia({ fecha, grilla, materias: [...propias, ...delSup], horarioLaboral: hl });
      const marca = mar.get(fecha) || null;
      return {
        ...P.estadoDelDia({
          fecha, hoy, ahoraHHMM, horario, marca, ingreso: ing.get(fecha) || null,
          licencia: P.licenciaDelDia(lic, fecha),
          diaVirtual: (cal && cal.tipo === 'virtual') || asi.has(fecha),
          sinClases: !!(cal && (cal.tipo === 'feriado' || cal.tipo === 'sinClase')),
        }),
        avisos: marca ? (marca.avisos || []) : [],
        asignadoVirtual: asi.has(fecha),
      };
    }));
  }
  return out;
}

// ── Suplencias vigentes de un usuario (para los permisos) ────────────────────────────────────
//
// Se consulta en cada pedido de alguien del personal, así que lleva un cache corto en memoria
// por worker. 60 s alcanzan: una suplencia que se asigna o se termina se nota al minuto, y la
// fecha "hasta" se respeta porque el cache guarda la lista ya filtrada por el día.
const cache = new Map();
const TTL = 60 * 1000;

async function materiasDeSuplencia(userId, hoy = L.hoyEscuela()) {
  const k = `${S(userId)}|${hoy}`;
  const c = cache.get(k);
  if (c && Date.now() - c.t < TTL) return c.v;
  const sups = await Suplencia.find({ suplente: userId, terminadaEl: null, desde: { $lte: hoy }, hasta: { $gte: hoy } })
    .select('materias').lean();
  const v = [...new Set(sups.flatMap(s => s.materias.map(S)))];
  cache.set(k, { t: Date.now(), v });
  if (cache.size > 5000) cache.clear();
  return v;
}
const olvidarSuplencias = (userId) => { for (const k of cache.keys()) if (k.startsWith(`${S(userId)}|`)) cache.delete(k); };

module.exports = { ROLES_PERSONAL, personalVisible, contextoEscuela, estados, materiasDeSuplencia, olvidarSuplencias };
