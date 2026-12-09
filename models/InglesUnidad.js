// Inglés: una unidad de la docente (specs/ingles-ia-voz.spec.md, Ampliación V). Las lecciones del
// camino se arman SOLAS de las palabras (services/ingles/ejercicios.js): no se guardan.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const palabraSchema = new Schema({
  en:      { type: String, required: true, trim: true, maxlength: 60 },
  es:      { type: String, required: true, trim: true, maxlength: 80 },
  imagen:  { type: String, default: '' },                    // /archivos/<escuela>/ingles/… (.svg o .webp)
  frase:   { type: String, default: '', trim: true, maxlength: 160 },   // ejemplo en inglés
  fraseEs: { type: String, default: '', trim: true, maxlength: 200 },
}, { _id: true });

const inglesUnidadSchema = new Schema({
  school:   { type: Schema.Types.ObjectId, ref: 'School', required: true },
  course:   { type: Schema.Types.ObjectId, ref: 'Course', required: true },
  titulo:   { type: String, required: true, trim: true, maxlength: 80 },
  nivel:    { type: String, enum: ['A1', 'A2', 'B1', 'B2'], default: 'A1' },
  palabras: { type: [palabraSchema], default: [] },
  estado:   { type: String, enum: ['borrador', 'publicada'], default: 'borrador' },
  orden:    { type: Number, default: 0 },
  por:      { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

inglesUnidadSchema.index({ course: 1, orden: 1 });

module.exports = mongoose.model('InglesUnidad', inglesUnidadSchema);
