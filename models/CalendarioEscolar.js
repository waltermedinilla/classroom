// Calendario escolar (specs/libro-de-temas.spec.md, sección 3): los días especiales de la
// escuela. Un documento por escuela y fecha. Lo cargan secretaria y administración.
//   feriado / sinClase → ese día no hay filas en ningún libro
//   virtual            → las filas vienen marcadas "Virtual" (Zonda con virtualidad)
//   evento             → hay filas, con la nota (Escuela Abierta)
// El documento con fecha null y tipo 'ciclo' guarda el inicio y el fin del ciclo lectivo.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const calendarioEscolarSchema = new Schema({
  school: { type: Schema.Types.ObjectId, ref: 'School', required: true },
  fecha:  { type: String, default: null, match: /^\d{4}-\d{2}-\d{2}$/ },
  tipo:   { type: String, enum: ['feriado', 'sinClase', 'virtual', 'evento', 'ciclo'], required: true },
  nombre: { type: String, default: '', trim: true, maxlength: 80 },
  // Solo para tipo 'ciclo'.
  inicio: { type: String, default: null },
  fin:    { type: String, default: null },
  por:    { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

calendarioEscolarSchema.index({ school: 1, fecha: 1 }, { unique: true });

module.exports = mongoose.model('CalendarioEscolar', calendarioEscolarSchema);
