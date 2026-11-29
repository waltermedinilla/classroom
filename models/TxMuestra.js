// Una muestra por minuto del servidor de video, para el gráfico "Hoy" de la solapa
// Videollamadas (specs/monitor-videollamadas.spec.md, D3). El proceso de video solo recuerda
// sus últimos 5 minutos; esto es lo que sobrevive. Se borra sola a los 30 días.
const mongoose = require('mongoose');

const txMuestraSchema = new mongoose.Schema({
  t:            { type: Date,   required: true },
  salidaMbps:   { type: Number, default: null },
  cpu:          { type: Number, default: null },
  perdida:      { type: Number, default: null },
  alAire:       { type: Number, default: 0 },   // clases transmitiendo o hablando
  mirando:      { type: Number, default: 0 },   // alumnos conectados al video
  espera:       { type: Number, default: 0 },   // en la lista de espera del cupo
  presupuesto:  { type: Number, default: null }, // el tope de ese momento (Mbit/s)
}, { versionKey: false });

txMuestraSchema.index({ t: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

module.exports = mongoose.model('TxMuestra', txMuestraSchema);
