// Armador IA (specs/armador-ia.spec.md): una conexión a un proveedor de IA compatible con la API de
// OpenAI (DeepSeek, OpenAI, Claude, Gemini u otro). La clave se guarda CIFRADA (services/armador/cifrado)
// y nunca sale del servidor: la pantalla solo ve los últimos 4 caracteres.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const conexionSchema = new Schema({
  nombre:    { type: String, required: true },
  proveedor: { type: String, enum: ['deepseek', 'openai', 'claude', 'gemini', 'opencode', 'opencode_go', 'otro'], default: 'otro' },
  baseUrl:   { type: String, required: true },
  claveCifrada: { type: String, default: '' },
  claveFin:  { type: String, default: '' },              // últimos 4, para mostrar «••••7f3a»
  jsonNativo: { type: Boolean, default: true },          // acepta response_format json_object
  modelos:   [{ id: String, vision: { type: Boolean, default: false }, _id: false }],
  probadoEn: { type: Date, default: null },
  probadoOk: { type: Boolean, default: false },
  probadoMsg: { type: String, default: '' },
  creadoPor: { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

module.exports = mongoose.model('ArmadorConexion', conexionSchema);
