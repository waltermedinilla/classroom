// ¿Olvidaste tu contraseña? — /olvide. Ver specs/olvide-contrasena.spec.md.
//
// Todo sin sesión. La lógica vive en services/olvideContrasena.js; acá solo se traduce a HTTP,
// se audita y se le pone el límite por IP a la búsqueda por DNI (contra quien quiera recorrer
// DNIs para juntar nombres). Los límites por persona los pone el servicio.

const express   = require('express');
const rateLimit = require('express-rate-limit');

const olvide       = require('../services/olvideContrasena');
const { logAudit } = require('../middleware/audit');
const { logDeRuta } = require('../middleware/route-log');

const router = express.Router();

// Por IP a propósito, y holgado: la escuela entera sale por una sola IP, pero nadie restablece
// 60 contraseñas en 15 minutos. Lo que corta es a un script que recorre DNIs.
const buscarLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Demasiados intentos. Esperá 15 minutos.' },
});

const sinSesion = (req, res, next) => (res.locals.user ? res.redirect('/') : next());

// GET /olvide — la pantalla de los pasos 1 y 2.
router.get('/', sinSesion, (req, res) => {
  if (!olvide.disponible()) return res.redirect('/login');
  res.render('olvide', { minutos: olvide.MINUTOS_DE_ENLACE });
});

// POST /olvide/buscar {dni} — las cuentas de ese DNI, con el correo tapado.
router.post('/buscar', buscarLimiter, async (req, res) => {
  try {
    const r = await olvide.buscar(req.body?.dni);
    if (!r.ok) return res.status(r.status).json({ error: r.error });
    res.json({ cuentas: r.cuentas });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// POST /olvide/pedir {dni, i, correoNuevo?, correoNuevo2?} — manda el enlace.
router.post('/pedir', buscarLimiter, async (req, res) => {
  try {
    const b = req.body || {};
    const r = await olvide.pedir({ dni: b.dni, i: b.i, correoNuevo: b.correoNuevo || '', correoNuevo2: b.correoNuevo ? (b.correoNuevo2 ?? '') : null });
    if (!r.ok) return res.status(r.status).json({ error: r.error, esperaSegundos: r.esperaSegundos });
    logAudit(req, 'auth.reset_pedido',
      [{ type: 'user', id: r.usuario._id, name: r.usuario.name }],
      { cambiaCorreo: r.cambiaCorreo },
      { schoolId: r.usuario.school || null },
    );
    res.json({ destino: r.destino, cambiaCorreo: r.cambiaCorreo, minutos: r.minutos, esperaSegundos: r.esperaSegundos });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// GET /olvide/nueva/:token — el formulario de la contraseña nueva. NO consume el enlace.
router.get('/nueva/:token', async (req, res) => {
  try {
    const r = await olvide.mirar(req.params.token);
    res.set('Referrer-Policy', 'no-referrer');
    res.render('olvide-nueva', { estado: r.estado, destino: r.destino || '', token: r.ok ? req.params.token : '', largo: olvide.LARGO_MINIMO });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).render('olvide-nueva', { estado: 'error', destino: '', token: '', largo: olvide.LARGO_MINIMO });
  }
});

// POST /olvide/nueva/:token {clave, clave2}
router.post('/nueva/:token', async (req, res) => {
  try {
    const r = await olvide.completar(req.params.token, req.body?.clave, req.body?.clave2);
    if (!r.ok) return res.status(r.status).json({ error: r.error, estado: r.estado || null });
    const target = [{ type: 'user', id: r.usuario._id, name: r.usuario.name }];
    const op = { schoolId: r.usuario.school || null };
    logAudit(req, 'auth.reset_hecho', target, {}, op);
    if (r.cambioCorreo) logAudit(req, 'auth.reset_correo_cambiado', target, { antes: r.correoAnterior, ahora: r.email }, op);
    res.json({ ok: true, email: r.email });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

module.exports = router;
