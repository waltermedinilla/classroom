// Caché de respuestas de la IA (specs/base-conocimiento.spec.md): el mismo pedido (modelo +
// instrucciones + material) devuelve la misma respuesta sin volver a pagar. Vence sola (TTL).
// BC-R4: lo que sale de archivos de un docente queda con su `owner` y solo le sirve a él.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const iaCacheSchema = new Schema({
  clave:    { type: String, required: true },       // sha256 del pedido (+ owner si es privado)
  tipo:     { type: String, default: '' },          // pregunta | embedding-consulta | …
  school:   { type: Schema.Types.ObjectId, ref: 'School', default: null },
  owner:    { type: Schema.Types.ObjectId, ref: 'User', default: null },
  fuentes:  [{ type: Schema.Types.ObjectId }],      // fragmentos/documentos usados: si se borran, se borra esto
  respuesta:{ type: Schema.Types.Mixed, required: true },
  costo:    { type: Number, default: 0 },           // US$ que costó la primera vez (lo que se ahorra en cada acierto)
  aciertos: { type: Number, default: 0 },
  venceEl:  { type: Date, required: true },
}, { timestamps: true });

iaCacheSchema.index({ clave: 1 }, { unique: true });
iaCacheSchema.index({ venceEl: 1 }, { expireAfterSeconds: 0 });
iaCacheSchema.index({ fuentes: 1 });
iaCacheSchema.index({ owner: 1 });

module.exports = mongoose.model('IACache', iaCacheSchema);
