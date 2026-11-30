const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { userCache } = require('./cache');
// "Entró a la plataforma ese día" para el panel de la Secretaria (ver el uso, más abajo).
const { debeRegistrarIngreso, registrarIngreso } = require('../services/ingresoDiario');
const logger = require('../config/logger');

// Busca un usuario en cache (TTL 5 min); si no está, consulta MongoDB y lo guarda.
// .lean() + copia superficial en el caller: evita compartir un documento Mongoose
// mutable entre requests concurrentes que reusen la misma entrada de cache.
async function getCachedUser(userId) {
  let user = userCache.get(userId);
  if (!user) {
    user = await User.findById(userId).select('-password').lean();
    if (user) userCache.set(userId, user);
  }
  return user ? { ...user } : null;
}

// requireAuth — guarda de ruta: solo pasa si hay un JWT válido en la cookie "token"
// Si falla, redirige a /login. Setea req.userId con el ID del usuario decodificado.
const requireAuth = (req, res, next) => {
  // checkUser ya pudo haber detectado usuario deshabilitado y setear este flag
  if (req.userDisabled) return res.redirect('/login');

  // Usuario borrado de la base con la cookie todavía viva. El JWT sigue siendo VÁLIDO
  // —firma correcta y sin vencer— así que la verificación de más abajo lo dejaría pasar y
  // la ruta correría con `res.locals.user` en null. Eso tiraba 500 en producción el
  // 2026-08-11 (`GET /courses` → views/dashboard.ejs:32, "Cannot read properties of null").
  //
  // El chequeo va acá y no en el `try`: el problema no es el token sino que la persona
  // detrás ya no existe, y eso solo lo sabe checkUser, que corre antes y consultó la base.
  if (req.userMissing) return res.redirect('/login');

  const token = req.cookies.token;
  if (!token) return res.redirect('/login');

  try {
    // Verifica firma y expiración del JWT; lanza si es inválido
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    req.userId = decoded.userId; // Disponible en todas las rutas protegidas
    next();
  } catch (err) {
    // Token expirado o manipulado: limpia la cookie y redirige
    res.clearCookie('token');
    return res.redirect('/login');
  }
};

