// Inglés: banco de miniaturas de la escuela (W10). Una por palabra normalizada: la reusan todas las
// unidades de la escuela. `origen` ia = dibujo SVG limpio; subida = imagen de una docente (webp).
const mongoose = require('mongoose');
const { Schema } = mongoose;

const inglesMiniaturaSchema = new Schema({
  school:  { type: Schema.Types.ObjectId, ref: 'School', required: true },
  palabra: { type: String, required: true },     // normalizada (minúsculas, sin artículos)
  url:     { type: String, required: true },
  origen:  { type: String, enum: ['ia', 'subida'], default: 'ia' },
  por:     { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

inglesMiniaturaSchema.index({ school: 1, palabra: 1 }, { unique: true });

module.exports = mongoose.model('InglesMiniatura', inglesMiniaturaSchema);
