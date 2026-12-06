// Banco de ejercicios (specs/armador-ia.spec.md, «Banco de ejercicios»): los ejercicios que TRAEN los
// libros, transcriptos por el Armador al formato del cuadernillo, con su respuesta, el tema y la página de
// donde salieron. El Redactor los busca por capítulo, como las imágenes del banco.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const bancoEjercicioSchema = new Schema({
  tipo:      { type: String, required: true },                 // vf, multiple, completar… (services/cuadernillo TIPOS_EJ)
  ejercicio: { type: Schema.Types.Mixed, required: true },     // { tipo, consigna?, items } ya normalizado
  tema:      { type: String, default: '' },
  tags:      { type: [String], default: [] },
  texto:     { type: String, default: '' },                    // el ejercicio en texto plano, para buscar
  fuente:    { id: { type: Schema.Types.ObjectId, ref: 'ArmadorFuente', default: null }, nombre: { type: String, default: '' }, pagina: { type: Number, default: 0 } },
  trabajo:   { type: Schema.Types.ObjectId, ref: 'ArmadorTrabajo', default: null },
  hash:      { type: String, default: '' },
}, { timestamps: true });

bancoEjercicioSchema.index({ hash: 1 });
bancoEjercicioSchema.index({ 'fuente.id': 1 });
bancoEjercicioSchema.index({ tema: 'text', tags: 'text', texto: 'text' }, { default_language: 'spanish' });

module.exports = mongoose.model('BancoEjercicio', bancoEjercicioSchema);
