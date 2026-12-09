// Un reloj de control de personal (ZKTeco) registrado por la escuela (specs/control-personal-zkteco.spec.md).
// La plataforma solo LEE del reloj: nunca le manda órdenes.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const relojSchema = new Schema({
  school:   { type: Schema.Types.ObjectId, ref: 'School', required: true },
  nombre:   { type: String, required: true, trim: true, maxlength: 60 },
  serie:    { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
  via:      { type: String, enum: ['adms', 'programa'], default: 'adms' },
  // Vía B: hash SHA-256 de la clave del programa de la escuela (la clave se muestra UNA vez).
  claveHash: { type: String, default: '' },
  activo:   { type: Boolean, default: true },
  ultimoContacto: { type: Date, default: null },
  ultimaFichada:  { type: Date, default: null },
  ip:       { type: String, default: '' },
  ipCambio: { type: Date, default: null },     // cuándo cambió la dirección de internet (aviso)
  desfaseSeg: { type: Number, default: null },  // hora del reloj − hora real (negativo = atrasa)
  por:      { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

relojSchema.index({ serie: 1 }, { unique: true });
relojSchema.index({ school: 1 });

module.exports = mongoose.model('Reloj', relojSchema);
