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
  // De dónde salió (specs/cuadernillo-fuentes.spec.md): de un libro, del material que dio un docente en sus
  // actividades o (fase 2) de una nota web. Con el material del profe: su materia del plan y su nombre, para citar.
  origen: { type: String, enum: ['libro', 'docente', 'web'], default: 'libro' },
  planMateria: { type: String, default: '' },
  autor: { type: String, default: '' },
  hash:   { type: String, default: '' },
  creadoPor: { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

bancoSchema.index({ tags: 1 });
bancoSchema.index({ hash: 1 });
bancoSchema.index({ titulo: 'text', descripcion: 'text', tags: 'text' }, { default_language: 'spanish' });
bancoSchema.index({ origen: 1, planMateria: 1 });
module.exports = mongoose.model('BancoImagen', bancoSchema);
