// Una fichada tal cual la mandó el reloj (specs/control-personal-zkteco.spec.md). La misma fichada
// (reloj + número + fecha y hora) se guarda una sola vez: el reloj a veces reenvía.
// Nunca se guardan huellas ni rostros: solo número, fecha y hora, estado y tipo de verificación.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const fichadaRelojSchema = new Schema({
  school:   { type: Schema.Types.ObjectId, ref: 'School', required: true },
  reloj:    { type: Schema.Types.ObjectId, ref: 'Reloj', required: true },
  pin:      { type: String, required: true, maxlength: 24 },
  fechaHora: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/ },   // hora de la escuela
  fecha:    { type: String, required: true },
  estado:   { type: Number, default: 0 },          // 0 entrada, 1 salida… (según el reloj; no se usa para decidir)
  verificacion: { type: Number, default: 0 },      // 1 huella, 15 rostro, 4 tarjeta, 3 clave…
  persona:  { type: Schema.Types.ObjectId, ref: 'User', default: null },
  via:      { type: String, enum: ['adms', 'programa'], default: 'adms' },
}, { timestamps: { createdAt: 'recibida', updatedAt: false } });

fichadaRelojSchema.index({ reloj: 1, pin: 1, fechaHora: 1 }, { unique: true });
fichadaRelojSchema.index({ school: 1, fecha: 1 });
fichadaRelojSchema.index({ school: 1, persona: 1, fecha: 1 });

module.exports = mongoose.model('FichadaReloj', fichadaRelojSchema);
