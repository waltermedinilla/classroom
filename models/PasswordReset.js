const mongoose = require('mongoose');
const crypto   = require('crypto');

// Un pedido de "¿Olvidaste tu contraseña?" vivo. Ver specs/olvide-contrasena.spec.md.
//
// Hermano de ContactVerification y con las mismas reglas de secretos: el token del enlace se
// guarda solo como SHA-256 (quien lea un dump de Mongo no puede usarlo), vence solo (índice TTL)
// y sirve una sola vez (`usadoEn`).
//
// Modelo propio y no un `canal` más de ContactVerification: ese modelo verifica un DATO de la
// cuenta y nunca toca la contraseña ni el correo. Este sí los cambia, sin sesión, y mezclarlos
// haría que un arreglo de uno abra una puerta en el otro.
const passwordResetSchema = new mongoose.Schema({
  user:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // Desnormalizada para el tope diario por escuela, igual que en ContactVerification.
  school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', default: null },

  tokenHash: { type: String, required: true },

  // A dónde se mandó el enlace, CONGELADO. Si la persona eligió cambiar su correo, es el correo
  // nuevo, y recién se guarda en la cuenta cuando abre el enlace (R3): así queda probado que es
  // suyo y un error de tipeo no la deja afuera.
  destino:       { type: String, required: true, trim: true, lowercase: true },
  // El correo que tenía la cuenta al pedirlo. Es a donde va el aviso "¿No fuiste vos?" (R6).
  correoAnterior: { type: String, default: null, trim: true, lowercase: true },
  cambiaCorreo:  { type: Boolean, default: false },

  enviadoEn: { type: Date, default: Date.now },
  expiraEn:  { type: Date, required: true },
  // null mientras esté vivo. Se completa al usarlo o al anularlo por uno nuevo.
  usadoEn:   { type: Date, default: null },

  // Diagnóstico de "no me llegó", como en ContactVerification.
  proveedor:  { type: String, default: null },
  envioId:    { type: String, default: null },
  envioError: { type: String, default: null },
}, { timestamps: true });

passwordResetSchema.index({ tokenHash: 1 });
passwordResetSchema.index({ user: 1, enviadoEn: -1 });
passwordResetSchema.index({ school: 1, enviadoEn: -1 });
// La limpieza la hace Mongo. La expiración se valida IGUAL en el código: el barrido corre cada
// 60 s, así que el índice es la limpieza y no la regla. Se guarda un día más para poder
// diagnosticar un "no me llegó" de ayer.
passwordResetSchema.index({ expiraEn: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

passwordResetSchema.statics.hashear = function (valor) {
  return crypto.createHash('sha256').update(String(valor)).digest('hex');
};

// 48 bytes al azar: el enlace se usa sin sesión, así que no hay otra cosa que identifique a
// quien lo abre. Corto, se adivinaría.
passwordResetSchema.statics.nuevoToken = function () {
  return crypto.randomBytes(48).toString('base64url');
};

passwordResetSchema.methods.estaVivo = function (ahora = new Date()) {
  return !this.usadoEn && this.expiraEn > ahora;
};

module.exports = mongoose.model('PasswordReset', passwordResetSchema);
