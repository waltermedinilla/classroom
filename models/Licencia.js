// Licencia de una persona (specs/presentismo.spec.md, D3): tipo + nota. La carga la Secretaria.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const licenciaSchema = new Schema({
  school:  { type: Schema.Types.ObjectId, ref: 'School', required: true },
  persona: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  desde:   { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  hasta:   { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  tipo:    { type: String, enum: ['enfermedad', 'articulo', 'capacitacion', 'comision', 'otra'], required: true },
  nota:    { type: String, default: '', maxlength: 200 },
  por:     { type: Schema.Types.ObjectId, ref: 'User', required: true },
  anulada: { type: Boolean, default: false },
}, { timestamps: true });

licenciaSchema.index({ school: 1, desde: 1, hasta: 1 });
licenciaSchema.index({ persona: 1, desde: 1 });

module.exports = mongoose.model('Licencia', licenciaSchema);
