// "Trabaja virtual" autorizado por el directivo a una persona en una fecha
// (specs/presentismo.spec.md): ese día su actividad en la plataforma cuenta como presente virtual.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const asignacionVirtualSchema = new Schema({
  school:  { type: Schema.Types.ObjectId, ref: 'School', required: true },
  persona: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  fecha:   { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  nota:    { type: String, default: '', maxlength: 120 },
  por:     { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

asignacionVirtualSchema.index({ persona: 1, fecha: 1 }, { unique: true });
asignacionVirtualSchema.index({ school: 1, fecha: 1 });

module.exports = mongoose.model('AsignacionVirtual', asignacionVirtualSchema);
