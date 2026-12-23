// specs/encuesta-etapa1.spec.md — E1-A («La abrió», ficha del alumno en preceptoría) y E1-C
// (plantillas interactivas para docentes, prendidas por escuela). Funciones puras.
const { moduloActivo } = require('../config/modulos');

// ActivityView[] → Map activityId → { primera, veces }
function mapaDeAperturas(vistas = []) {
  const m = new Map();
  for (const v of vistas) {
    if (!v || !v.activity) continue;
    m.set(String(v.activity), { primera: v.firstViewedAt || null, veces: Number(v.viewCount) || 0 });
  }
  return m;
}

// { abrio, primera, veces }. Un registro sin fecha ni visitas no cuenta como abierta.
function aperturaDe(mapa, activityId) {
  const v = mapa.get(String(activityId));
  if (!v || (!v.primera && !v.veces)) return { abrio: false, primera: null, veces: 0 };
  return { abrio: true, primera: v.primera, veces: Math.max(1, v.veces) };
}

// ¿Los docentes de esta escuela pueden usar las plantillas interactivas? La variable de entorno
// TASK_TEMPLATES_TEACHER_ENABLED sigue valiendo como «prendido para todas las escuelas».
function plantillasParaDocentes(school, env = process.env) {
  if (env && env.TASK_TEMPLATES_TEACHER_ENABLED === 'true') return true;
  return !!school && moduloActivo(school, 'plantillas_docente');
}

module.exports = { mapaDeAperturas, aperturaDe, plantillasParaDocentes };
