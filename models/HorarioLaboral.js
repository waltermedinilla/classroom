// Horario laboral de una persona (specs/presentismo.spec.md): para quien no tiene materias
// (celador, preceptor…) o para pisar el que sale de las materias de un docente.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const horarioLaboralSchema = new Schema({
  school:  { type: Schema.Types.ObjectId, ref: 'School', required: true },
  persona: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  dias: [{ dia: { type: Number, min: 1, max: 6 }, entrada: String, salida: String, _id: false }],
  por: { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

module.exports = mongoose.model('HorarioLaboral', horarioLaboralSchema);
