// Cuadernillos con IA (specs/cuadernillo-ia.spec.md). Un cuadernillo son PIEZAS (services/cuadernillo.js),
// nunca HTML: el diseño lo ponen las plantillas. Dos clases:
//  - de la biblioteca (course: null): los importa el superadmin, los ven los docentes de esa materia;
//  - del docente (course + owner): su copia, que edita y publica.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const cuadernilloSchema = new Schema({
  school: { type: Schema.Types.ObjectId, ref: 'School', required: true },
  course: { type: Schema.Types.ObjectId, ref: 'Course', default: null },
  owner:  { type: Schema.Types.ObjectId, ref: 'User', default: null },
  base:   { type: Schema.Types.ObjectId, ref: 'Cuadernillo', default: null },   // de qué cuadernillo de la biblioteca salió
  // Novedades de la biblioteca (Ampliación 2 §4): versión de la biblioteca y bloques que ya conocía la copia.
  baseVersion: { type: Number, default: 0 },
  baseIds:     [{ type: String }],
  // Biblioteca: con qué materias se muestra (palabras del nombre de la materia, p. ej. "sismorresistente").
  materiaClave: { type: String, default: '' },
  // A qué materia del plan corresponde (config/dcpMaterias.js, p. ej. 'electricidad:electrotecnia-i').
  planMateria: { type: String, default: '' },
  titulo:    { type: String, default: 'Cuadernillo' },
  plantilla: { type: String, enum: ['revista', 'simple', 'tecnica'], default: 'revista' },
  estado:    { type: String, enum: ['revision', 'biblioteca', 'borrador', 'publicado'], default: 'borrador' },   // revision: lo armó el Armador IA y falta revisarlo
  controlDcp: { type: Schema.Types.Mixed, default: null },   // último control contra el DCP (Armador IA)
  temario:    { type: Schema.Types.Mixed, default: null },   // { hash, mapa: [[códigos del cap 1], …] } — qué temas del DCP cubre cada capítulo
  piezas:    { type: Schema.Types.Mixed, required: true },
  version:   { type: Number, default: 1 },
  activity:  { type: Schema.Types.ObjectId, ref: 'Activity', default: null },
  publicadoEn: { type: Date, default: null },
  importadoPor: { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true, minimize: false });

cuadernilloSchema.index({ school: 1, course: 1 });
cuadernilloSchema.index({ owner: 1, updatedAt: -1 });

module.exports = mongoose.model('Cuadernillo', cuadernilloSchema);
