// Cuentas sin activar, para preceptoría (specs/encuesta-etapa4.spec.md, E4-B).
// Funciones puras: la ruta junta los datos y acá se decide el estado de cada cuenta.
//
// `lastSeen` existe recién desde el 30/06/2026 (Monitor). Un alumno que entró antes y nunca más
// tiene lastSeen null igual que el que nunca entró: por eso la ruta pasa `huellas` (entregó o
// abrió alguna actividad) y con huellas no se lo marca como «Nunca entró».

const DIAS_SIN_ENTRAR = 14;
const MS_DIA = 24 * 60 * 60 * 1000;

// Estado de una cuenta: 'deshabilitada' · 'nunca' · 'antes' · 'hace' · 'ok'.
function estadoCuenta({ active, lastSeen, huellas = false }, ahora = new Date(), dias = DIAS_SIN_ENTRAR) {
  if (active === false) return { estado: 'deshabilitada', texto: 'Cuenta deshabilitada' };
  if (!lastSeen) {
    return huellas
      ? { estado: 'antes', texto: 'No entra desde antes de julio' }
      : { estado: 'nunca', texto: 'Nunca entró' };
  }
  const dif = Math.floor((new Date(ahora) - new Date(lastSeen)) / MS_DIA);
  if (dif > dias) return { estado: 'hace', texto: `No entra hace ${dif} días`, dias: dif };
  return { estado: 'ok', texto: 'Entra', dias: dif };
}

const ORDEN = { nunca: 0, deshabilitada: 1, antes: 2, hace: 3, ok: 4 };

// alumnos: [{ _id, name, email, active, lastSeen, createdAt, cursos: ['3° 1°'] }]
// huellas: Set de ids con entregas o aperturas. Devuelve { filas, porCurso, totales }.
function resumenCuentas({ alumnos = [], huellas = new Set(), ahora = new Date(), dias = DIAS_SIN_ENTRAR }) {
  const filas = alumnos.map(a => ({
    id: String(a._id), nombre: a.name || '—', email: a.email || '', cursos: a.cursos || [],
    creada: a.createdAt || null, lastSeen: a.lastSeen || null,
    ...estadoCuenta({ active: a.active, lastSeen: a.lastSeen, huellas: huellas.has(String(a._id)) }, ahora, dias),
  }));
  const pendientes = filas.filter(f => f.estado !== 'ok')
    .sort((x, y) => (ORDEN[x.estado] - ORDEN[y.estado]) || x.nombre.localeCompare(y.nombre, 'es'));
  const mapa = new Map();
  for (const f of filas) {
    for (const c of (f.cursos.length ? f.cursos : ['—'])) {
      if (!mapa.has(c)) mapa.set(c, { curso: c, total: 0, nunca: 0, sinEntrar: 0 });
      const m = mapa.get(c);
      m.total++;
      if (f.estado === 'nunca' || f.estado === 'deshabilitada') m.nunca++;
      else if (f.estado !== 'ok') m.sinEntrar++;
    }
  }
  const porCurso = [...mapa.values()].sort((a, b) => a.curso.localeCompare(b.curso, 'es', { numeric: true }));
  const totales = {
    alumnos: filas.length,
    nunca: filas.filter(f => f.estado === 'nunca').length,
    deshabilitadas: filas.filter(f => f.estado === 'deshabilitada').length,
    sinEntrar: filas.filter(f => f.estado === 'antes' || f.estado === 'hace').length,
  };
  return { filas: pendientes, porCurso, totales };
}

// Texto para pegar en el grupo de las familias: sin datos de ningún alumno.
function mensajeFamilias({ escuela = 'la escuela', url }) {
  return `Hola, familias. Desde ${escuela} les pedimos que cada alumno entre a la plataforma escolar: ${url}\n`
    + 'El usuario es el correo que figura en la ficha del alumno. Si no recuerda la contraseña, puede tocar '
    + '«Olvidé mi contraseña» o pedirla en preceptoría. ¡Gracias!';
}

module.exports = { DIAS_SIN_ENTRAR, estadoCuenta, resumenCuentas, mensajeFamilias };
