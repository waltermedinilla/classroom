// La asistencia de cada clase en vivo, para preceptoría (specs/encuesta-etapa2.spec.md).
//
// Funciones puras sobre RoomSession / RoomPresence. Es una AYUDA para el preceptor: nunca marca una
// falta sola. La asistencia oficial sigue siendo la toma del día (services/attendance.js).
const live = require('./liveRoom');

const TOLERANCIA_MIN = 10;
const MIN = 60000;

// Estado de un alumno en una clase:
//   'no' No entró · 'tarde' Entró hh:mm · 'actividad' Salió a hacer la actividad · 'se_fue' Se fue hh:mm
//   · 'toda' Toda la clase. En una clase abierta (cierre null) el final es `ahora`.
function estadoEnClase({ presencia, apertura, cierre = null, ahora = new Date(), toleranciaMin = TOLERANCIA_MIN }) {
  if (!presencia || !presencia.firstSeenAt) return { estado: 'no', texto: 'No entró', minutos: 0 };
  const minutos = Math.round((Number(presencia.msPresente) || 0) / MIN);
  const tol = toleranciaMin * MIN;
  const entro = new Date(presencia.firstSeenAt);
  if (apertura && entro - new Date(apertura) > tol) {
    return { estado: 'tarde', texto: `Entró ${live.hora(entro)}`, minutos };
  }
  if (presencia.enMateriaAt) return { estado: 'actividad', texto: 'Salió a hacer la actividad', minutos };
  const fin = new Date(cierre || ahora);
  const ultimo = new Date(presencia.lastPingAt || presencia.firstSeenAt);
  if (fin - ultimo > tol) return { estado: 'se_fue', texto: `Se fue ${live.hora(ultimo)}`, minutos };
  return { estado: 'toda', texto: 'Toda la clase', minutos };
}

// Una clase: cada alumno de la materia con su estado, por apellido. El personal no cuenta.
// alumnos: [{ _id, name }] · presencias: RoomPresence[] de esa sesión
function resumenClase({ sesion, presencias = [], alumnos = [], ahora = new Date() }) {
  const porAlumno = new Map();
  for (const p of presencias) {
    if (live.STAFF_ROLES.includes(p.userRole)) continue;
    porAlumno.set(String(p.user), p);
  }
  const filas = alumnos.map(a => {
    const e = estadoEnClase({ presencia: porAlumno.get(String(a._id)) || null,
      apertura: sesion.openedAt, cierre: sesion.closedAt || null, ahora });
    return { id: String(a._id), nombre: a.name || '—', ...e };
  }).sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
  return { filas, estuvieron: filas.filter(f => f.estado !== 'no').length, total: filas.length };
}

// Color del «Estuvieron N de M»: 'ok' 80 % o más, 'am' menos, 'gr' sin alumnos.
function colorDeAsistencia(n, total) {
  if (!total) return 'gr';
  return n / total >= 0.8 ? 'ok' : 'am';
}

module.exports = { TOLERANCIA_MIN, estadoEnClase, resumenClase, colorDeAsistencia };
