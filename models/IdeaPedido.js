// Ideas con IA (specs/ideas-con-ia.spec.md): cada pedido de un docente. Queda TODO registrado y
// el superadmin lo ve (la solapa se lo avisa al docente). Nunca hay datos de alumnos.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const ideaPedidoSchema = new Schema({
  school: { type: Schema.Types.ObjectId, ref: 'School', required: true },
  course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
  user:   { type: Schema.Types.ObjectId, ref: 'User', required: true },
  materia: { type: String, default: '' },
  pedido: {
    tipo: String, tema: String, modulos: Number, modalidad: String, indicaciones: String,
    // Ampliación (Walter, 2026-12-04): diseño de la hoja, período, tema de la hoja y ejercicios.
    diseno: String, periodo: String, temaHoja: String,
    ejercicios: [{ tipo: String, cantidad: Number, puntos: Number, _id: false }],
  },
  // Ida y vuelta completo (lo que se mandó y lo que volvió), para el superadmin.
  conversacion: [{ rol: String, texto: String, _id: false }],
  respuesta: { type: Schema.Types.Mixed, default: null },
  estado: { type: String, enum: ['generada', 'creada', 'descartada', 'error'], default: 'generada' },
  activity: { type: Schema.Types.ObjectId, ref: 'Activity', default: null },
  error: { type: String, default: null },
  tokensEntrada: { type: Number, default: 0 },
  tokensSalida:  { type: Number, default: 0 },
  costo:         { type: Number, default: 0 },          // US$
}, { timestamps: true });

ideaPedidoSchema.index({ school: 1, createdAt: -1 });
ideaPedidoSchema.index({ user: 1, createdAt: -1 });
ideaPedidoSchema.index({ course: 1, createdAt: -1 });

module.exports = mongoose.model('IdeaPedido', ideaPedidoSchema);
