// Sitios de confianza para las notas de actualidad (specs/cuadernillo-fuentes.spec.md, D2).
// Lo edita el superadmin. `abierto`: sitio público o de licencia abierta (se puede usar su foto).
const mongoose = require('mongoose');
const { Schema } = mongoose;

const notaSitioSchema = new Schema({
  dominio: { type: String, required: true, unique: true, lowercase: true, trim: true },
  nombre:  { type: String, default: '' },
  abierto: { type: Boolean, default: false },
  rss:     { type: String, default: '' },     // canal propio del sitio (opcional)
  activo:  { type: Boolean, default: true },
}, { timestamps: true });

module.exports = mongoose.model('NotaSitio', notaSitioSchema);
