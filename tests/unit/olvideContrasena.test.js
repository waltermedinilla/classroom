// ¿Olvidaste tu contraseña? — specs/olvide-contrasena.spec.md.
//
// Toca Mongo (base aparte, classroom-test-olvide, se borra al terminar): lo que importa probar
// es lo que queda guardado — que el token no se guarde en claro, que sirva una sola vez, que el
// correo nuevo recién se guarde al usar el enlace, que se corten las sesiones.
//
// El envío se intercepta: se reemplaza `enviar` de services/canales antes de cargar el servicio,
// y así cada test ve exactamente qué correos salieron y a quién.

process.env.VERIF_EMAIL_PROVEEDOR = 'log';
process.env.APP_URL = 'https://escuela.prueba';

const test     = require('node:test');
const assert   = require('node:assert');
const fs       = require('fs');
const path     = require('path');
const mongoose = require('mongoose');

const canales = require('../../services/canales');
const enviados = [];
let fallarEnvio = false;
canales.enviar = async (canal, m) => {
  if (fallarEnvio) return { ok: false, id: null, error: 'smtp caído', proveedor: 'log' };
  enviados.push({ canal, ...m });
  return { ok: true, id: 'x' + enviados.length, error: null, proveedor: 'log' };
};

const User          = require('../../models/User');
const PasswordReset = require('../../models/PasswordReset');
const School        = require('../../models/School');
const olvide        = require('../../services/olvideContrasena');

