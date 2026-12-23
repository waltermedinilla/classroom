// Material de la materia (specs/encuesta-etapa4.spec.md, E4-A): apuntes y archivos de consulta
// sin crear una actividad. Funciones puras; las rutas viven en routes/material.js.
const { esUrlDeAdjunto } = require('../public/js/adjuntosActividad');

const MAX_UNIDAD = 80;
const MAX_NOMBRE = 200;
const SIN_UNIDAD = 'Sin unidad';
const esVinculo = (u) => /^https?:\/\/[^\s]+$/i.test(String(u || ''));

const limpiarUnidad = (u) => String(u == null ? '' : u).replace(/\s+/g, ' ').trim().slice(0, MAX_UNIDAD);

// El archivo se presube por las rutas de siempre (/activities/upload-attachment o upload-image),
// que lo guardan en la carpeta de la materia. Acá se valida lo que manda el navegador.
// Devuelve { ok, error, item }.
function validarMaterial(entrada, { schoolId, courseId }) {
  if (!entrada || typeof entrada !== 'object') return { ok: false, error: 'Datos inválidos' };
  const type = entrada.type === 'link' ? 'link' : entrada.type === 'file' ? 'file' : null;
  if (!type) return { ok: false, error: 'Tipo de material inválido' };
  const url = String(entrada.url || '').trim();
  const unidad = limpiarUnidad(entrada.unidad);
  let name = String(entrada.name || '').trim().slice(0, MAX_NOMBRE);
  if (type === 'link') {
    if (!esVinculo(url)) return { ok: false, error: 'El vínculo tiene que empezar con http:// o https://' };
    if (!name) name = url;
  } else {
    const carpeta = `/archivos/${schoolId}/actividades/${courseId}/`;
    if (!esUrlDeAdjunto(url) || !url.startsWith(carpeta)) return { ok: false, error: 'El archivo no es válido' };
    if (!name) name = 'archivo';
  }
  return { ok: true, item: { type, url, name, unidad, mime: type === 'file' ? String(entrada.mime || '').slice(0, 100) : '' } };
}

// Agrupa por unidad, en el orden en que aparece cada unidad por primera vez subida (la más vieja
// arriba), y «Sin unidad» al final. Dentro de cada unidad, por fecha de subida.
// vistas: Map materialId → cantidad de alumnos que lo abrieron (solo para quien gestiona).
function agruparPorUnidad(items = [], { vistas = null, totalAlumnos = 0 } = {}) {
  const orden = [...items].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  const grupos = new Map();
  for (const it of orden) {
    const u = limpiarUnidad(it.unidad) || SIN_UNIDAD;
    if (!grupos.has(u)) grupos.set(u, []);
    grupos.get(u).push({
      id: String(it._id), type: it.type, name: it.name, mime: it.mime || '', unidad: limpiarUnidad(it.unidad),
      createdAt: it.createdAt,
      ...(vistas ? { vieron: vistas.get(String(it._id)) || 0, de: totalAlumnos } : {}),
    });
  }
  const lista = [...grupos.entries()].map(([unidad, archivos]) => ({ unidad, archivos }));
  const sin = lista.findIndex(g => g.unidad === SIN_UNIDAD);
  if (sin >= 0) lista.push(lista.splice(sin, 1)[0]);
  return lista;
}

const unidadesDe = (items = []) => [...new Set(items.map(i => limpiarUnidad(i.unidad)).filter(Boolean))];

module.exports = { SIN_UNIDAD, limpiarUnidad, validarMaterial, agruparPorUnidad, unidadesDe, esVinculo };
