const express = require('express');
const jwt    = require('jsonwebtoken');
const User   = require('../models/User');
const School = require('../models/School');
// DNI obligatorio en toda alta desde 2026-07-30 (ver services/dni.js).
const { normalizeDni } = require('../services/dni');
const { textoLoginDeshabilitada } = require('../services/avisoFusion');
// Automatrícula del alumno — TEMPORAL, ver la cabecera de services/selfEnroll.js.
const {
  AUTOMATRICULA_ACTIVA, cursosDisponibles, cursoElegible, automatricular,
} = require('../services/selfEnroll');
// Registro público CERRADO desde 2026-08-23: las cuentas las crea un administrador.
// Las dos puertas de alta de este archivo (/register y /register/invite/:token) quedan
// atadas a estos flags. Ver la cabecera de services/registroPublico.js.
const {
  REGISTRO_ABIERTO, INVITACION_ABIERTA, rechazarAlta, ROLES_AUTOREGISTRO,
} = require('../services/registroPublico');
// Ventana de mantenimiento: mientras el sistema está EN ESPERA se corta la puerta de
// entrada, pero el que ya está adentro sigue trabajando sin enterarse de nada
// (ver specs/mantenimiento-ventana.spec.md).
const { getPendingState, SYSTEM_OWNER_EMAIL } = require('../config/maintenance');
const { logDeRuta } = require('../middleware/route-log');
const rolesSvc = require('../services/roles');
const { invalidateUser } = require('../middleware/cache');
const { logAudit } = require('../middleware/audit');

const router = express.Router();

const PENDING_INGRESS_ERROR = 'El sistema entra en mantenimiento en unos minutos y no se '
  + 'admiten nuevos ingresos. Volvé a intentar más tarde.';

// Devuelve la espera en curso si este ingreso hay que rechazarlo, o null si puede pasar.
//
// El dueño SIEMPRE puede entrar: si se le vence la cookie durante una espera que él mismo
// programó, sin esta excepción quedaría afuera de su propio panel y sin forma de apagar el
// mantenimiento (el mismo agujero que se tapó el 2026-07-27 con el redirect a /login).
// Se chequea antes de validar la contraseña, pero no revela nada que el login no revele ya.
function ingresoBloqueado(email) {
  if (email && String(email).trim().toLowerCase() === SYSTEM_OWNER_EMAIL) return null;
  return getPendingState();
}

function rechazarIngreso(res) {
  // Igual que el middleware de mantenimiento de server.js: el 503 es una decisión nuestra
  // (ventana en espera), no una falla del servidor. La marca evita que el access log lo
  // cuente como error. Ver middleware/request-log.js.
  res.locals.mantenimiento = true;
  return res.status(503).json({ maintenance: true, pending: true, error: PENDING_INGRESS_ERROR });
}

const maxAge = 7 * 24 * 60 * 60 * 1000;
const cookieOpts = {
  httpOnly: true,
  maxAge,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production', // Funnel sirve HTTPS; necesario para secure cookies
};

// Crea un JWT firmado con el secreto del .env; expiración en 7 días
// Retorna el token string que se setea como cookie httpOnly
// `rol` (opcional) es el rol activo al momento de firmar (specs/roles-multiples.spec.md): checkUser
// lo compara con el usuario cacheado y, si no coincide, lo vuelve a leer de la base. Es lo que
// evita que el OTRO worker de PM2 siga mostrando el rol anterior hasta 45 s después de cambiar.
const createToken = (userId, rol = null) => {
  return jwt.sign(rol ? { userId, rol } : { userId }, process.env.JWT_SECRET, { expiresIn: '7d' });
};

