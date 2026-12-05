// Armador IA: un archivo de trabajo (libro, apunte, examen) sobre el que corren las tareas.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const fuenteSchema = new Schema({
  nombre:  { type: String, required: true },
  url:     { type: String, required: true },               // archivos/armador/fuentes/<archivo> (fuera de public/)
  mime:    { type: String, default: '' },
  tipo:    { type: String, enum: ['pdf', 'office', 'imagen', 'texto', 'planilla'], required: true },
  paginas: { type: Number, default: 0 },
  bytes:   { type: Number, default: 0 },
  notas:   { type: String, default: '' },
  subidoPor: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  // Base de conocimiento (specs/base-conocimiento.spec.md): escuelas a cuya base se suma este libro.
  escuelas: [{ type: Schema.Types.ObjectId, ref: 'School' }],
}, { timestamps: true });

module.exports = mongoose.model('ArmadorFuente', fuenteSchema);
