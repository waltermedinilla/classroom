// Historial de un cuadernillo (specs/cuadernillo-ia.spec.md, "Historial" y Ampliación 2 §4). Dos clases:
//  - 'paso': foto de las piezas ANTES de cada cambio. «Deshacer» vuelve a la última. Las últimas 40.
//  - 'version': cómo QUEDÓ el cuadernillo después de un cambio, con autor, origen y resumen. Se guardan
//    todas; los cambios a mano seguidos de la misma persona (10 min) se juntan en una sola.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const versionSchema = new Schema({
  cuadernillo: { type: Schema.Types.ObjectId, ref: 'Cuadernillo', required: true },
  piezas: { type: Schema.Types.Mixed, required: true },
  accion: { type: String, default: '' },
  user:   { type: Schema.Types.ObjectId, ref: 'User', default: null },
  tipo:   { type: String, enum: ['paso', 'version'], default: 'paso' },
  numero: { type: Number, default: 0 },          // versión 1, 2, 3…
  origen: { type: String, default: '' },          // mano | ia | documento | dcp | biblioteca | armador | restaurar | importado
  resumen:{ type: String, default: '' },
  nombre: { type: String, default: '' },          // «Guardar versión con nombre»
  rol:    { type: String, default: '' },
  cambios:{ type: Number, default: 1 },           // cambios a mano juntados en esta versión
  actualizadoEl: { type: Date, default: null },
}, { timestamps: { createdAt: true, updatedAt: false }, minimize: false });

versionSchema.index({ cuadernillo: 1, createdAt: -1 });
versionSchema.index({ cuadernillo: 1, tipo: 1, numero: -1 });

module.exports = mongoose.model('CuadernilloVersion', versionSchema);
