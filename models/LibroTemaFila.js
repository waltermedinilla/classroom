// Una fila COMPLETADA del libro de temas (specs/libro-de-temas.spec.md). Las pendientes no se
// guardan: se calculan del horario y el calendario (services/libroTemas.js). Una fila por
// materia + fecha + módulo de la grilla.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const observacionSchema = new Schema({
  texto:       { type: String, required: true, trim: true, maxlength: 300 },
  autor:       { type: Schema.Types.ObjectId, ref: 'User', required: true },
  autorNombre: { type: String, default: '' },
  rol:         { type: String, default: '' },
  fecha:       { type: Date, default: Date.now },
  resuelta:    { type: Boolean, default: false },
}, { _id: true });

const libroTemaFilaSchema = new Schema({
  school: { type: Schema.Types.ObjectId, ref: 'School', required: true },
  course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
  fecha:  { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  turno:  { type: String, required: true },
  orden:  { type: Number, required: true },
  label:  { type: String, default: '' },
  tipo:   { type: String, enum: ['clase', 'virtual', 'evaluacion', 'ausente', 'sinActividad'], default: 'clase' },
  objetivo:    { type: String, default: '', maxlength: 30 },
  contenido:   { type: String, default: '', maxlength: 90 },
  actividades: { type: String, default: '', maxlength: 120 },
  // De dónde salió el texto, si se aceptó una sugerencia o la IA: 'actividad' | 'sala' |
  // 'asistencia' | 'ia' | null. Solo informativo (para la revisión).
  origen: { type: String, default: null },
  autor:  { type: Schema.Types.ObjectId, ref: 'User', default: null },
  observaciones: { type: [observacionSchema], default: [] },
}, { timestamps: true });

libroTemaFilaSchema.index({ course: 1, fecha: 1, turno: 1, orden: 1 }, { unique: true });
libroTemaFilaSchema.index({ school: 1, fecha: 1 });

module.exports = mongoose.model('LibroTemaFila', libroTemaFilaSchema);
