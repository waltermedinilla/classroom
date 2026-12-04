// Suplencia (specs/presentismo.spec.md, D6). El permiso del suplente sobre las materias del
// titular se calcula AL VUELO con esto (suplencia vigente hoy): no se toca Course.coTeachers,
// así el acceso no puede quedar colgado si nadie lo saca.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const suplenciaSchema = new Schema({
  school:   { type: Schema.Types.ObjectId, ref: 'School', required: true },
  licencia: { type: Schema.Types.ObjectId, ref: 'Licencia', default: null },
  titular:  { type: Schema.Types.ObjectId, ref: 'User', required: true },
  suplente: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  materias: [{ type: Schema.Types.ObjectId, ref: 'Course' }],
  desde:    { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  hasta:    { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  por:      { type: Schema.Types.ObjectId, ref: 'User', required: true },
  terminadaEl: { type: Date, default: null },
}, { timestamps: true });

suplenciaSchema.index({ suplente: 1, desde: 1, hasta: 1 });
suplenciaSchema.index({ school: 1, licencia: 1 });

module.exports = mongoose.model('Suplencia', suplenciaSchema);
