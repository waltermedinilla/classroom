// Banco de imágenes (specs/armador-ia.spec.md): imágenes y capturas etiquetadas que dejan las tareas
// del Armador (o que sube el superadmin), para usar en los cuadernillos. Guardan de dónde salieron.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const bancoSchema = new Schema({
  url:    { type: String, required: true },                 // /archivos/banco/<uuid>.webp
  ancho:  { type: Number, default: 0 },
  alto:   { type: Number, default: 0 },
  tipo:   { type: String, enum: ['imagen', 'captura', 'subida'], default: 'imagen' },
  titulo: { type: String, default: '' },
  descripcion: { type: String, default: '' },
  tags:   { type: [String], default: [] },
  fuente: { id: { type: Schema.Types.ObjectId, ref: 'ArmadorFuente', default: null }, nombre: { type: String, default: '' }, pagina: { type: Number, default: 0 } },
  trabajo: { type: Schema.Types.ObjectId, ref: 'ArmadorTrabajo', default: null },
  hash:   { type: String, default: '' },
  creadoPor: { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

bancoSchema.index({ tags: 1 });
bancoSchema.index({ hash: 1 });
bancoSchema.index({ titulo: 'text', descripcion: 'text', tags: 'text' }, { default_language: 'spanish' });
module.exports = mongoose.model('BancoImagen', bancoSchema);
