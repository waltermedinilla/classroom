const mongoose = require('mongoose');

// Material de la materia (specs/encuesta-etapa4.spec.md, E4-A): apuntes, imágenes y vínculos de
// consulta, sin crear una actividad. Un documento por archivo o vínculo.
const materialSchema = new mongoose.Schema({
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', default: null },
  author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // Texto libre que agrupa: «Unidad 1 · Variables». Vacío = «Sin unidad».
  unidad: { type: String, default: '', trim: true, maxlength: 80 },
  type:   { type: String, enum: ['file', 'link'], required: true },
  name:   { type: String, required: true, trim: true, maxlength: 200 },
  url:    { type: String, required: true },
  mime:   { type: String, default: '' },
}, { timestamps: true });

materialSchema.index({ course: 1, createdAt: 1 });
materialSchema.index({ url: 1 });

module.exports = mongoose.model('Material', materialSchema);
