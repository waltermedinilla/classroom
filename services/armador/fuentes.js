// Archivos de trabajo del Armador (Libros y archivos): nombre limpio, repetidos, ficha de la IA y lo que
// ya se hizo con cada uno (specs/armador-ia.spec.md, «Libros: ficha, repetidos y lo que se hizo»).
const fs = require('fs');
const crypto = require('crypto');
const PLAN = require('../../config/dcpMaterias');

const sin = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// «Elementos de Máquinas (Sarkis Melconian) (z-library.sk, 1lib.sk, z-lib.sk).pdf» → «Elementos de Máquinas (Sarkis Melconian)».
function limpiarNombre(nombre) {
  return String(nombre || '')
    .replace(/\.(pdf|docx?|odt|txt|md|png|jpe?g|webp|xlsx|pptx)$/i, '')
    .replace(/\s*\((?:[^()]*\b(?:z-?lib(?:rary)?|1lib|libgen|annas?-archive|b-ok|pdfdrive)\b[^()]*)\)/gi, '')
    .replace(/[_]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 160) || String(nombre || '').slice(0, 160);
}

const hashArchivo = (ruta) => new Promise((ok, mal) => {
  const h = crypto.createHash('sha1');
  fs.createReadStream(ruta).on('data', d => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', mal);
});

// Palabras con sentido de un título (sin autores entre paréntesis ni palabras cortas).
const palabras = (t) => new Set(sin(String(t || '').replace(/\([^)]*\)/g, ' ')).split(/[^a-z0-9ñ]+/).filter(w => w.length > 3 && !['edicion', 'tomo', 'volumen'].includes(w)));
// ¿Es el mismo libro en otro archivo? Mismo título (casi todas las palabras en común) y páginas parecidas.
function parecido(a, b) {
  const A = palabras((a.ficha && a.ficha.titulo) || a.nombre), B = palabras((b.ficha && b.ficha.titulo) || b.nombre);
  if (A.size < 2 || B.size < 2) return false;
  const comun = [...A].filter(w => B.has(w)).length;
  const jac = comun / (A.size + B.size - comun);
  const pags = !a.paginas || !b.paginas || Math.abs(a.paginas - b.paginas) / Math.max(a.paginas, b.paginas) <= 0.25;
  return jac >= 0.75 && pags;
}

// Rango de páginas → texto («1–120, 200–240»), juntando los que se pisan o tocan.
function unirRangos(rs) {
  const o = rs.filter(r => r && r[0] && r[1]).map(r => [Math.min(r[0], r[1]), Math.max(r[0], r[1])]).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const r of o) { const u = out[out.length - 1]; if (u && r[0] <= u[1] + 1) u[1] = Math.max(u[1], r[1]); else out.push([...r]); }
  return out;
}
const rangosTexto = (rs) => rs.map(([a, b]) => (a === b ? String(a) : `${a}–${b}`)).join(', ');

// Lo que ya se hizo con cada archivo: imágenes y capturas (cuántas y de qué páginas se procesaron),
// en cuántos cuadernillos se usó como apoyo y en la base de cuántas escuelas está.
async function usoDe(fuentes, { Trabajo, BancoImagen }) {
  const BancoEjercicio = require('../../models/BancoEjercicio');
  const ids = fuentes.map(f => f._id);
  const [trabajos, banco, ejs] = await Promise.all([
    Trabajo.find({ estado: 'listo', 'fuentes.fuente': { $in: ids } }).select('tareaFoto.tipo parametros.accion fuentes destino.cuadernillo').lean(),
    BancoImagen.aggregate([{ $match: { 'fuente.id': { $in: ids } } }, { $group: { _id: { f: '$fuente.id', t: '$tipo' }, n: { $sum: 1 } } }]),
    BancoEjercicio.aggregate([{ $match: { 'fuente.id': { $in: ids } } }, { $group: { _id: '$fuente.id', n: { $sum: 1 } } }]),
  ]);
  const uso = new Map(fuentes.map(f => [String(f._id), { imagenes: 0, capturas: 0, ejercicios: 0, rangosImagenes: [], rangosCapturas: [], rangosEjercicios: [], cuadernillos: 0 }]));
  for (const e of ejs) { const u = uso.get(String(e._id)); if (u) u.ejercicios = e.n; }
  for (const b of banco) { const u = uso.get(String(b._id.f)); if (u) { if (b._id.t === 'captura') u.capturas += b.n; else u.imagenes += b.n; } }
  for (const t of trabajos) {
    const tipo = (t.parametros && t.parametros.accion) || (t.tareaFoto || {}).tipo;
    for (const x of t.fuentes || []) {
      const u = uso.get(String(x.fuente)); if (!u) continue;
      if (tipo === 'imagenes') u.rangosImagenes.push([x.desde, x.hasta]);
      else if (tipo === 'capturas') u.rangosCapturas.push([x.desde, x.hasta]);
      else if (tipo === 'ejercicios' && !(t.destino && t.destino.cuadernillo)) u.rangosEjercicios.push([x.desde, x.hasta]);
      else if (tipo === 'cuadernillo') u.cuadernillos++;
    }
  }
  for (const u of uso.values()) { u.rangosImagenes = unirRangos(u.rangosImagenes); u.rangosCapturas = unirRangos(u.rangosCapturas); u.rangosEjercicios = unirRangos(u.rangosEjercicios); }
  return uso;
}

const SISTEMA = `Sos bibliotecario de escuelas técnicas secundarias de Mendoza (Argentina). Te paso el comienzo de un libro o apunte
(tapa, índice, prólogo). Armá su ficha: título real (sin datos del sitio de descarga), autor o autores, de qué trata en una
oración concreta (hasta 30 palabras), 3 a 8 etiquetas temáticas cortas en minúscula y en castellano, y en qué especialidades
del plan sirve, eligiendo SOLO entre estas claves: ${Object.entries(PLAN.SECTORES).map(([k, v]) => `${k} (${v.nombre})`).join(', ')}.
Además, en qué materias del plan serviría, eligiendo SOLO entre estas claves (como mucho 6, las que más correspondan):
${Object.values(PLAN.MATERIAS).map(m => `${m.id} (${m.nombre}, ${m.anio}.°)`).join('; ')}.
Respondé SOLO JSON: {"titulo":"...","autor":"...","resumen":"...","etiquetas":["..."],"sectores":["..."],"materias":["..."]}`;

module.exports = { limpiarNombre, hashArchivo, parecido, unirRangos, rangosTexto, usoDe, SISTEMA };
