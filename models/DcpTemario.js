// Temario de una materia sacado de su DCP (specs/armador-ia.spec.md, «Temario del DCP»): la lista de
// ejes y temas, cada uno con un código (1, 1.1, 1.2…). El DCP es provincial, así que hay UNO por materia
// del plan y lo reutilizan todas las escuelas. Lo usan el Redactor (el índice reparte los códigos entre
// capítulos), el Controlador (mide la cobertura contra esta misma lista) y «Completar».
const mongoose = require('mongoose');
const { Schema } = mongoose;

const temaSchema = new Schema({
  codigo: { type: String, required: true },          // «2.3»
  texto:  { type: String, required: true, maxlength: 400 },
}, { _id: false });

const ejeSchema = new Schema({
  codigo: { type: String, required: true },          // «2»
  nombre: { type: String, required: true, maxlength: 200 },
  temas:  { type: [temaSchema], default: [] },
}, { _id: false });

const dcpTemarioSchema = new Schema({
  planMateria: { type: String, required: true, unique: true },
  hash:        { type: String, default: '' },         // sha1 del texto del DCP del que se sacó
  ejes:        { type: [ejeSchema], default: [] },
  modelo:      { type: String, default: '' },         // con qué modelo se sacó
  sacadoEl:    { type: Date, default: null },
  costo:       { type: Number, default: 0 },
  editado:     { type: Boolean, default: false },     // si alguien lo corrigió a mano (no se pisa sin confirmar)
  editadoPor:  { type: Schema.Types.ObjectId, ref: 'User', default: null },
  editadoEl:   { type: Date, default: null },
}, { timestamps: true });

module.exports = mongoose.model('DcpTemario', dcpTemarioSchema);
