// Nota de actualidad recortada de un sitio de confianza (specs/cuadernillo-fuentes.spec.md, fase C2).
// Solo se guarda lo que permite el derecho de cita (Ley 11.723, art. 10): título, bajada y primer
// párrafo, con fuente, fecha y enlace. Nunca la nota completa. La foto solo si el sitio es abierto.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const notaWebSchema = new Schema({
  url:        { type: String, required: true, unique: true },
  sitio:      { type: String, default: '' },          // dominio de la lista de confianza
  sitioNombre:{ type: String, default: '' },
  titulo:     { type: String, default: '' },
  bajada:     { type: String, default: '' },
  parrafo:    { type: String, default: '' },
  fecha:      { type: Date, default: null },
  imagen:     { type: String, default: '' },          // /archivos/banco/… (solo sitios abiertos)
  temas:      { type: [String], default: [] },
  planMateria:{ type: String, default: '' },
  estado:     { type: String, enum: ['ok', 'quitada'], default: 'ok' },
  trabajo:    { type: Schema.Types.ObjectId, ref: 'ArmadorTrabajo', default: null },
  creadoPor:  { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

notaWebSchema.index({ estado: 1, createdAt: -1 });
notaWebSchema.index({ titulo: 'text', bajada: 'text', parrafo: 'text', temas: 'text' }, { default_language: 'spanish' });
module.exports = mongoose.model('NotaWeb', notaWebSchema);