const URI = process.env.MONGODB_TEST_URI_OLVIDE || 'mongodb://localhost:27017/classroom-test-olvide';
const leer = (f) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
const tokenDe = (correo) => {
  const m = [...enviados].reverse().find(e => e.destino === correo && /olvide\/nueva\//.test(e.texto));
  return m && m.texto.match(/olvide\/nueva\/([A-Za-z0-9_-]+)/)[1];
};

let escuela;
test.before(async () => { await mongoose.connect(URI); await mongoose.connection.dropDatabase(); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });
test.beforeEach(async () => {
  enviados.length = 0; fallarEnvio = false;
  await Promise.all([User.collection.deleteMany({}), PasswordReset.collection.deleteMany({}), School.collection.deleteMany({})]);
  escuela = await School.create({ name: 'Escuela San José' });
});
const crear = (extra = {}) => User.create({ name: 'SOROLLA, Natalia Violeta', email: 'natalia.sorolla@gmail.com',
  password: 'vieja-123', role: 'teacher', dni: '28456789', school: escuela._id, ...extra });

test('OL-01 · el correo se muestra tapado', () => {
  assert.strictEqual(olvide.tapar('natalia.sorolla@gmail.com'), 'na*****la@gmail.com');
  assert.strictEqual(olvide.tapar('ana@x.com'), 'a****a@x.com');
  assert.strictEqual(olvide.tapar('jo@x.com'), 'j****@x.com');
  assert.strictEqual(olvide.tapar(''), '');
  assert.strictEqual(olvide.primerNombre('SOROLLA, Natalia Violeta'), 'Natalia');
});

test('OL-02 · buscar: tapado, solo activas, para cualquier rol (también alumnos)', async () => {
  await crear();
  await crear({ email: 'alumno@x.com', dni: '45111222', role: 'student', name: 'PEREZ, Juan' });
  await crear({ email: 'baja@x.com', dni: '30111222', active: false });
  let r = await olvide.buscar('28.456.789');
  assert.ok(r.ok);
  assert.deepStrictEqual(r.cuentas[0].correo, 'na*****la@gmail.com');
  assert.strictEqual(r.cuentas[0].nombre, 'Natalia');
  assert.ok(!JSON.stringify(r).includes('natalia.sorolla@gmail.com'), 'el correo completo no viaja');
  assert.ok((await olvide.buscar('45111222')).ok, 'un alumno también puede');
  assert.strictEqual((await olvide.buscar('30111222')).status, 404, 'una cuenta dada de baja no');
  assert.strictEqual((await olvide.buscar('12')).status, 400);
});

test('OL-03 · pedir con el mismo correo: un enlace, token guardado solo como hash', async () => {
  const u = await crear();
  const r = await olvide.pedir({ dni: '28456789', i: 0 });
  assert.ok(r.ok, r.error);
  assert.strictEqual(r.destino, 'natalia.sorolla@gmail.com');
  assert.strictEqual(enviados.length, 1, 'sin cambio de correo no hay aviso aparte');
  const token = tokenDe('natalia.sorolla@gmail.com');
  assert.ok(token && token.length >= 60);
  const p = await PasswordReset.findOne({ user: u._id }).lean();
  assert.notStrictEqual(p.tokenHash, token);
  assert.strictEqual(p.tokenHash, PasswordReset.hashear(token));
  assert.ok(!JSON.stringify(p).includes(token), 'el token no está en claro en la base');
  assert.ok(enviados[0].texto.includes('https://escuela.prueba/olvide/nueva/'), 'enlace absoluto con APP_URL');
});

test('OL-04 · completar: contraseña nueva, sesiones cortadas, un solo uso, aviso', async () => {
  const u = await crear();
  await olvide.pedir({ dni: '28456789', i: 0 });
  const token = tokenDe('natalia.sorolla@gmail.com');
  assert.strictEqual((await olvide.mirar(token)).estado, 'vivo');
  assert.strictEqual((await olvide.mirar(token)).estado, 'vivo', 'mirar no gasta el enlace');
  assert.strictEqual((await olvide.completar(token, 'corta', 'corta')).status, 400, 'mínimo 8');
  assert.strictEqual((await olvide.completar(token, 'nueva-clave-1', 'otra-clave-1')).status, 400, 'tienen que coincidir');
  const antes = Date.now();
  const r = await olvide.completar(token, 'nueva-clave-1', 'nueva-clave-1');
  assert.ok(r.ok, r.error);
  const fresco = await User.findById(u._id).select('+password');
  assert.ok(await fresco.comparePassword('nueva-clave-1'));
  assert.ok(!(await fresco.comparePassword('vieja-123')));
  assert.ok(fresco.sesionesDesde && fresco.sesionesDesde.getTime() >= antes - 1000, 'corta las sesiones');
  assert.ok(fresco.emailVerifiedAt, 'abrir el enlace verifica el correo');
  assert.strictEqual((await olvide.completar(token, 'otra-clave-2', 'otra-clave-2')).status, 410, 'segunda vez: no');
  assert.strictEqual((await olvide.mirar(token)).estado, 'vencido');
  assert.ok(enviados.some(e => e.asunto === 'Se cambió tu contraseña' && e.destino === 'natalia.sorolla@gmail.com'));
});

test('OL-05 · cambio de correo (D1 opción C): se guarda RECIÉN al usar el enlace, con avisos al anterior', async () => {
  const u = await crear();
  const r = await olvide.pedir({ dni: '28456789', i: 0, correoNuevo: 'Natalia.Nueva@Hotmail.com', correoNuevo2: 'natalia.nueva@hotmail.com' });
  assert.ok(r.ok, r.error);
  assert.strictEqual(r.destino, 'natalia.nueva@hotmail.com');
  assert.strictEqual((await User.findById(u._id)).email, 'natalia.sorolla@gmail.com', 'todavía no cambió');
  const aviso1 = enviados.find(e => e.destino === 'natalia.sorolla@gmail.com');
  assert.ok(aviso1 && /Pidieron cambiar/.test(aviso1.asunto), 'aviso al pedir');
  assert.ok(!aviso1.texto.includes('natalia.nueva@hotmail.com'), 'el aviso muestra el nuevo tapado');
  const token = tokenDe('natalia.nueva@hotmail.com');
  const c = await olvide.completar(token, 'nueva-clave-1', 'nueva-clave-1');
  assert.ok(c.ok && c.cambioCorreo);
  const fresco = await User.findById(u._id);
  assert.strictEqual(fresco.email, 'natalia.nueva@hotmail.com');
  assert.strictEqual(fresco.emailVerifiedVia, 'enlace');
  const aviso2 = enviados.filter(e => e.destino === 'natalia.sorolla@gmail.com').pop();
  assert.strictEqual(aviso2.asunto, 'Se cambió tu contraseña');
});

test('OL-06 · correo nuevo: que coincidan, que sea válido, que no sea de otro, y el protegido no cambia', async () => {
  await crear();
  await crear({ email: 'ocupado@x.com', dni: '30999888', name: 'OTRO, Uno' });
  assert.strictEqual((await olvide.pedir({ dni: '28456789', correoNuevo: 'a@b.com', correoNuevo2: 'c@b.com' })).status, 400);
  assert.strictEqual((await olvide.pedir({ dni: '28456789', correoNuevo: 'no-es-correo', correoNuevo2: 'no-es-correo' })).status, 400);
  assert.strictEqual((await olvide.pedir({ dni: '28456789', correoNuevo: 'OCUPADO@x.com', correoNuevo2: 'ocupado@x.com' })).status, 409);
  await crear({ email: olvide.CORREO_PROTEGIDO, dni: '20111222', role: 'superadmin', name: 'MEDINILLA, Walter' });
  const b = await olvide.buscar('20111222');
  assert.strictEqual(b.cuentas[0].puedeCambiarCorreo, false);
  assert.strictEqual((await olvide.pedir({ dni: '20111222', correoNuevo: 'atacante@x.com', correoNuevo2: 'atacante@x.com' })).status, 403);
  assert.strictEqual(enviados.length, 0);
});

test('OL-07 · límites: 60 s entre envíos, 5 por hora; pedir uno nuevo anula el anterior', async () => {
  const u = await crear();
  await olvide.pedir({ dni: '28456789' });
  const t1 = tokenDe('natalia.sorolla@gmail.com');
  const r = await olvide.pedir({ dni: '28456789' });
  assert.strictEqual(r.status, 429); assert.ok(r.esperaSegundos > 0);
  // Se corre el reloj de los pedidos hacia atrás para no esperar de verdad.
  await PasswordReset.updateMany({}, { $set: { enviadoEn: new Date(Date.now() - 2 * 60 * 1000) } });
  assert.ok((await olvide.pedir({ dni: '28456789' })).ok);
  assert.strictEqual((await olvide.mirar(t1)).estado, 'vencido', 'el primero quedó anulado');
  for (let i = 0; i < 3; i++) {
    await PasswordReset.updateMany({}, { $set: { enviadoEn: new Date(Date.now() - 2 * 60 * 1000) } });
    assert.ok((await olvide.pedir({ dni: '28456789' })).ok);
  }
  await PasswordReset.updateMany({}, { $set: { enviadoEn: new Date(Date.now() - 2 * 60 * 1000) } });
  const r6 = await olvide.pedir({ dni: '28456789' });
  assert.strictEqual(r6.status, 429, 'el sexto en la hora no');
  assert.strictEqual(await PasswordReset.countDocuments({ user: u._id, usadoEn: null }), 1, 'uno solo vivo');
});

test('OL-08 · vencido y envío caído', async () => {
  await crear();
  fallarEnvio = true;
  assert.strictEqual((await olvide.pedir({ dni: '28456789' })).status, 502);
  fallarEnvio = false;
  await PasswordReset.updateMany({}, { $set: { enviadoEn: new Date(Date.now() - 2 * 60 * 1000) } });
  assert.ok((await olvide.pedir({ dni: '28456789' })).ok, 'un envío caído no deja corriendo la espera');
  const t = tokenDe('natalia.sorolla@gmail.com');
  await PasswordReset.updateMany({}, { $set: { expiraEn: new Date(Date.now() - 1000) } });
  assert.strictEqual((await olvide.mirar(t)).estado, 'vencido');
  assert.strictEqual((await olvide.completar(t, 'nueva-clave-1', 'nueva-clave-1')).status, 410);
  assert.strictEqual((await olvide.mirar('basura')).estado, 'vencido');
});

test('OL-09 · el corte de sesiones en checkUser y la cuenta para el login', () => {
  const a = leer('middleware/auth.js');
  assert.match(a, /decoded\.iat < Math\.floor\(new Date\(res\.locals\.user\.sesionesDesde\)\.getTime\(\) \/ 1000\)/);
  const login = leer('views/login.ejs');
  assert.ok(login.includes('locals.olvideActivo') && login.includes('href="/olvide"'), 'el enlace solo con correo activo');
  const reg = leer('routes/auth.js');
  assert.ok(reg.includes('email: tapar(u.email)'), 'Regístrate muestra el correo tapado (D3)');
  const rutas = leer('routes/olvide.js');
  assert.ok(rutas.includes("router.get('/nueva/:token'") && rutas.includes('olvide.mirar('), 'el GET del enlace no consume');
  assert.ok(leer('server.js').includes("app.use('/olvide', require('./routes/olvide'))"));
});

test('OL-10 · el corte de sesiones funciona de verdad', async () => {
  const jwt = require('jsonwebtoken');
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'secreto-de-prueba';
  const { checkUser } = require('../../middleware/auth');
  const u = await crear();
  const viejo = jwt.sign({ userId: String(u._id), rol: 'teacher', iat: Math.floor(Date.now() / 1000) - 3600 }, process.env.JWT_SECRET);
  await User.updateOne({ _id: u._id }, { $set: { sesionesDesde: new Date() } });
  require('../../middleware/cache').invalidateUser(u._id);
  const correr = (token) => new Promise((resolve) => {
    const req = { cookies: { token } }; const borradas = [];
    const res = { locals: {}, clearCookie: (n) => borradas.push(n), cookie() {} };
    checkUser(req, res, () => resolve({ req, res, borradas }));
  });
  const r1 = await correr(viejo);
  assert.strictEqual(r1.res.locals.user, null, 'la sesión de antes del cambio queda afuera');
  assert.ok(r1.req.userMissing && r1.borradas.includes('token'));
  const nuevo = jwt.sign({ userId: String(u._id), rol: 'teacher' }, process.env.JWT_SECRET);
  const r2 = await correr(nuevo);
  assert.ok(r2.res.locals.user, 'una sesión nueva entra');
});
