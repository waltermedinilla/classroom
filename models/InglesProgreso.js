// Inglés: el progreso de un alumno en una materia (W5). Un documento por alumno y materia.
// Las reglas (XP, racha, vidas, insignias) viven en services/ingles/progreso.js, puras y probadas.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const inglesProgresoSchema = new Schema({
  user:    { type: Schema.Types.ObjectId, ref: 'User', required: true },
  course:  { type: Schema.Types.ObjectId, ref: 'Course', required: true },
  school:  { type: Schema.Types.ObjectId, ref: 'School', required: true },
  xp:      { type: Number, default: 0 },
  // XP por día ('YYYY-MM-DD' → n), para la semana, el tope diario y el gráfico. Se guardan ~400 días.
  dias:    { type: Map, of: Number, default: {} },
  racha:   { n: { type: Number, default: 0 }, ultimo: { type: String, default: '' }, mejor: { type: Number, default: 0 } },
  vidas:   { n: { type: Number, default: 5 }, dia: { type: String, default: '' } },
  // Nodos terminados: '<unidadId>:<n>' (n = número de nodo en el camino).
  hechos:  { type: [String], default: [] },
  // Por palabra ('<unidadId>:<palabraId>'): aciertos y errores.
  palabras: { type: Map, of: new Schema({ a: { type: Number, default: 0 }, e: { type: Number, default: 0 } }, { _id: false }), default: {} },
  // Los últimos ejercicios errados (para "Recuperar vidas"): [{ u, p }] unidad y palabra.
  errores: { type: [{ u: String, p: String, _id: false }], default: [] },
  insignias: { type: [{ id: String, fecha: Date, _id: false }], default: [] },
  aciertos: { type: Number, default: 0 },
  intentos: { type: Number, default: 0 },
  ultima:   { type: Date, default: null },
}, { timestamps: true });

inglesProgresoSchema.index({ user: 1, course: 1 }, { unique: true });
inglesProgresoSchema.index({ course: 1 });

module.exports = mongoose.model('InglesProgreso', inglesProgresoSchema);