// checkUser — middleware global (montado en '*' en server.js)
// No bloquea rutas: solo intenta hidratar res.locals.user y res.locals.impersonating
// Resultado: res.locals.user = doc User sin password, o null si no hay sesión válida
const checkUser = async (req, res, next) => {
  const token      = req.cookies.token;      // Token del usuario activo (o suplantado)
  const adminToken = req.cookies.adminToken; // Token del admin original durante suplantación

  if (!token) {
    // Sin sesión: pone null para que las vistas EJS no fallen al leer res.locals.user
    res.locals.user         = null;
    res.locals.impersonating = null;
    return next();
  }

  try {
    // Decodifica el token principal para obtener el userId
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });

    // Busca el usuario (cache TTL 5 min primero, luego BD); excluye el password por seguridad
    res.locals.user = await getCachedUser(decoded.userId);

    // Roles múltiples (specs/roles-multiples.spec.md): el token dice con qué rol se firmó. Si el
    // usuario cacheado tiene otro, es que cambió de rol y este worker de PM2 todavía tiene el
    // viejo: se lo vuelve a leer de la base. Si la base también dice otro (un admin le cambió
    // los roles), manda la base.
    if (res.locals.user && decoded.rol && res.locals.user.role !== decoded.rol) {
      userCache.delete(String(decoded.userId));
      res.locals.user = await getCachedUser(decoded.userId);
      // Sigue sin coincidir: lo cambió un admin. Se firma de nuevo con el rol de la base, para
      // no volver a leerla en cada pedido.
      if (res.locals.user && res.locals.user.role !== decoded.rol) {
        res.cookie('token', jwt.sign({ userId: decoded.userId, rol: res.locals.user.role }, process.env.JWT_SECRET, { expiresIn: '7d' }), {
          httpOnly: true, maxAge: 7 * 24 * 60 * 60 * 1000, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
        });
      }
    }

    // El token es válido pero el usuario YA NO ESTÁ en la base: cuenta borrada mientras la
    // cookie seguía viva (duran 7 días, ver cookieOpts en routes/auth.js). Se limpia la
    // sesión y se marca el flag que lee requireAuth, igual que con la cuenta deshabilitada.
    //
    // ⚠️ Esto cubre el caso "la consulta respondió y no hay usuario". Si la consulta FALLA
    // (Mongo caído), getCachedUser lanza y cae en el catch de abajo, que deja el usuario en
    // null SIN marcar el flag — a propósito: ante un problema de base no hay que desloguear
    // a toda la escuela ni borrarle la cookie a nadie. Para ese camino la red de seguridad
    // son las guardas de las vistas, que ya no asumen que `user` exista.
    if (!res.locals.user) {
      res.clearCookie('token');
      res.clearCookie('adminToken');
      res.locals.impersonating = null;
      req.userMissing = true;
      return next();
    }

    // Sesión cortada (specs/olvide-contrasena.spec.md, R5): la cookie se firmó antes de que la
    // persona restableciera su contraseña. `iat` está en segundos; una cookie firmada en el
    // mismo segundo que el corte sigue valiendo, que es la del propio restablecimiento.
    if (res.locals.user.sesionesDesde && decoded.iat
        && decoded.iat < Math.floor(new Date(res.locals.user.sesionesDesde).getTime() / 1000)) {
      res.clearCookie('token');
      res.clearCookie('adminToken');
      res.locals.user          = null;
      res.locals.impersonating = null;
      req.userMissing          = true;   // requireAuth lo manda a /login
      return next();
    }

    // Actualiza lastSeen como máximo cada 1 minuto (fire-and-forget, no bloquea la respuesta).
    // Throttle corto a propósito: el monitor de superadmin usa lastSeen para "conectados
    // ahora" (ventana de 2 min) — con un throttle de 5 min ese número quedaba desactualizado.
    // Sin guarda de null: la rama de arriba ya salió con `return` si el usuario no existe.
    //
    // Esa MISMA escritura decide cuándo se registra el ingreso del día (IngresoDiario, D3 de
    // specs/secretaria-docentes-del-dia.spec.md): solo si modificó el documento, es decir como
    // mucho una vez por minuto por persona. Sigue sin bloquear nada: todo va en el .then().
    const oneMinAgo = new Date(Date.now() - 60 * 1000);
    const ahora = new Date();
    const usuarioIngreso = res.locals.user;
    const suplantando = !!adminToken;
    User.updateOne(
      { _id: decoded.userId, $or: [{ lastSeen: { $lt: oneMinAgo } }, { lastSeen: null }] },
      { $set: { lastSeen: ahora } }
    ).then(r => {
      if (r && r.modifiedCount === 1 && debeRegistrarIngreso({
        role: usuarioIngreso.role, active: usuarioIngreso.active, suplantando,
      })) {
        registrarIngreso(usuarioIngreso, ahora, logger);
      }
    }).catch(() => {});

    // Si la cuenta está deshabilitada: borra ambas cookies y marca req.userDisabled
    // requireAuth revisa este flag antes de verificar el JWT
    if (res.locals.user.active === false) {
      res.clearCookie('token');
      res.clearCookie('adminToken');
      res.locals.user         = null;
      res.locals.impersonating = null;
      req.userDisabled        = true;
      return next();
    }

    // Si hay adminToken, el admin está suplantando a otro usuario
    // adminToken guarda el JWT del admin original; se usa para volver con /exit-impersonate
    if (adminToken) {
      try {
        const adminDecoded = jwt.verify(adminToken, process.env.JWT_SECRET);
        res.locals.impersonating = await getCachedUser(adminDecoded.userId);
      } catch {
        // adminToken inválido o expirado: lo ignoramos sin romper la sesión
        res.locals.impersonating = null;
      }
    } else {
      res.locals.impersonating = null;
    }
  } catch (err) {
    // Token principal inválido: limpia el estado (no redirige, eso lo hace requireAuth)
    res.locals.user         = null;
    res.locals.impersonating = null;
  }

  next();
};

module.exports = { requireAuth, checkUser };
