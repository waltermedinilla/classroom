// Una persona, varios roles — specs/roles-multiples.spec.md.
//
// ⭐ LA IDEA: `User.role` sigue siendo EL rol con el que la persona está trabajando ahora (el rol
// activo), y `User.roles` es la lista de roles que tiene en su escuela. Cambiar de rol es pasar
// `User.role` a otro de su lista. Así los ~180 lugares que preguntan `user.role` —incluidos los
// que lo leen directo de la base— siguen andando sin tocarse, y "entrar con el último rol
// usado" sale solo: es el que quedó guardado.
//
// Quien nunca tuvo más de un rol no tiene `roles` (o lo tiene con uno solo): para todo el
// sistema es exactamente igual que antes (RN-4). No hace falta migrar nada.

const ROLES_DEL_SISTEMA = ['superadmin', 'admin', 'directivo', 'jefetaller', 'teacher', 'preceptor', 'jefe', 'soe', 'secretaria', 'celador', 'student'];

// Qué ve cada rol, con su color y su ícono (D3). El orden es el de "más alcance primero": se
// usa para elegir con qué rol queda alguien al que le sacan el que tenía activo.
const CATALOGO = {
  admin:      { nombre: 'Administrador',    icono: 'admin_panel_settings', color: '#3c4043', ve: 'Usuarios, cursos y configuración de la escuela.' },
  directivo:  { nombre: 'Directivo',        icono: 'account_balance',      color: '#8430ce', ve: 'El panel de la escuela: cursos, alertas y seguimiento.' },
  jefetaller: { nombre: 'Jefe de Taller',   icono: 'construction',         color: '#795548', ve: 'Los talleres, sus docentes y la rotación de grupos.' },
  secretaria: { nombre: 'Secretaria',       icono: 'assignment_ind',       color: '#00897b', ve: 'Docentes del día y el horario oficial.' },
  soe:        { nombre: 'SOE',              icono: 'psychology',           color: '#d01884', ve: 'Los legajos y el seguimiento de los alumnos.' },
  jefe:       { nombre: 'Jefe de Sección',  icono: 'account_tree',         color: '#3f51b5', ve: 'Las actividades de tus secciones.' },
  preceptor:  { nombre: 'Preceptor',        icono: 'how_to_reg',           color: '#e8710a', ve: 'Asistencia y seguimiento de tus cursos a cargo.' },
  celador:    { nombre: 'Celador',          icono: 'badge',                color: '#6d4c41', ve: 'Tu horario y tu presencia del día.' },
  teacher:    { nombre: 'Docente',          icono: 'school',               color: '#1a73e8', ve: 'Tus materias, tus alumnos y la sala en vivo.' },
  student:    { nombre: 'Alumno',           icono: 'backpack',             color: '#188038', ve: 'Tus materias y tus tareas.' },
  superadmin: { nombre: 'Superadmin',       icono: 'shield_person',        color: '#6200ea', ve: 'Toda la plataforma.' },
};
const ORDEN = Object.keys(CATALOGO);

// RN-6: con ROLES_MULTIPLES=0 en el .env todo vuelve a ser como antes de esta feature: cada
// persona tiene solo su `role`, no hay menú ni cambio de rol. Sin deploy, sin tocar la base.
const activo = () => process.env.ROLES_MULTIPLES !== '0';

// Los roles de una persona. Sin `roles` (o vacío), el suyo de siempre. El activo siempre está.
function rolesDe(user) {
  if (!user) return [];
  if (!activo()) return user.role ? [user.role] : [];
  const lista = Array.isArray(user.roles) && user.roles.length ? user.roles.slice() : [];
  if (user.role && !lista.includes(user.role)) lista.push(user.role);
  return ORDEN.filter(r => lista.includes(r));
}

const tieneVariosRoles = (user) => rolesDe(user).length > 1;
const tieneRol = (user, rol) => rolesDe(user).includes(rol);

// Para las consultas "los docentes de la escuela": cuenta también a quien es docente pero ahora
// está parado en otro rol. Devuelve un filtro de Mongo para combinar con `$and` o con un spread
// (solo si el objeto de destino no tiene su propio `$or`).
const conRol = (rol) => (activo() ? { $or: [{ role: rol }, { roles: rol }] } : { role: rol });

// D6 / RN. Valida la lista que manda el admin o el superadmin. Devuelve { ok, roles } o
// { ok: false, error }. `quien` es el rol de quien asigna ('admin' | 'superadmin').
function validarRoles(lista, { quien = 'admin' } = {}) {
  const pedidos = [...new Set((Array.isArray(lista) ? lista : [lista]).map(String))];
  if (!pedidos.length) return { ok: false, error: 'Elegí al menos un rol.' };
  if (pedidos.some(r => !ROLES_DEL_SISTEMA.includes(r))) return { ok: false, error: 'Rol no válido.' };
  if (pedidos.includes('superadmin')) return { ok: false, error: 'No permitido.' };
  // El alumno no se combina: es menor, y su cuenta no puede abrir pantallas de personal.
  if (pedidos.includes('student') && pedidos.length > 1) {
    return { ok: false, error: 'El rol Alumno no se puede combinar con otros roles.' };
  }
  if (quien !== 'admin' && quien !== 'superadmin') return { ok: false, error: 'No permitido.' };
  return { ok: true, roles: ORDEN.filter(r => pedidos.includes(r)) };
}

// Con qué rol queda activa la persona después de cambiarle la lista: el que tenía, si lo sigue
// teniendo; si no, el de más alcance.
const rolActivoTras = (rolesNuevos, activoAntes) => (rolesNuevos.includes(activoAntes) ? activoAntes : rolesNuevos[0]);

// Lo que se guarda en el usuario al asignarle roles. Con uno solo, `roles` vuelve a quedar
// vacío: la persona es exactamente como antes de esta feature.
function cambiosAlAsignar(user, rolesNuevos) {
  const role = rolActivoTras(rolesNuevos, user.role);
  return { role, roles: rolesNuevos.length > 1 ? rolesNuevos : [] };
}

// Lo que necesita el encabezado para pintar el botón y el menú (D3, D4).
function paraEncabezado(user) {
  if (!user) return null;
  const activo = CATALOGO[user.role] || { nombre: user.role, icono: 'badge', color: '#5f6368', ve: '' };
  return {
    activo: { id: user.role, ...activo },
    roles: rolesDe(user).map(id => ({ id, ...(CATALOGO[id] || { nombre: id, icono: 'badge', color: '#5f6368', ve: '' }) })),
    varios: tieneVariosRoles(user),
  };
}

module.exports = {
  CATALOGO, ORDEN, rolesDe, tieneVariosRoles, tieneRol, conRol, validarRoles,
  rolActivoTras, cambiosAlAsignar, paraEncabezado,
};
