// Encuesta al terminar la transmisión — specs/transmision-encuesta.spec.md. Puro.

const FALLAS = {
  cortes:    'Se cortaba',
  audio:     'Se escuchaba mal',
  video:     'Se veía mal',
  arranque:  'Tardó en arrancar',
  entrar:    'Alumnos no podían entrar',
  pantalla:  'Compartir pantalla',
};
const PALABRA = ['', 'Muy mala', 'Mala', 'Regular', 'Buena', 'Excelente'];
const MIN_SEG = 120;
const AR = 3 * 60 * 60 * 1000;
const diaAR = (d) => Math.floor((new Date(d).getTime() - AR) / 86400000);

// D2. ¿Se le pregunta? Duró 2 min o más y no se le preguntó hoy (día de Argentina).
function hayQuePreguntar({ segundos, ultimaVez, ahora = new Date() }) {
  if (!(segundos >= MIN_SEG)) return false;
  if (ultimaVez && diaAR(ultimaVez) === diaAR(ahora)) return false;
  return true;
}

// RN-2. Devuelve { ok, valoracion } o { ok: false, error }.
function validar(cuerpo) {
  const b = cuerpo || {};
  const e = Number(b.estrellas);
  if (!Number.isInteger(e) || e < 1 || e > 5) return { ok: false, error: 'Elegí de 1 a 5 estrellas.' };
  const fallas = [...new Set((Array.isArray(b.fallas) ? b.fallas : []).filter(f => f in FALLAS))];
  return { ok: true, valoracion: { estrellas: e, fallas, comentario: String(b.comentario || '').trim().slice(0, 300), at: new Date() } };
}

// D4. El cuadro de Videollamadas, sobre las transmisiones del período.
function resumenValoraciones(lista = [], { minSeg = MIN_SEG } = {}) {
  const preguntables = lista.filter(t => t.terminadaAt && (new Date(t.terminadaAt) - new Date(t.iniciadaAt)) / 1000 >= minSeg);
  const conValor = lista.filter(t => t.valoracion && t.valoracion.estrellas);
  const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const fallas = {};
  let suma = 0;
  for (const t of conValor) {
    dist[t.valoracion.estrellas]++; suma += t.valoracion.estrellas;
    for (const f of t.valoracion.fallas || []) fallas[f] = (fallas[f] || 0) + 1;
  }
  const comentarios = conValor.filter(t => t.valoracion.comentario)
    .sort((a, b) => a.valoracion.estrellas - b.valoracion.estrellas || new Date(b.valoracion.at) - new Date(a.valoracion.at))
    .slice(0, 30)
    .map(t => ({ estrellas: t.valoracion.estrellas, comentario: t.valoracion.comentario, docente: t.docenteNombre || '',
      materia: [t.course && t.course.name, t.course && t.course.division && t.course.division.name].filter(Boolean).join(' · '),
      equipo: t.equipo && t.equipo.tipo ? t.equipo.tipo : '', at: t.valoracion.at }));
  return {
    respuestas: conValor.length, preguntables: preguntables.length,
    promedio: conValor.length ? Math.round(suma / conValor.length * 10) / 10 : null,
    distribucion: dist,
    fallas: Object.entries(fallas).sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ id, texto: FALLAS[id], n })),
    comentarios,
  };
}

module.exports = { FALLAS, PALABRA, MIN_SEG, hayQuePreguntar, validar, resumenValoraciones };
