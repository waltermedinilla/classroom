// Un reloj que la plataforma NO conoce intentó conectarse. No se guarda nada de lo que mandó:
// solo el número de serie, desde dónde y cuándo, para que el superadmin lo vea. Vence a los 30 días.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const relojIntentoSchema = new Schema({
  serie: { type: String, required: true, maxlength: 40 },
  ip:    { type: String, default: '' },
  veces: { type: Number, default: 1 },
  ultimo: { type: Date, default: Date.now },
}, { timestamps: true });

relojIntentoSchema.index({ serie: 1 }, { unique: true });
relojIntentoSchema.index({ ultimo: 1 }, { expireAfterSeconds: 30 * 24 * 3600 });

module.exports = mongoose.model('RelojIntento', relojIntentoSchema);
