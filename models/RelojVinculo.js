// A quién corresponde un número del reloj, cuando no es el DNI de nadie (lo elige la Secretaria una vez).
const mongoose = require('mongoose');
const { Schema } = mongoose;

const relojVinculoSchema = new Schema({
  school:  { type: Schema.Types.ObjectId, ref: 'School', required: true },
  pin:     { type: String, required: true },
  persona: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  por:     { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

relojVinculoSchema.index({ school: 1, pin: 1 }, { unique: true });

module.exports = mongoose.model('RelojVinculo', relojVinculoSchema);
