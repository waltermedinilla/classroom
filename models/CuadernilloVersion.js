// Historial del editor de cuadernillos (specs/cuadernillo-ia.spec.md, "Historial"): antes de cada
// cambio se guarda una foto de las piezas. «Deshacer» vuelve a la última. Se conservan las últimas 40.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const versionSchema = new Schema({
  cuadernillo: { type: Schema.Types.ObjectId, ref: 'Cuadernillo', required: true },
  piezas: { type: Schema.Types.Mixed, required: true },
  accion: { type: String, default: '' },
  user:   { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: { createdAt: true, updatedAt: false }, minimize: false });

versionSchema.index({ cuadernillo: 1, createdAt: -1 });

module.exports = mongoose.model('CuadernilloVersion', versionSchema);
