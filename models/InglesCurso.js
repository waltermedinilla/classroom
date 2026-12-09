// Inglés: ajustes de la materia que elige la docente (vidas y ranking). Sin documento = todo prendido.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const inglesCursoSchema = new Schema({
  course:  { type: Schema.Types.ObjectId, ref: 'Course', required: true, unique: true },
  vidas:   { type: Boolean, default: true },
  ranking: { type: Boolean, default: true },
}, { timestamps: true });

module.exports = mongoose.model('InglesCurso', inglesCursoSchema);