// GET /login — muestra el formulario de login
// Si ya tiene sesión VÁLIDA (checkUser la verificó), redirige directo al inicio.
// Se chequea res.locals.user y no la cookie: una cookie con token vencido dispararía
// un bucle infinito /login → / → /login (el navegador muestra ERR_TOO_MANY_REDIRECTS).
router.get('/login', async (req, res) => {
  if (res.locals.user) return res.redirect('/');
  // Tema Navidad: gorrito también en el logo de la escuela (specs/navidad-gorritos-guirnalda.spec.md).
  const gorrito = await require('../services/temaActivo').navidadEnLogin();
  // Con una espera en curso el formulario se muestra igual, pero con el aviso arriba: que
  // no lo descubra recién después de tipear la contraseña.
  res.render('login', { maintenancePending: getPendingState(), olvideActivo: require('../services/olvideContrasena').disponible(), gorrito });
});

// GET /register — muestra el formulario de registro
// Pasa los roles disponibles excluyendo 'admin' (los admins solo los crea el superadmin)
router.get('/register', async (req, res) => {
  if (res.locals.user) return res.redirect('/');
  // Registro cerrado: al login, que es el único lugar al que esta persona puede ir. El
  // enlace ya no se pinta en ninguna vista, así que quien llega acá viene de un favorito
  // viejo o de una URL a mano — mandarlo al formulario de entrada es la respuesta útil.
  if (!REGISTRO_ABIERTO) return res.redirect('/login');
  res.render('register', {
    // La misma lista blanca que acepta el POST (services/registroPublico.js).
    roles: ROLES_AUTOREGISTRO,
    // Lista para el select de Curso que se despliega al elegir el rol Alumno. Con la
    // automatrícula apagada vuelve vacía y la vista no pinta el campo.
    cursos: await cursosDisponibles(),
  });
});

