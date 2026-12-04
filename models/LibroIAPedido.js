// Cada pedido a "Ayudame a redactar" del libro de temas (specs/libro-de-temas.spec.md,
// sección 6): queda registrado para que el superadmin lo vea, y sirve para el tope diario.
// No guarda datos de alumnos: solo lo que escribió el docente y la propuesta.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const libroIAPedidoSchema = new Schema({
  user:    { type: Schema.Types.ObjectId, ref: 'User', required: true },
  school:  { type: Schema.Types.ObjectId, ref: 'School', default: null },
  course:  { type: Schema.Types.ObjectId, ref: 'Course', default: null },
  materia: { type: String, default: '' },
  tipo:    { type: String, default: 'clase' },
  texto:   { type: String, default: '', maxlength: 600 },
  propuesta: { objetivo: String, contenido: String, actividades: String },
  error:   { type: String, default: null },
  modelo:  { type: String, default: '' },
  tokensEntrada: { type: Number, default: 0 },
  tokensSalida:  { type: Number, default: 0 },
}, { timestamps: true });

libroIAPedidoSchema.index({ user: 1, createdAt: -1 });
libroIAPedidoSchema.index({ school: 1, createdAt: -1 });

module.exports = mongoose.model('LibroIAPedido', libroIAPedidoSchema);
