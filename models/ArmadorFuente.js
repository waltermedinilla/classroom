// Armador IA: un archivo de trabajo (libro, apunte, examen) sobre el que corren las tareas.
const mongoose = require('mongoose');
const { Schema } = mongoose;

const fuenteSchema = new Schema({
  nombre:  { type: String, required: true },
  url:     { type: String, required: true },               // archivos/armador/fuentes/<archivo> (fuera de public/)
  mime:    { type: String, default: '' },
  tipo:    { type: String, enum: ['pdf', 'office', 'imagen', 'texto', 'planilla'], required: true },
  paginas: { type: Number, default: 0 },
  bytes:   { type: Number, default: 0 },
  notas:   { type: String, default: '' },
  subidoPor: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  // Base de conocimiento (specs/base-conocimiento.spec.md): escuelas a cuya base se suma este libro.
  escuelas: [{ type: Schema.Types.ObjectId, ref: 'School' }],
  archivo: { type: String, default: '' },          // nombre original del archivo, tal como se subió
  hash:    { type: String, default: '' },          // sha1 del contenido: un archivo idéntico no se guarda dos veces
  // Ficha que arma la IA leyendo las primeras páginas (acción 'ficha'): de qué trata y para qué sirve.
  ficha: {
    estado:    { type: String, enum: ['', 'pendiente', 'lista', 'error'], default: '' },
    titulo:    { type: String, default: '' },
    autor:     { type: String, default: '' },
    resumen:   { type: String, default: '' },
    etiquetas: { type: [String], default: [] },
    sectores:  { type: [String], default: [] },     // especialidades del plan donde sirve (claves de config/dcpMaterias)
    materias:  { type: [String], default: [] },     // materias del plan que SUGIERE la IA (specs/cuadernillo-fuentes.spec.md)
    error:     { type: String, default: '' },
    fecha:     { type: Date, default: null },
  },
  parecidoA: { type: Schema.Types.ObjectId, ref: 'ArmadorFuente', default: null },
  // Si se trajo de lo que subió un docente (adjunto de una actividad): de dónde salió.
  origen: { url: { type: String, default: '' }, autor: { type: String, default: '' }, curso: { type: String, default: '' }, actividad: { type: String, default: '' },
    // Material del profe (specs/cuadernillo-fuentes.spec.md): de qué escuela y materia del plan, y la evaluación de la IA.
    school: { type: Schema.Types.ObjectId, ref: 'School', default: null }, planMateria: { type: String, default: '' },
    evaluacion: { estado: { type: String, enum: ['', 'pendiente', 'util', 'descartado'], default: '' }, motivo: { type: String, default: '' },
      codigos: { type: [String], default: [] }, calidad: { type: Number, default: 0 }, fecha: { type: Date, default: null } } },
  // Materias del plan (config/dcpMaterias) a las que el superadmin asignó este libro.
  materias: { type: [String], default: [] },
}, { timestamps: true });
fuenteSchema.index({ hash: 1 });
fuenteSchema.index({ materias: 1 });
fuenteSchema.index({ 'origen.url': 1 });

module.exports = mongoose.model('ArmadorFuente', fuenteSchema);
