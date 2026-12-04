// Un "pase" del horario oficial a las materias de UN curso (specs/libro-de-temas.spec.md,
// sección 7). Existe para poder DESHACER por curso: guarda qué tenía cada materia antes
// (siempre vacío, porque el pase no pisa) y qué se le cargó.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const entrada = new Schema({ dia: Number, turno: String, orden: Number }, { _id: false });

const paseHorarioSchema = new Schema({
  school:   { type: Schema.Types.ObjectId, ref: 'School', required: true },
  division: { type: Schema.Types.ObjectId, ref: 'Division', required: true },
  cambios: [{
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    nombre: { type: String, default: '' },
    antes:   { type: [entrada], default: [] },
    despues: { type: [entrada], default: [] },
    _id: false,
  }],
  por:       { type: Schema.Types.ObjectId, ref: 'User', default: null },
  deshecho:  { type: Boolean, default: false },
  deshechoPor: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  deshechoEl:  { type: Date, default: null },
}, { timestamps: true });

paseHorarioSchema.index({ school: 1, division: 1, createdAt: -1 });

module.exports = mongoose.model('PaseHorario', paseHorarioSchema);
