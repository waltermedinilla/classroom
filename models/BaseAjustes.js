// Base de conocimiento: ajustes del superadmin (un solo documento, clave 'global').
const mongoose = require('mongoose');
const { Schema } = mongoose;

const baseAjustesSchema = new Schema({
  clave:      { type: String, default: 'global', unique: true },
  conexion:   { type: Schema.Types.ObjectId, ref: 'ArmadorConexion', default: null },   // para los embeddings
  modelo:     { type: String, default: '' },          // ej. qwen3-embedding-8b
  dimensiones:{ type: Number, default: 512 },
  precio:     { type: Number, default: 0.01 },        // US$ por millón de tokens
  cacheDias:  { type: Number, default: 30 },
  mbDocente:  { type: Number, default: 500 },         // B5
  gbEscuela:  { type: Number, default: 10 },
  mes:        { type: String, default: '' },          // AAAA-MM del gasto de abajo
  gastoMes:   { type: Number, default: 0 },           // US$ de embeddings en `mes`
}, { timestamps: true });

module.exports = mongoose.model('BaseAjustes', baseAjustesSchema);
