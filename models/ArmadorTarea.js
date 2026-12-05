// Armador IA: una tarea = un modelo de una conexión + un prompt propio + qué hace con el resultado.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const TIPOS = ['imagenes', 'capturas', 'cuadernillo', 'ejercicios', 'control_dcp', 'libre'];
const tareaSchema = new Schema({
  nombre:   { type: String, required: true },
  tipo:     { type: String, enum: TIPOS, required: true },
  conexion: { type: Schema.Types.ObjectId, ref: 'ArmadorConexion', required: true },
  modelo:   { type: String, required: true },
  prompt:   { type: String, default: '' },                 // instrucciones del superadmin (se suman al contrato)
  temperatura:  { type: Number, default: 0.5, min: 0, max: 2 },
  maxTokens:    { type: Number, default: 6000, min: 256, max: 64000 },
  precioEntrada: { type: Number, default: 0, min: 0 },     // US$ por millón de tokens
  precioSalida:  { type: Number, default: 0, min: 0 },
  topeUsd:  { type: Number, default: 1, min: 0, max: 100 }, // por trabajo
  activa:   { type: Boolean, default: true },
  creadoPor: { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

module.exports = mongoose.model('ArmadorTarea', tareaSchema);
module.exports.TIPOS = TIPOS;
