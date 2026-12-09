// Libros repetidos (Walter, 2026-12-09: «cuando sea el mismo libro, directamente sacalo»).
//
// Si un archivo es el mismo libro que otro (mismo contenido, o mismo título y casi las mismas páginas:
// services/armador/fuentes.parecido), se saca solo el que sobra en vez de dejar el aviso «parece el
// mismo libro». Se conserva el que ya se usó; si ninguno, el más viejo. Lo que el que se va tenía
// asignado (materias del plan) pasa al que queda. Si los dos ya se usaron (imágenes, ejercicios,
// cuadernillos), no se borra nada: perder ese trabajo sería peor que tener el aviso.
// El material que dieron los profes no entra acá: va atado a su materia y a su evaluación.
const fs = require('fs');
const path = require('path');
const RAIZ = path.join(__dirname, '../..');

const M = () => ({ Fuente: require('../../models/ArmadorFuente'), BancoImagen: require('../../models/BancoImagen'),
  BancoEjercicio: require('../../models/BancoEjercicio'), Trabajo: require('../../models/ArmadorTrabajo') });

// Cuánto trabajo cuelga de un archivo (0 = se puede sacar sin perder nada). Estar en la base de
// conocimiento de una escuela también cuenta (sacarlo la dejaría sin ese libro).
async function usoDe(f) {
  const id = f._id;
  const { BancoImagen, BancoEjercicio, Trabajo } = M();
  const [i, e, t] = await Promise.all([BancoImagen.countDocuments({ 'fuente.id': id }), BancoEjercicio.countDocuments({ 'fuente.id': id }),
    Trabajo.countDocuments({ 'fuentes.fuente': id, 'parametros.accion': { $ne: 'ficha' } })]);
  return i + e + t + (f.escuelas || []).length;
}

async function sacar(f) {
  const { Fuente } = M();
  if (f.url) fs.rm(path.join(RAIZ, f.url), () => {});
  await require('../base/indice').borrarOrigen('libro', f._id).catch(() => {});
  await Fuente.deleteOne({ _id: f._id });
}

// Decide entre dos archivos del mismo libro. Devuelve { sacado, queda } o null si no sacó ninguno.
async function resolver(idA, idB) {
  const { Fuente } = M();
  const [a, b] = await Promise.all([Fuente.findById(idA).lean(), Fuente.findById(idB).lean()]);
  if (!a || !b || String(a._id) === String(b._id)) return null;
  if ((a.origen && a.origen.url) || (b.origen && b.origen.url)) return null;
  const [ua, ub] = await Promise.all([usoDe(a), usoDe(b)]);
  if (ua && ub) return null;
  // Se va el que no se usó; si ninguno se usó, el más nuevo.
  const [va, queda] = ua ? [b, a] : ub ? [a, b] : (a.createdAt > b.createdAt ? [a, b] : [b, a]);
  await Fuente.updateOne({ _id: queda._id }, { $addToSet: { materias: { $each: va.materias || [] } } });
  await Fuente.updateMany({ parecidoA: va._id }, { $set: { parecidoA: null } });
  await sacar(va);
  return { sacado: (va.ficha && va.ficha.titulo) || va.nombre, sacadoId: String(va._id), queda: (queda.ficha && queda.ficha.titulo) || queda.nombre, quedaId: String(queda._id) };
}

module.exports = { usoDe, resolver };
