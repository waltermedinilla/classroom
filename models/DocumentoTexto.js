// Motor de documentos (specs/motor-documentos.spec.md): el texto de un archivo, leído UNA vez.
// Markdown limpio, secciones y (con IA) la ficha. La huella (hash) evita repetir el trabajo: si
// el mismo archivo aparece de nuevo, se copia lo ya hecho.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const documentoTextoSchema = new Schema({
  school:   { type: Schema.Types.ObjectId, ref: 'School', required: true },
  // Base de conocimiento (specs/base-conocimiento.spec.md): 'docente' = archivo propio de un docente
  // (lo ve solo él, B4). Los demás orígenes son 'escuela'; los DCP se indexan en la base de provincia.
  ambito:   { type: String, enum: ['escuela', 'docente'], default: 'escuela' },
  owner:    { type: Schema.Types.ObjectId, ref: 'User', default: null },
  bytes:    { type: Number, default: 0 },
  indice:   { type: String, enum: ['', 'pendiente', 'listo', 'error'], default: '' },   // fragmentos de la base
  course:   { type: Schema.Types.ObjectId, ref: 'Course', default: null },
  activity: { type: Schema.Types.ObjectId, ref: 'Activity', default: null },
  origen:   { type: String, enum: ['programa', 'actividad', 'unidad', 'curricular', 'base'], required: true },   // base: subido por el docente a su base
  orientacion: { type: String, default: '' },          // solo 'curricular'
  nombre:   { type: String, default: '' },
  url:      { type: String, required: true },          // /archivos/... (ruta pública del adjunto)
  mime:     { type: String, default: '' },
  hash:     { type: String, default: '' },
  estado:   { type: String, enum: ['pendiente', 'procesando', 'listo', 'sinTexto', 'sinHerramienta', 'noSoportado', 'error'], default: 'pendiente' },
  metodo:   { type: String, default: '' },              // pdftotext | tesseract | libreoffice+… | proveedor
  detalle:  { type: String, default: '' },
  paginas:  { type: Number, default: 0 },
  markdown: { type: String, default: '' },
  secciones: [{ titulo: String, texto: String, tokens: Number, _id: false }],
  tokens:   { type: Number, default: 0 },               // del Markdown
  ficha:    { type: Schema.Types.Mixed, default: null },
  fichaTokens: { type: Number, default: 0 },
  fichaCosto:  { type: Number, default: 0 },            // US$
  ocrCosto:    { type: Number, default: 0 },            // US$ (OCR del proveedor)
  procesadoEl: { type: Date, default: null },
  pedidoPor:   { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

documentoTextoSchema.index({ school: 1, url: 1 }, { unique: true });
documentoTextoSchema.index({ course: 1, origen: 1 });
documentoTextoSchema.index({ hash: 1 });
documentoTextoSchema.index({ owner: 1, ambito: 1 });
documentoTextoSchema.index({ estado: 1, createdAt: 1 });

module.exports = mongoose.model('DocumentoTexto', documentoTextoSchema);
