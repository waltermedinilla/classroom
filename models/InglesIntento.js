// Inglés: una lección en curso. Guarda los ejercicios CON sus respuestas, que nunca salen al navegador
// antes de contestar (la corrección es del servidor). Se borran solos a los 7 días.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const inglesIntentoSchema = new Schema({
  user:      { type: Schema.Types.ObjectId, ref: 'User', required: true },
  course:    { type: Schema.Types.ObjectId, ref: 'Course', required: true },
  unidad:    { type: Schema.Types.ObjectId, ref: 'InglesUnidad', default: null },
  nodo:      { type: Number, default: 0 },
  tipo:      { type: String, enum: ['leccion', 'repaso', 'cofre', 'vidas'], default: 'leccion' },
  ejercicios: { type: [Schema.Types.Mixed], default: [] },
  respondidos: { type: [{ i: Number, ok: Boolean, _id: false }], default: [] },
  terminado: { type: Boolean, default: false },
  resultado: { type: Schema.Types.Mixed, default: null },
}, { timestamps: true });

inglesIntentoSchema.index({ createdAt: 1 }, { expireAfterSeconds: 7 * 24 * 3600 });
inglesIntentoSchema.index({ user: 1, course: 1 });

module.exports = mongoose.model('InglesIntento', inglesIntentoSchema);
