// Inglés con IA (specs/ingles-ia-voz.spec.md): quién ve la solapa y en qué papel.
const { moduloActivo, moduloActivoPara } = require('../../config/modulos');
const permisos = require('../cursoPermisos');

const RE_INGLES = /ingl[eé]s|english/i;

// W3: por el nombre, salvo que un administrador lo haya corregido (Course.ingles true / false).
function esIngles(course) {
  if (!course) return false;
  if (course.ingles === true) return true;
  if (course.ingles === false) return false;
  return RE_INGLES.test(String(course.name || ''));
}

const ids = (xs) => (xs || []).map(x => String((x && x._id) || x));

// ¿Algún docente de la materia está habilitado? (los alumnos lo ven si su docente lo usa)
function docenteHabilitado(school, course) {
  if (!moduloActivo(school, 'ingles')) return false;
  const cfg = school.modules.ingles;
  if (cfg.alcance === 'todos') return true;
  const habil = new Set(ids(cfg.personas));
  return [course.owner, ...(course.coTeachers || [])].some(t => habil.has(String((t && t._id) || t)));
}

// 'docente' | 'alumno' | null. FAIL-CLOSED: cualquier duda es null (no hay solapa ni rutas).
function vista(school, course, user) {
  if (!user || !course || !school) return null;
  if (!moduloActivo(school, 'ingles') || !esIngles(course)) return null;
  if (permisos.esDocente(course, user._id) || permisos.esSuplente(course, user)) {
    return moduloActivoPara(school, user, 'ingles') ? 'docente' : null;
  }
  if (ids(course.students).includes(String(user._id))) return docenteHabilitado(school, course) ? 'alumno' : null;
  return null;
}

module.exports = { RE_INGLES, esIngles, docenteHabilitado, vista };
