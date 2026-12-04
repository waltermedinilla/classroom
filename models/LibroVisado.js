// Visado del libro de temas de una materia hasta una fecha (specs/libro-de-temas.spec.md, D2).
// Se guarda cada visado (historial); vale el último ACTIVO. Reabrir lo desactiva.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const libroVisadoSchema = new Schema({
  school: { type: Schema.Types.ObjectId, ref: 'School', required: true },
  course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
  hasta:  { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  por:       { type: Schema.Types.ObjectId, ref: 'User', required: true },
  porNombre: { type: String, default: '' },
  activo:    { type: Boolean, default: true },
  reabiertoPor: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  reabiertoEl:  { type: Date, default: null },
}, { timestamps: true });

libroVisadoSchema.index({ course: 1, activo: 1, createdAt: -1 });

module.exports = mongoose.model('LibroVisado', libroVisadoSchema);
