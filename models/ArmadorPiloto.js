// Armador IA — piloto automático (specs/armador-ia.spec.md, «Piloto automático»): recorre las materias
// del plan de UNA escuela y, por cada una, arma el cuadernillo, lo controla contra el DCP, completa
// lo que falta y lo deja en revisión. Un solo documento (clave 'global').
const mongoose = require('mongoose');
const { Schema } = mongoose;

const ESTADOS = ['fila', 'armando', 'controlando', 'completando', 'revisar', 'reusado', 'salteada', 'frenada'];

const itemSchema = new Schema({
  planMateria: { type: String, required: true },
  orden:       { type: Number, default: 0 },
  estado:      { type: String, enum: ESTADOS, default: 'fila' },
  cuadernillo: { type: Schema.Types.ObjectId, ref: 'Cuadernillo', default: null },
  trabajo:     { type: Schema.Types.ObjectId, ref: 'ArmadorTrabajo', default: null },   // el que está corriendo
  dcp:         { type: Number, default: null },     // % del último control
  vueltas:     { type: Number, default: 0 },        // veces que completó
  errores:     { type: Number, default: 0 },        // seguidos, en el paso actual
  costo:       { type: Number, default: 0 },
  mensaje:     { type: String, default: '' },
  terminadoEl: { type: Date, default: null },
  reintentoAuto: { type: Boolean, default: false },   // ya volvió sola a la fila una vez
}, { _id: false });

const pilotoSchema = new Schema({
  clave:       { type: String, default: 'global', unique: true },
  encendido:   { type: Boolean, default: false },
  school:      { type: Schema.Types.ObjectId, ref: 'School', default: null },
  sectores:    [{ type: String }],
  paginas:     { type: Number, default: 20 },
  plantilla:   { type: String, default: 'revista' },
  tareaRedactor: { type: Schema.Types.ObjectId, ref: 'ArmadorTarea', default: null },   // tipo cuadernillo
  tareaControl:  { type: Schema.Types.ObjectId, ref: 'ArmadorTarea', default: null },   // tipo control_dcp
  horaDesde:   { type: Number, default: 0 },        // 0-23, hora de Mendoza; desde == hasta → todo el día
  horaHasta:   { type: Number, default: 0 },
  dias:        [{ type: Number }],                  // 0=domingo … 6; vacío = todos
  maxDia:      { type: Number, default: 4 },
  aLaVez:      { type: Number, default: 2, min: 1, max: 3 },   // materias que arma en paralelo
  topeDiaUsd:  { type: Number, default: 2 },
  topeMesUsd:  { type: Number, default: 15 },
  coberturaMin:{ type: Number, default: 85 },
  maxVueltas:  { type: Number, default: 2 },
  reusar:      { type: Boolean, default: true },    // copiar el de otra escuela si ya existe
  pausadoHasta:{ type: Date, default: null },
  estadoTexto: { type: String, default: '' },
  bloqueoHasta:{ type: Date, default: null },       // un solo proceso de PM2 a la vez
  cola:        [itemSchema],
}, { timestamps: true });

pilotoSchema.statics.ESTADOS = ESTADOS;
module.exports = mongoose.model('ArmadorPiloto', pilotoSchema);
