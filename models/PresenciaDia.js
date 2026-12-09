// La marca presencial de una persona en un día (specs/presentismo.spec.md). En F1 la pone la
// Secretaria (D1); cuando esté el reloj, la fuente será la fichada. También guarda la
// confirmación de "Ausente" y los avisos que la persona le manda a secretaría.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const presenciaDiaSchema = new Schema({
  school:  { type: Schema.Types.ObjectId, ref: 'School', required: true },
  persona: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  fecha:   { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  entrada: { type: String, default: null },   // 'HH:MM'
  salida:  { type: String, default: null },
  fuente:  { type: String, enum: ['manual', 'reloj'], default: 'manual' },
  // Lo que marcó el reloj ese día (specs/control-personal-zkteco.spec.md). Se guarda siempre, aunque
  // la Secretaria haya corregido a mano: así se ve "el reloj marcó 07:34" al lado de su corrección.
  relojEntrada: { type: String, default: null },
  relojSalida:  { type: String, default: null },
  ausente: { type: Boolean, default: false },  // "Ausente" confirmado por secretaría
  motivo:  { type: String, default: '', maxlength: 200 },
  por:     { type: Schema.Types.ObjectId, ref: 'User', default: null },
  avisos: [{
    texto: { type: String, maxlength: 200 },
    fecha: { type: Date, default: Date.now },
    leido: { type: Boolean, default: false },
    _id: false,
  }],
}, { timestamps: true });

presenciaDiaSchema.index({ persona: 1, fecha: 1 }, { unique: true });
presenciaDiaSchema.index({ school: 1, fecha: 1 });

module.exports = mongoose.model('PresenciaDia', presenciaDiaSchema);
