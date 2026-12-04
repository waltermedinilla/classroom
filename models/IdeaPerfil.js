// Ideas con IA (specs/ideas-con-ia.spec.md): lo que el docente fija del perfil de su materia.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const ideaPerfilSchema = new Schema({
  school:   { type: Schema.Types.ObjectId, ref: 'School', required: true },
  course:   { type: Schema.Types.ObjectId, ref: 'Course', required: true, unique: true },
  programa: { type: Schema.Types.ObjectId, ref: 'DocumentoTexto', default: null },
  orientacion: { type: String, default: '' },           // para usar el diseño curricular (D2)
  correcciones: { type: String, default: '', maxlength: 1000 },   // "este tema ya lo di, en papel"
  por: { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

module.exports = mongoose.model('IdeaPerfil', ideaPerfilSchema);