// POST /register — crea un nuevo usuario y abre sesión inmediatamente
// Body: { name, email, password, role, dni, divisionId? }
// Retorna: { user, materias } con 201, o error 400 si email duplicado / validación falla
router.post('/register', async (req, res) => {
  try {
    // Puerta cerrada: se contesta ANTES que el mantenimiento a propósito. El mantenimiento
    // es un "ahora no" (503, volvé más tarde) y esto es un "por acá no" (403, pedile la
    // cuenta al administrador). Si contestara 503, el que quedó afuera volvería a intentar.
    if (!REGISTRO_ABIERTO) return rechazarAlta(res);

    // Crear una cuenta es la forma más extrema de "querer entrar en este momento": si con
    // una espera en curso no se admiten logins, tampoco altas nuevas.
    if (getPendingState()) return rechazarIngreso(res);

    const { name, email, password, role, dni, divisionId } = req.body;
    // DNI obligatorio también acá: la regla es que nadie entra al sistema sin DNI, sin
    // importar por qué puerta (ver services/dni.js).
    const { value: dniValue, error: dniError } = normalizeDni(dni);
    if (dniError) return res.status(400).json({ error: dniError });
    // 'preceptor' NO está en la lista: desde que el rol administra alumnos (alta, edición
    // de datos, baja de cuentas) dejó de ser un rol que uno pueda auto-asignarse, igual
    // que 'admin'. Lo crea un administrador desde /admin/users/create, que es donde además
    // se le define qué cursos tiene a cargo.
    const userRole = ROLES_AUTOREGISTRO.includes(role) ? role : 'student';

    // ── Curso elegido por el alumno (TEMPORAL, ver services/selfEnroll.js) ──────────
    // Se resuelve ANTES de crear la cuenta porque de él sale la escuela, y la escuela es
    // la que define contra qué índice {school, dni} hay que chequear el DNI duplicado.
    let curso = null;
    if (userRole === 'student' && AUTOMATRICULA_ACTIVA) {
      curso = await cursoElegible(divisionId);
      if (!curso) {
        return res.status(400).json({ error: 'Elegí tu curso de la lista para poder ver tus materias.' });
      }
      // Sin este chequeo, una segunda cuenta con el mismo DNI se crearía igual (el índice
      // único la frenaría con un 11000 que habla del correo) o, peor, entraría al mismo
      // curso y sería exactamente el duplicado que detecta 'dni-duplicado-en-curso'.
      const yaExiste = await User.findOne({ school: curso.school, dni: dniValue }).select('name');
      if (yaExiste) {
        return res.status(409).json({
          error: 'Ya existe una cuenta con ese DNI en esta escuela. Si es tuya, iniciá sesión o ' +
                 'buscá tus datos de acceso con el DNI acá arriba.',
        });
      }
    }

    const user = await User.create({
      name, email, password, role: userRole, dni: dniValue,
      school: curso ? curso.school : null,
    });

    let materias = 0;
    if (curso) {
      // El actor de la auditoría es el propio alumno que se acaba de registrar. Se setea
      // a mano porque checkUser corrió antes de que la cuenta existiera y res.locals.user
      // está vacío: sin esto el evento quedaría sin actor ni escuela.
      res.locals.user = user;
      const r = await automatricular(req, user, curso._id, 'registro-automatricula');
      materias = r.materias || 0;
    }

    const token = createToken(user._id);
    res.cookie('token', token, cookieOpts);
    res.status(201).json({ user, materias });
  } catch (err) {
    // Error 11000 = índice único violado → email ya registrado
    if (err.code === 11000) {
      return res.status(400).json({ error: 'El correo electrónico ya está registrado' });
    }
    if (err.name === 'ValidationError') {
      const messages = Object.values(err.errors).map(e => e.message);
      return res.status(400).json({ error: messages.join(', ') });
    }
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// POST /login — autentica al usuario con email + contraseña
// Body: { email, password }
// Retorna: { user } con 200, o error 400/403 si credenciales inválidas o cuenta deshabilitada
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    // Mantenimiento en espera: no entra nadie nuevo (salvo el dueño). Los que ya tienen
    // sesión abierta no pasan por acá y siguen trabajando normalmente.
    if (ingresoBloqueado(email)) return rechazarIngreso(res);

    // Busca por email (insensible a mayúsculas por el índice lowercase del schema)
    const user = await User.findOne({ email });
    if (!user) {
      // Mensaje genérico para no revelar si el email existe o no
      return res.status(400).json({ error: 'Correo electrónico o contraseña inválidos' });
    }

    // Compara la contraseña enviada con el hash bcrypt almacenado
    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(400).json({ error: 'Correo electrónico o contraseña inválidos' });
    }

    // Cuenta deshabilitada: no puede iniciar sesión aunque las credenciales sean correctas.
    //
    // Si la deshabilitó una fusión de cuentas con el mismo DNI, se le dice con qué correo entrar
    // (enmascarado): es adonde va a ir el chico cuya cuenta del padrón se apagó, y "Contactá al
    // administrador" lo dejaba creyendo que perdió el acceso. Va DESPUÉS de comparar la
    // contraseña a propósito: con una incorrecta sigue el 400 genérico y no se revela nada.
    // Spec: specs/fusion-de-cuentas.spec.md, RN-17.
    if (user.active === false) {
      const conservada = user.mergedInto
        ? await User.findById(user.mergedInto).select('email active').lean()
        : null;
      return res.status(403).json({ error: textoLoginDeshabilitada(conservada) });
    }

    const token = createToken(user._id, user.role);
    res.cookie('token', token, cookieOpts);
    // Con varios roles entra con el último que usó (el que quedó en `role`) y se le avisa una vez
    // con cuál entró (specs/roles-multiples.spec.md, D5). La cookie la lee y la borra el
    // encabezado; no es de sesión ni lleva nada sensible.
    if (rolesSvc.tieneVariosRoles(user)) res.cookie('avisoRol', 'entraste', { maxAge: 5 * 60 * 1000, sameSite: 'lax' });
    res.json({ user });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// POST /cambiar-rol — la persona pasa a trabajar con otro de SUS roles (specs/roles-multiples.spec.md,
// D4). RN-2: solo uno propio. Se lee el usuario de la base (no del caché) para decidir con lo
// último que asignó el admin. Mientras se ve como otra persona, no: cambiaría el rol real de esa
// persona.
router.post('/cambiar-rol', async (req, res) => {
  try {
    if (!res.locals.user) return res.status(401).json({ error: 'Iniciá sesión.' });
    if (req.cookies.adminToken) return res.status(403).json({ error: 'No se puede cambiar de rol mientras ves la plataforma como otra persona.' });
    const yo = await User.findById(res.locals.user._id).select('role roles active name school');
    if (!yo || yo.active === false) return res.status(401).json({ error: 'Iniciá sesión.' });
    const rol = String((req.body && req.body.rol) || '');
    if (!rolesSvc.rolesDe(yo).includes(rol) || rol === 'superadmin') return res.status(403).json({ error: 'Ese rol no es tuyo.' });
    const antes = yo.role;
    if (rol !== antes) {
      await User.updateOne({ _id: yo._id, role: antes }, { $set: { role: rol } });
      invalidateUser(yo._id);
      res.locals.user = { ...res.locals.user, role: rol };
      logAudit(req, 'user.role_switch', [{ type: 'user', id: yo._id, name: yo.name }], { de: antes, a: rol }, { schoolId: yo.school || null });
    }
    res.cookie('token', createToken(yo._id, rol), cookieOpts);
    res.json({ ok: true, rol, destino: '/' });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// GET /register/invite/:token — muestra el formulario de registro vinculado a una escuela
// Si el token no existe en ninguna escuela → pantalla de enlace inválido
router.get('/register/invite/:token', async (req, res) => {
  if (res.locals.user) return res.redirect('/');
  // Invitación cerrada: la misma pantalla de "este enlace no sirve", con el texto que
  // corresponde. NO se busca la escuela ni se la nombra — un enlace que ya no da de alta
  // no tiene por qué seguir revelando a qué institución pertenece.
  if (!INVITACION_ABIERTA) {
    return res.render('invite-register', {
      school: null, token: req.params.token, roles: [], cerrado: true,
    });
  }
  try {
    const school = await School.findOne({ inviteToken: req.params.token });
    // Misma lista que valida el POST de abajo: 'preceptor' quedó fuera al pasar a ser un
    // rol con permisos de administración sobre alumnos.
    // Lista BLANCA compartida con el POST: con la lista negra de antes, cada rol nuevo
    // aparecía solo en el select (RN-02 de specs/secretaria-docentes-del-dia.spec.md).
    const roles = ROLES_AUTOREGISTRO;
    // school=null indica enlace inválido; la vista maneja ambos casos
    res.render('invite-register', { school: school || null, token: req.params.token, roles, cerrado: false });
  } catch (err) {
    res.render('invite-register', { school: null, token: req.params.token, roles: [], cerrado: false });
  }
});

// POST /register/invite/:token — crea el usuario y lo asocia a la escuela del enlace
// Body: { name, email, password, role, dni }
// Retorna: { user } 201 o error 400
router.post('/register/invite/:token', async (req, res) => {
  try {
    // Mismo criterio que /register: la puerta cerrada contesta primero. Acá pesa más
    // todavía, porque este alta dejaba elegir el rol —incluidos `directivo` y `soe`, que
    // abre el legajo psicopedagógico— a cualquiera que tuviera el enlace.
    if (!INVITACION_ABIERTA) return rechazarAlta(res);

    if (getPendingState()) return rechazarIngreso(res);

    const school = await School.findOne({ inviteToken: req.params.token });
    if (!school) return res.status(400).json({ error: 'El enlace no es válido o fue revocado.' });

    const { name, email, password, role, dni } = req.body;
    // Solo roles no privilegiados pueden auto-registrarse por invitación.
    // 'preceptor' salió de la lista: administra alumnos, así que lo crea un admin.
    const userRole = ROLES_AUTOREGISTRO.includes(role) ? role : 'student';

    const { value: dniValue, error: dniError } = normalizeDni(dni);
    if (dniError) return res.status(400).json({ error: dniError });

    // El DNI es único por escuela ({school, dni}). Acá SÍ se conoce la escuela (la del
    // enlace), así que se chequea antes para dar un mensaje claro en vez del 11000 crudo,
    // que hablaría del correo aunque el choque real sea el documento.
    const yaExiste = await User.findOne({ school: school._id, dni: dniValue }).select('name');
    if (yaExiste) {
      return res.status(409).json({
        error: 'Ya existe una cuenta con ese DNI en esta escuela. Si es tuya, iniciá sesión o pedí que te restablezcan la contraseña.',
      });
    }

    const user = await User.create({
      name, email, password, role: userRole, school: school._id, dni: dniValue,
    });
    const token = createToken(user._id);
    res.cookie('token', token, cookieOpts);
    res.status(201).json({ user });
  } catch (err) {
    if (err.code === 11000) return res.status(400).json({ error: 'El correo electrónico ya está registrado' });
    if (err.name === 'ValidationError') {
      return res.status(400).json({ error: Object.values(err.errors).map(e => e.message).join(', ') });
    }
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// GET /register/lookup?dni= — busca un usuario pre-registrado por DNI (sin autenticación)
// Devuelve nombre, email y DNI para que el usuario sepa cómo iniciar sesión.
// Solo usuarios activos; rate-limited por authLimiter en server.js (15 req / 15 min).
router.get('/register/lookup', async (req, res) => {
  const dni = String(Array.isArray(req.query.dni) ? req.query.dni[0] : (req.query.dni || '')).replace(/\D/g, '').trim();   // ?dni=1&dni=2 llega como lista
  if (dni.length < 6) {
    return res.status(400).json({ error: 'Ingresá un DNI válido (mínimo 6 dígitos)' });
  }
  try {
    const users = await User.find({ dni, active: true })
      .select('name email dni')
      .lean();
    if (!users.length) {
      return res.status(404).json({ error: 'No se encontró ningún usuario con ese DNI' });
    }
    // El correo va TAPADO (D3 de specs/olvide-contrasena.spec.md): quien solo sabe un DNI no
    // tiene por qué ver la dirección completa. Alcanza para que la persona reconozca la suya.
    const { tapar } = require('../services/olvideContrasena');
    res.json({ users: users.map(u => ({ ...u, email: tapar(u.email) })) });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// POST /logout — cierra la sesión borrando las cookies
// Limpia también adminToken por si estaba en modo suplantación
router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.clearCookie('adminToken');
  res.json({ message: 'Sesión cerrada' });
});

// GET /exit-impersonate — el admin vuelve a su propia sesión después de suplantar un usuario
// Mecanismo: adminToken guarda el JWT original del admin → se restaura como token principal
router.get('/exit-impersonate', (req, res) => {
  const adminToken = req.cookies.adminToken;
  if (!adminToken) return res.redirect('/');

  res.clearCookie('adminToken');
  try {
    // Verifica que el adminToken siga siendo válido (no expirado)
    jwt.verify(adminToken, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    // Restaura la sesión del admin original
    res.cookie('token', adminToken, cookieOpts);
  } catch {
    // Si el adminToken expiró, cierra sesión completamente
    res.clearCookie('token');
  }
  // A la raíz, no a /admin: quien suplanta puede ser admin O superadmin, y mandar a todos
  // a /admin dejaba al superadmin en el panel de administración — con las solapas de admin
  // y sin las suyas — como si al volver hubiera cambiado de rol. `GET /` ya reparte por rol
  // (ver server.js): superadmin → /superadmin, admin → /admin. Si el adminToken venció, no
  // queda sesión y la misma ruta lo manda a /login.
  res.redirect('/');
});

module.exports = router;
