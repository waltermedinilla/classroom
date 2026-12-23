const mongoose = require('mongoose');

// Qué alumno abrió cada material (mismo patrón que ActivityView). Ausencia = no lo abrió.
const materialViewSchema = new mongoose.Schema({
  material: { type: mongoose.Schema.Types.ObjectId, ref: 'Material', required: true },
  course:   { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  student:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  firstViewedAt: { type: Date, default: null },
  lastViewedAt:  { type: Date, default: null },
  viewCount:     { type: Number, default: 0 },
}, { timestamps: true });

materialViewSchema.index({ material: 1, student: 1 }, { unique: true });
materialViewSchema.index({ course: 1 });

module.exports = mongoose.model('MaterialView', materialViewSchema);
