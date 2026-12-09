// Armador IA: una corrida de una tarea sobre unos archivos. La toma la cola (services/armador/cola).
const mongoose = require('mongoose');
const { Schema } = mongoose;

const trabajoSchema = new Schema({
  tarea:     { type: Schema.Types.ObjectId, ref: 'ArmadorTarea', required: true },
  tareaFoto: { type: Schema.Types.Mixed, default: {} },       // nombre, tipo, modelo y conexión al lanzar
  fuentes:   [{ fuente: { type: Schema.Types.ObjectId, ref: 'ArmadorFuente' }, nombre: String, desde: Number, hasta: Number, _id: false }],
  destino:   { school: { type: Schema.Types.ObjectId, ref: 'School', default: null }, planMateria: { type: String, default: '' },
               cuadernillo: { type: Schema.Types.ObjectId, ref: 'Cuadernillo', default: null } },
  parametros: { type: Schema.Types.Mixed, default: {} },
  // Trabajos que tienen que terminar antes de que la cola tome este (p. ej. el cuadernillo espera a que se
  // recorte el material del profe). Al terminar —bien o mal— cada uno se saca de esta lista.
  espera:    [{ type: Schema.Types.ObjectId, ref: 'ArmadorTrabajo' }],
  estado:    { type: String, enum: ['cola', 'corriendo', 'listo', 'error', 'cancelado'], default: 'cola' },
  cancelar:  { type: Boolean, default: false },
  pasos:     [{ texto: String, estado: { type: String, enum: ['hecho', 'actual', 'pendiente', 'error'], default: 'pendiente' }, _id: false }],
  avance:    { type: Number, default: 0 },
  tokensEntrada: { type: Number, default: 0 },
  tokensSalida:  { type: Number, default: 0 },
  costo:     { type: Number, default: 0 },
  resultado: { cuadernillo: { type: Schema.Types.ObjectId, ref: 'Cuadernillo', default: null },
               imagenes: [{ type: Schema.Types.ObjectId, ref: 'BancoImagen' }], texto: { type: String, default: '' },
               informe: { type: Schema.Types.Mixed, default: null },
               material: { type: Schema.Types.Mixed, default: null } },   // cuadernillo: qué material encontró por capítulo
  error:     { type: String, default: '' },
  respuestaFallida: { type: String, default: '' },   // lo que contestó la IA cuando no se pudo leer (para ver qué pasó)
  lanzadoPor: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  piloto:    { type: Boolean, default: false },     // lo lanzó el piloto automático (specs/armador-ia.spec.md)
  inicio:    { type: Date, default: null },
  latido:    { type: Date, default: null },
  reintentos: { type: Number, default: 0 },   // veces que volvió a la cola porque se cortó el proceso   // lo renueva cada minuto el proceso que lo corre: si deja de latir, el proceso murió
  fin:       { type: Date, default: null },
}, { timestamps: true, minimize: false });

trabajoSchema.index({ estado: 1, createdAt: 1 });
trabajoSchema.index({ piloto: 1, createdAt: -1 });
module.exports = mongoose.model('ArmadorTrabajo', trabajoSchema);
