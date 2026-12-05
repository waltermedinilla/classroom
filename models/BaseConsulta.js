// Base de conocimiento: cada pregunta que un docente le hace a la IA sobre la base (para el gasto
// de la escuela y para saber cuánto ahorra la caché). Guarda la pregunta, nunca datos de alumnos.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const baseConsultaSchema = new Schema({
  school:  { type: Schema.Types.ObjectId, ref: 'School', required: true },
  user:    { type: Schema.Types.ObjectId, ref: 'User', required: true },
  pregunta:{ type: String, default: '' },
  fuentes: { type: Number, default: 0 },
  cache:   { type: Boolean, default: false },     // se respondió desde la caché (costo 0)
  costo:   { type: Number, default: 0 },          // US$
  error:   { type: String, default: '' },
}, { timestamps: true });

baseConsultaSchema.index({ school: 1, createdAt: -1 });

module.exports = mongoose.model('BaseConsulta', baseConsultaSchema);
