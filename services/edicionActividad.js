// Editar los adjuntos de una actividad y duplicarla (specs/encuesta-etapa3.spec.md, E3-B).
// Funciones puras: las rutas de routes/activities.js hacen el disco y la base.
const { esUrlDeAdjunto } = require('../public/js/adjuntosActividad');

const MAX_ADJUNTOS = 20;
const esVinculo = (u) => /^https?:\/\/[^\s]+$/i.test(String(u || ''));
const carpetaDe = (schoolId, courseId) => `/archivos/${schoolId}/actividades/${courseId}/`;

// pedidos: lo que manda el navegador (los que quedan + los nuevos). Devuelve
// { ok, error, adjuntos, quitados } — quitados son los archivos que estaban y ya no.
function adjuntosEditados({ actuales = [], pedidos, schoolId, courseId }) {
  if (!Array.isArray(pedidos)) return { ok: false, error: 'Los adjuntos no son válidos' };
  if (pedidos.length > MAX_ADJUNTOS) return { ok: false, error: `Hasta ${MAX_ADJUNTOS} adjuntos por actividad` };
  const previos = new Map(actuales.map(a => [a.url, a]));
  const carpeta = carpetaDe(schoolId, courseId);
  const adjuntos = [];
  const vistos = new Set();
  for (const p of pedidos) {
    if (!p || typeof p !== 'object') return { ok: false, error: 'Uno de los adjuntos no es válido' };
    const url = String(p.url || '').trim();
    if (vistos.has(url)) continue;
    vistos.add(url);
    const nombre = String(p.name || '').trim().slice(0, 200);
    if (p.type === 'link') {
      if (!esVinculo(url)) return { ok: false, error: 'Uno de los vínculos no es una dirección web' };
      adjuntos.push({ type: 'link', name: nombre || url, url, mime: '' });
      continue;
    }
    if (p.type !== 'file') return { ok: false, error: 'Uno de los adjuntos no es válido' };
    const previo = previos.get(url);
    if (previo && previo.type === 'file') { adjuntos.push({ type: 'file', name: previo.name, url, mime: previo.mime || '' }); continue; }
    if (!esUrlDeAdjunto(url) || !url.startsWith(carpeta)) return { ok: false, error: 'Uno de los archivos adjuntos no es válido' };
    adjuntos.push({ type: 'file', name: nombre || 'archivo', url, mime: String(p.mime || '').slice(0, 100) });
  }
  const quedan = new Set(adjuntos.map(a => a.url));
  const quitados = actuales.filter(a => a.type === 'file' && !quedan.has(a.url));
  return { ok: true, adjuntos, quitados };
}

// ¿Cambió lo que el alumno lee? La descripción o el conjunto de adjuntos.
function consignaCambio(antes, despues) {
  if (String(antes.description || '').trim() !== String(despues.description || '').trim()) return true;
  const firma = (arr) => (arr || []).map(a => a.url).sort().join('\n');
  return firma(antes.attachments) !== firma(despues.attachments);
}

// ¿Este alumno entregó antes de que cambiara la consigna?
function entregoAntesDelCambio(consignaEditadaAt, entregadaEl) {
  if (!consignaEditadaAt || !entregadaEl) return false;
  return new Date(entregadaEl) < new Date(consignaEditadaAt);
}

// La copia para otro curso. `nuevaUrl(url)` devuelve la URL del archivo ya copiado a la carpeta
// destino. Nunca lleva entregas, notas, fechas ni vistas; nace oculta.
function copiaParaDuplicar(act, { courseId, autorId, nuevaUrl, ahora = new Date() }) {
  const copia = {
    course: courseId,
    author: autorId,
    title: act.title,
    description: act.description || '',
    type: act.type || 'tarea',
    points: act.points ?? null,
    allowResubmission: act.allowResubmission !== false,
    dueDate: null,
    availableFrom: ahora,
    visibleOverride: false,
    attachments: (act.attachments || []).map(a => a.type === 'file'
      ? { type: 'file', name: a.name, url: nuevaUrl(a.url), mime: a.mime || '' }
      : { type: a.type, name: a.name, url: a.url, mime: a.mime || '' }),
  };
  if (act.templateSnapshot && Array.isArray(act.templateSnapshot.questions)) {
    copia.templateSnapshot = {
      ...(act.templateSnapshot.templateId ? { templateId: act.templateSnapshot.templateId } : {}),
      ...(act.templateSnapshot.templateUpdatedAt ? { templateUpdatedAt: act.templateSnapshot.templateUpdatedAt } : {}),
      questions: JSON.parse(JSON.stringify(act.templateSnapshot.questions)),
    };
  }
  return copia;
}

module.exports = { MAX_ADJUNTOS, carpetaDe, adjuntosEditados, consignaCambio, entregoAntesDelCambio, copiaParaDuplicar };
