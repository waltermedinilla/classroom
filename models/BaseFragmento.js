// Base de conocimiento (specs/base-conocimiento.spec.md): un pedazo de ~600 tokens de un archivo,
// con su página y su sección, para buscar y para que la IA cite de dónde sale.
//
// Quién lo ve (BC-R1):
//   provincia → todas las escuelas (los DCP; uno solo por huella aunque lo suban varias escuelas)
//   escuela   → las escuelas de `escuelas` (libros que asigna el superadmin, cuadernillos de la biblioteca)
//   docente   → solo `owner` (archivos propios, B4)
const mongoose = require('mongoose');
const { Schema } = mongoose;

const baseFragmentoSchema = new Schema({
  ambito:   { type: String, enum: ['provincia', 'escuela', 'docente'], required: true },
  escuelas: [{ type: Schema.Types.ObjectId, ref: 'School' }],
  owner:    { type: Schema.Types.ObjectId, ref: 'User', default: null },
  // De dónde sale: un DocumentoTexto, un archivo del Armador o un cuadernillo.
  origen:   { tipo: { type: String, enum: ['documento', 'libro', 'cuadernillo'], required: true }, id: { type: Schema.Types.ObjectId, required: true } },
  hash:     { type: String, default: '' },          // huella del archivo (DCP: evita duplicar)
  nombre:   { type: String, default: '' },          // del archivo o del cuadernillo
  orden:    { type: Number, default: 0 },
  pagina:   { type: Number, default: 0 },           // 0 = sin página (cuadernillo: capítulo en `seccion`)
  seccion:  { type: String, default: '' },
  texto:    { type: String, required: true },
  tokens:   { type: Number, default: 0 },
  fhash:    { type: String, default: '' },          // huella del texto: si ya tiene vector en otro lado, se copia
  vec:      { type: Buffer, default: null },        // Int8, normalizado (K2)
  modeloVec:{ type: String, default: '' },
}, { timestamps: true });

baseFragmentoSchema.index({ texto: 'text', seccion: 'text', nombre: 'text' }, { weights: { seccion: 3, nombre: 2, texto: 1 }, default_language: 'spanish', name: 'busqueda' });
baseFragmentoSchema.index({ 'origen.tipo': 1, 'origen.id': 1, orden: 1 });
baseFragmentoSchema.index({ ambito: 1, escuelas: 1 });
baseFragmentoSchema.index({ owner: 1 });
baseFragmentoSchema.index({ hash: 1 });
baseFragmentoSchema.index({ fhash: 1 });
baseFragmentoSchema.index({ modeloVec: 1, updatedAt: 1 });

module.exports = mongoose.model('BaseFragmento', baseFragmentoSchema);
