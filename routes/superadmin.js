const express = require('express');
const multer  = require('multer');
const XLSX    = require('xlsx');
// Catálogo de módulos opcionales por escuela; los prende el superadmin desde /schools/:id/edit.
const { MODULOS } = require('../config/modulos');
const os       = require('os');
const fs       = require('fs');
const path     = require('path');
const mongoose = require('mongoose');
// Almacenamiento del monitor. El escaneo de carpetas viene cacheado desde el servicio.
const { getDiskStats } = require('../services/diskStats');
const { normalizeDni } = require('../services/dni');
const School  = require('../models/School');
const User    = require('../models/User');
const Course  = require('../models/Course');
const Division   = require('../models/Division');
const Subject    = require('../models/Subject');
const Suggestion = require('../models/Suggestion');
const THEMES     = require('../config/themes');
const { getNetworkStats } = require('../config/network');
const RateLimitSample = require('../models/RateLimitSample');
const {
  rangoValido, configDeRango, agregarSerie, resumirMuestras,
} = require('../services/rateLimitStats');
// Guardián del Funnel. `agregarSerie` se renombra porque el del rate limit ya ocupa el
// nombre y son dos series distintas.
const {
  parsearLinea: parsearLineaFunnel,
  resumir: resumirFunnel,
  agregarSerie: agregarSerieFunnel,
  CONFIG_DEFAULT: FUNNEL_CONFIG,
} = require('../services/funnelGuard');
const { requireAuth }      = require('../middleware/auth');
const { requireSuperAdmin } = require('../middleware/superadmin');
const { invalidateUser, invalidateSchool } = require('../middleware/cache');
const { logAudit } = require('../middleware/audit');
const { hilo, esperaAlEquipo, ultimoDelEquipo } = require('../services/suggestionThread');
const { logDeRuta } = require('../middleware/route-log');
// Guarda de forma del :id. Sin ella un id que no es ObjectId sale como 500 en vez de 404
// (o deja el request colgado, en los handlers sin try/catch). Ver middleware/objectId.js.
const { idMalo } = require('../middleware/objectId');
const { conErroresDeSubida } = require('../middleware/upload-errors');

// Multer en memoria para importación Excel (no necesita guardarse en disco)
// El tope va en una constante para que el número del límite y el del mensaje de error no
// puedan separarse: conErroresDeSubida lo nombra en la respuesta.
const XLS_MAX_MB = 15;
const xlsUpload = multer({
  storage: multer.memoryStorage(),
  limits:  { fileSize: XLS_MAX_MB * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = /\.(xls|xlsx)$/i.test(file.originalname);
    ok ? cb(null, true) : cb(new Error('Solo archivos .xls o .xlsx'));
  },
});
// Ídem routes/admin.js: sin el envoltorio, un archivo del formato equivocado o pasado de
// tamaño salía como 500. Ver middleware/upload-errors.js.
const subirExcel = conErroresDeSubida(xlsUpload.single('file'), { maxMb: XLS_MAX_MB, queEs: 'El Excel' });

const router = express.Router();
// Todos los endpoints requieren login Y rol superadmin (sin filtro de escuela)
router.use(requireAuth, requireSuperAdmin);

/* ─── Dashboard ─── */
// GET /superadmin — Estadísticas globales de la plataforma (todas las escuelas)
// Retorna conteos totales + lista de escuelas con sus propios conteos de usuarios y cursos
router.get('/', async (req, res) => {
  try {
    const [schoolCount, userCount, courseCount] = await Promise.all([
      School.countDocuments(),
      User.countDocuments(),
      Course.countDocuments(),
    ]);
    const schools = await School.find().sort({ name: 1 });

    // Para cada escuela: cuenta usuarios y cursos asociados (en paralelo)
    const schoolsWithStats = await Promise.all(
      schools.map(async (s) => {
        const [users, courses] = await Promise.all([
          User.countDocuments({ school: s._id }),
          Course.countDocuments({ school: s._id }),
        ]);
        return { ...s.toObject(), userCount: users, courseCount: courses };
      })
    );
    res.render('superadmin/dashboard', { schoolCount, userCount, courseCount, schools: schoolsWithStats });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).send('Error del servidor');
  }
});

/* ─── Schools ─── */
// GET /superadmin/schools — Lista todas las escuelas con conteo de usuarios y cursos
router.get('/schools', async (req, res) => {
  try {
    const { search } = req.query;
    const filter = search ? { name: { $regex: search, $options: 'i' } } : {};
    const schools = await School.find(filter).sort({ name: 1 });
    const schoolsWithStats = await Promise.all(
      schools.map(async (s) => {
        const [users, courses] = await Promise.all([
          User.countDocuments({ school: s._id }),
          Course.countDocuments({ school: s._id }),
        ]);
        return { ...s.toObject(), userCount: users, courseCount: courses };
      })
    );
    // Relojes de control de personal de todas las escuelas y los desconocidos (specs/control-personal-zkteco.spec.md).
    const R = require('../services/reloj');
    const relojes = (await require('../models/Reloj').find({ activo: true }).populate('school', 'name').sort({ ultimoContacto: -1 }).lean())
      .map(r => ({ ...r, claveHash: undefined, sinContacto: R.sinContacto(r.ultimoContacto), desfase: R.desfaseTexto(r.desfaseSeg) }));
    const hoyR = R.ahoraLocal().slice(0, 10);
    const porReloj = relojes.length ? Object.fromEntries((await require('../models/FichadaReloj').aggregate([
      { $match: { fecha: hoyR, reloj: { $in: relojes.map(r => r._id) } } }, { $group: { _id: '$reloj', n: { $sum: 1 } } },
    ])).map(x => [String(x._id), x.n])) : {};
    const relojesDesconocidos = await require('../models/RelojIntento').find({}).sort({ ultimo: -1 }).limit(5).lean();
    res.render('superadmin/schools', { schools: schoolsWithStats, search: search || '', relojes, porReloj, relojesDesconocidos });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).send('Error del servidor');
  }
});

router.get('/schools/create', (req, res) => {
  res.render('superadmin/school-form', { school: null });
});

// POST /superadmin/schools/create — Crea una nueva escuela
// El slug se genera automáticamente por el hook pre-validate del model School
router.post('/schools/create', async (req, res) => {
  try {
    const { name, description, color } = req.body;
    const school = await School.create({ name, description, color });

    logAudit(req, 'school.create',
      [{ type: 'school', id: school._id, name: school.name }],
      {},
      { schoolId: school._id },
    );

    res.status(201).json({ school });
  } catch (err) {
    if (err.code === 11000) return res.status(400).json({ error: 'Ya existe una escuela con ese nombre' });
    if (err.name === 'ValidationError') {
      return res.status(400).json({ error: Object.values(err.errors).map(e => e.message).join(', ') });
    }
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// GET /superadmin/schools/:id — Perfil completo de una escuela: stats, usuarios, cursos, materias
// Carga todos los datos de una vez; los tabs se muestran/ocultan en el cliente
router.get('/schools/:id', async (req, res) => {
  if (idMalo(req, res, 'Escuela no encontrada')) return;
  try {
    const school = await School.findById(req.params.id);
    if (!school) return res.status(404).send('Escuela no encontrada');

    const [users, courses, subjects] = await Promise.all([
      User.find({ school: school._id }).sort({ createdAt: -1 }),
      Course.find({ school: school._id }).populate('owner', 'name email').populate('division', 'name').sort({ name: 1 }),
      Subject.find({ school: school._id }).sort({ name: 1 }),
    ]);

    // Conteo de usuarios por rol para las tarjetas de resumen
    const ROLES = ['admin', 'directivo', 'jefetaller', 'teacher', 'preceptor','jefe','soe', 'secretaria', 'celador', 'student'];
    const roleCounts = {};
    ROLES.forEach(r => { roleCounts[r] = 0; });
    users.forEach(u => { if (roleCounts[u.role] !== undefined) roleCounts[u.role]++; });

    // baseUrl se pasa a la vista para construir la URL del enlace de invitación
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    res.render('superadmin/school-profile', { school, users, courses, subjects, roleCounts, baseUrl });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).send('Error del servidor');
  }
});

router.get('/schools/:id/edit', async (req, res) => {
  if (idMalo(req, res, 'Escuela no encontrada')) return;
  const school = await School.findById(req.params.id);
  if (!school) return res.status(404).send('Escuela no encontrada');

  // Los módulos de dos ejes (config/modulos.js, alcance 'escuela+persona') necesitan además la
  // lista de personas elegibles. Hoy el único es `transmision` y sus personas son quienes dan
  // clase, así que se traen los docentes de ESTA escuela.
  //
  // Se consulta solo si hace falta: una instalación sin módulos de dos ejes no paga la query.
  const necesitaPersonas = MODULOS.some(m => m.alcance === 'escuela+persona');
  const docentes = necesitaPersonas
    ? await User.find({ school: school._id, ...require('../services/roles').conRol('teacher') })
        .select('name email').sort({ name: 1 }).lean()
    : [];

  res.render('superadmin/school-form', { school, MODULOS, docentes });
});

router.post('/schools/:id/edit', async (req, res) => {
  if (idMalo(req, res, 'Escuela no encontrada')) return;
  try {
    const { name, description, color } = req.body;

    // Módulos opcionales (config/modulos.js). Se arma la actualización a mano en vez de pasar
    // req.body.modules crudo: así una llave inventada en el request no puede escribir nada en
    // School.modules, y el catálogo sigue siendo el único lugar que decide qué existe.
    // Solo se pisa lo que vino. Un request que trae únicamente `modules` —prender o apagar un
    // módulo sin abrir el formulario entero— no puede vaciar el nombre de la escuela de paso.
    const cambios = {};
    if (name        !== undefined) cambios.name        = name;
    if (description !== undefined) cambios.description = description;
    if (color       !== undefined) cambios.color       = color;

    const modulosPedidos = req.body.modules;
    if (modulosPedidos && typeof modulosPedidos === 'object') {
      for (const m of MODULOS) {
        if (!(m.id in modulosPedidos)) continue;
        const pedido = modulosPedidos[m.id] || {};
        cambios[`modules.${m.id}.enabled`] = pedido.enabled === true;

        // Opciones del módulo (config/modulos.js, `opciones`): solo las del catálogo.
        for (const o of m.opciones || []) {
          if (o.id in pedido) cambios[`modules.${m.id}.${o.id}`] = pedido[o.id] === true;
        }

        // Segundo eje: a qué personas. Solo para los módulos que lo declaran — un `personas`
        // que llegue para un módulo de un eje se ignora, igual que se ignora una llave
        // inventada. El catálogo sigue siendo lo único que decide qué existe.
        if (m.alcance !== 'escuela+persona') continue;

        cambios[`modules.${m.id}.alcance`] = pedido.alcance === 'todos' ? 'todos' : 'lista';

        // ⚠️ Las personas se VALIDAN contra los usuarios de esta escuela, no se guardan como
        // vinieron. Sin esto, un request armado a mano podría habilitar a cualquier usuario
        // del sistema —de otra escuela incluida— para transmitir en ésta.
        const pedidas = Array.isArray(pedido.personas) ? pedido.personas : [];
        if (pedidas.length) {
          const validas = await User.find({
            _id:    { $in: pedidas.filter(id => mongoose.isValidObjectId(id)) },
            school: req.params.id,
            role:   'teacher',
          }).select('_id').lean();
          cambios[`modules.${m.id}.personas`] = validas.map(u => u._id);
        } else {
          cambios[`modules.${m.id}.personas`] = [];
        }
      }
    }

    const school = await School.findByIdAndUpdate(
      req.params.id, cambios,
      { new: true, runValidators: true }
    );
    if (!school) return res.status(404).json({ error: 'Escuela no encontrada' });
    // ⚠️ Solo limpia el cache de ESTE worker. Con 2 workers de PM2, el otro sigue con el doc
    // viejo hasta 45s (middleware/cache.js). Por eso la pantalla lo avisa: prender un módulo
    // y no verlo al instante es lo esperado, no un bug.
    invalidateSchool(req.params.id);

    logAudit(req, 'school.edit',
      [{ type: 'school', id: school._id, name: school.name }],
      {},
      { schoolId: school._id },
    );

    res.json({ school });
  } catch (err) {
    if (err.code === 11000) return res.status(400).json({ error: 'Ya existe una escuela con ese nombre' });
    if (err.name === 'ValidationError') {
      return res.status(400).json({ error: Object.values(err.errors).map(e => e.message).join(', ') });
    }
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

router.post('/schools/:id/delete', async (req, res) => {
  if (idMalo(req, res, 'Escuela no encontrada')) return;
  try {
    // Snapshot ANTES del delete para que el evento sea legible aunque la escuela ya no exista.
    const snap = await School.findById(req.params.id).select('name').lean();
    await School.findByIdAndDelete(req.params.id);
    invalidateSchool(req.params.id);

    logAudit(req, 'school.delete',
      [{ type: 'school', id: req.params.id, name: snap?.name || '' }],
      {},
      // school:null porque la escuela ya no existe — solo el superadmin lo verá
    );

    res.json({ ok: true });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// POST /superadmin/schools/:id/invite — genera o regenera el token de invitación de la escuela
// Cualquier token previo queda inválido automáticamente al sobreescribirse
// Retorna { inviteUrl } con la URL completa lista para compartir
router.post('/schools/:id/invite', async (req, res) => {
  if (idMalo(req, res, 'Escuela no encontrada')) return;
  try {
    const crypto = require('crypto');
    const school = await School.findById(req.params.id);
    if (!school) return res.status(404).json({ error: 'Escuela no encontrada' });
    school.inviteToken = crypto.randomBytes(24).toString('hex'); // 48 hex chars
    await school.save();
    const inviteUrl = `${req.protocol}://${req.get('host')}/register/invite/${school.inviteToken}`;

    logAudit(req, 'school.invite_generate',
      [{ type: 'school', id: school._id, name: school.name }],
      {},
      { schoolId: school._id },
    );

    res.json({ inviteUrl });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// POST /superadmin/schools/:id/revoke-invite — elimina el token (el enlace queda inválido)
// Los usuarios que intenten usar el enlace antiguo verán pantalla de error
router.post('/schools/:id/revoke-invite', async (req, res) => {
  if (idMalo(req, res, 'Escuela no encontrada')) return;
  try {
    const school = await School.findById(req.params.id);
    if (!school) return res.status(404).json({ error: 'Escuela no encontrada' });
    // $unset y no `= null`: el índice único de inviteToken es sparse, y sparse solo saltea
    // el campo AUSENTE. Dejarlo en null volvía a ocupar el casillero del índice, y la
    // siguiente escuela sin enlace chocaba contra esta. Ver el comentario del campo en
    // models/School.js. Smoke: superadmin-enlace-de-invitacion-va-y-viene.
    school.inviteToken = undefined;
    await school.save();

    logAudit(req, 'school.invite_revoke',
      [{ type: 'school', id: school._id, name: school.name }],
      {},
      { schoolId: school._id },
    );

    res.json({ ok: true });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

/* ─── Users ─── */
// POST /superadmin/users/create — Crea un usuario con cualquier rol y escuela (incluido superadmin)
// El alta se hace desde el modal embebido en views/superadmin/users.ejs (no hay página aparte).
router.post('/users/create', async (req, res) => {
  try {
    const { name, email, password, role, school, dni } = req.body;
    // DNI obligatorio en toda alta desde 2026-07-30 (ver services/dni.js). Vale también
    // para el superadmin: si el alta desde acá pudiera saltearlo, la regla no sería tal.
    const { value: dniValue, error: dniError } = normalizeDni(dni);
    if (dniError) return res.status(400).json({ error: dniError });

    const user = await User.create({
      name, email, password, role, school: school || null, dni: dniValue,
    });

    logAudit(req, 'user.create',
      [{ type: 'user', id: user._id, name: user.name }],
      { rol: user.role, ...(user.email ? { email: user.email } : {}) },
      { schoolId: user.school || null },
    );

    res.status(201).json({ user });
  } catch (err) {
    if (err.code === 11000) return res.status(400).json({ error: 'El correo ya está registrado' });
    if (err.name === 'ValidationError') {
      return res.status(400).json({ error: Object.values(err.errors).map(e => e.message).join(', ') });
    }
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// GET /superadmin/users — Lista paginada de TODOS los usuarios con filtros avanzados
// Query: ?role=teacher&search=Juan&schoolId=none&active=true&page=2&limit=25
// schoolId=none → busca usuarios sin escuela (filter.school = null)
// schoolId=<ObjectId> → busca usuarios de esa escuela
// Retorna a la vista: users, schools, total, page, pages, limit, currentRole, search, currentSchool, currentActive
router.get('/users', async (req, res) => {
  try {
    const { role, search, schoolId, active, page = '1', limit: limitQ = '25' } = req.query;
    const filter = {};

    // Con varios roles, el filtro encuentra a la persona por cualquiera de los suyos.
    if (role)             filter.$and   = [require('../services/roles').conRol(String(role))];
    // schoolId="none" significa "sin escuela asignada"; pasarlo como string a Mongo causaría un cast error
    if (schoolId === 'none') filter.school = null;
    else if (schoolId)   filter.school   = schoolId;
    if (active === 'true')  filter.active = true;
    else if (active === 'false') filter.active = false;
    if (search) filter.$or = [
      { name:  { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } },
    ];

    // Limita los valores de paginación a opciones válidas (evita queries con limit arbitrario)
    const pageNum  = Math.max(1, parseInt(page) || 1);
    const limitNum = [10, 25, 50, 100].includes(parseInt(limitQ)) ? parseInt(limitQ) : 25;
    const skip     = (pageNum - 1) * limitNum;

    const [users, total, schools] = await Promise.all([
      User.find(filter).populate('school', 'name color').sort({ createdAt: -1 }).skip(skip).limit(limitNum),
      User.countDocuments(filter), // Total sin paginar (para calcular páginas)
      School.find().sort({ name: 1 }).select('_id name'), // Para el filtro de escuela en la vista
    ]);

    // Contadores para la columna "Nov·Act·Msg" (bulk, no una query por usuario)
    const { getUserActivityStats } = require('../services/userActivityStats');
    const activityStats = await getUserActivityStats(users.map(u => u._id));

    const pages = Math.ceil(total / limitNum) || 1; // Al menos 1 página aunque no haya resultados

    res.render('superadmin/users', {
      users, schools, total, activityStats,
      currentRole:   role     || '',
      search:        search   || '',
      currentSchool: schoolId || '',
      currentActive: active   || '',
      page: pageNum,
      pages,
      limit: limitNum,
    });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).send('Error del servidor');
  }
});

/* ─── Bulk actions ─── */

// Resuelve la escuela destino de las dos rutas que reasignan usuarios (en lote y de a uno).
// Devuelve su nombre —que es lo que necesita el log— o `null` si ese id no es ninguna
// escuela, incluido el id mal formado (que sin el chequeo previo saldría como 500 por el
// CastError; `idMalo` cubre los :id de la URL, no los del body).
//
// Las dos rutas buscaban la escuela DESPUÉS de escribir y solo para ponerle nombre al log,
// así que un schoolId inexistente pasaba igual y dejaba a los usuarios apuntando a la nada.
// No rompe el día que se hace —Mongoose descarta la referencia al popular— pero es la misma
// clase de referencia colgada que en agosto tiró abajo /admin/courses con un 500, meses
// después y en una pantalla que no tenía nada que ver.
//
// schoolId vacío es OTRA cosa y sigue siendo válido: significa "sacarles la escuela".
async function escuelaDestino(schoolId) {
  if (!schoolId) return 'sin escuela';
  if (!mongoose.isValidObjectId(schoolId)) return null;
  const s = await School.findById(schoolId).select('name').lean();
  return s ? s.name : null;
}

// POST /superadmin/users/bulk-school — Asigna una escuela a múltiples usuarios a la vez
// Body: { userIds: string[], schoolId: string | "" }
// schoolId="" → desasigna la escuela (school = null)
router.post('/users/bulk-school', async (req, res) => {
  try {
    const { userIds, schoolId } = req.body;
    if (!Array.isArray(userIds) || !userIds.length)
      return res.status(400).json({ error: 'No se especificaron usuarios' });

    const destName = await escuelaDestino(schoolId);
    if (destName === null) return res.status(404).json({ error: 'Escuela no encontrada' });

    await User.updateMany({ _id: { $in: userIds } }, { school: schoolId || null });
    userIds.forEach(invalidateUser);
    logAudit(req, 'user.bulk_school', [],
      { usuarios: userIds.length, destino: destName },
      { schoolId: schoolId || null },
    );

    res.json({ ok: true, updated: userIds.length });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// POST /superadmin/users/bulk-role — Cambia el rol de múltiples usuarios a la vez
// Body: { userIds: string[], role: string }
// Protección: excluye el propio userId del superadmin para que no pueda cambiarse el rol a sí mismo
router.post('/users/bulk-role', async (req, res) => {
  try {
    const { userIds, role } = req.body;
    if (!Array.isArray(userIds) || !userIds.length)
      return res.status(400).json({ error: 'No se especificaron usuarios' });
    if (!role) return res.status(400).json({ error: 'Rol no especificado' });
    // El enum del schema NO alcanza acá: `updateMany` no corre los validadores (a diferencia
    // de findByIdAndUpdate, que abajo los pide con runValidators). Sin esta línea el lote
    // escribía cualquier string en `role`, y el documento quedaba fuera del enum: no es
    // escalada de privilegios —ningún middleware reconoce un rol desconocido— pero tapia la
    // cuenta, porque cualquier ruta que después haga `.save()` sobre ella revalida el
    // documento entero y falla. El síntoma aparece lejos: el dueño deja de poder cambiar su
    // contraseña. Smoke: bulk-role-rechaza-rol-invalido.
    if (!User.getRoles().includes(role))
      return res.status(400).json({ error: 'Rol no válido' });

    // Filtra el propio userId para evitar auto-cambio de rol en operaciones masivas
    const filtered = userIds.filter(id => id !== req.userId);
    if (!filtered.length) return res.status(400).json({ error: 'No podés cambiar tu propio rol en lote' });

    await User.updateMany({ _id: { $in: filtered } }, { role, roles: [] });
    filtered.forEach(invalidateUser);

    logAudit(req, 'user.bulk_role', [],
      { usuarios: filtered.length, rol: role },
    );

    res.json({ ok: true, updated: filtered.length });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

/* ─── Assign school to user ─── */
// POST /superadmin/users/:id/school — Mueve un usuario a una escuela diferente
// Body: { schoolId: string | "" }
// Error 11000 puede ocurrir si el DNI del usuario ya está registrado en la escuela destino
router.post('/users/:id/school', async (req, res) => {
  if (idMalo(req, res, 'Usuario no encontrado')) return;
  try {
    const { schoolId } = req.body;
    // Snapshot ANTES del update para poder loguear la escuela de origen.
    const before   = await User.findById(req.params.id).populate('school', 'name');
    if (!before) return res.status(404).json({ error: 'Usuario no encontrado' });
    const fromName = before.school?.name || 'sin escuela';

    const toName = await escuelaDestino(schoolId);
    if (toName === null) return res.status(404).json({ error: 'Escuela no encontrada' });

    const user = await User.findByIdAndUpdate(
      req.params.id,
      { school: schoolId || null },
      { new: true }
    );
    invalidateUser(req.params.id);
    logAudit(req, 'user.school_change',
      [{ type: 'user', id: user._id, name: user.name }],
      { de: fromName, a: toName },
      { schoolId: schoolId || before.school || null },
    );

    res.json({ user });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(400).json({ error: 'Ya existe un usuario con ese DNI en la escuela destino' });
    }
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

/* ─── Assign role to user ─── */
// POST /superadmin/users/:id/role — Cambia el rol de un usuario individualmente
// El superadmin puede asignar cualquier rol, incluso superadmin
// No puede cambiarse el rol a sí mismo
router.post('/users/:id/role', async (req, res) => {
  if (idMalo(req, res, 'Usuario no encontrado')) return;
  try {
    const { role } = req.body;
    const target = await User.findById(req.params.id);
    if (!target) return res.status(404).json({ error: 'Usuario no encontrado' });
    if (req.params.id === req.userId) {
      return res.status(400).json({ error: 'No puedes cambiar tu propio rol' });
    }
    // Se valida ANTES de pedirle al update que valide. El runValidators de abajo ya
    // rechazaba el rol inválido, pero su ValidationError caía en el catch genérico y salía
    // como 500 "Error del servidor": un dato equivocado del que pide, contado como una falla
    // nuestra. Ensucia el error.log —que es donde se mira cuando algo se rompe de verdad— y
    // no le dice nada al que está del otro lado. Smoke: role-de-a-uno-rechaza-con-400.
    if (!User.getRoles().includes(role))
      return res.status(400).json({ error: 'Rol no válido' });
    const oldRole = target.role;
    const user = await User.findByIdAndUpdate(req.params.id, { role, roles: [] }, { new: true, runValidators: true });
    invalidateUser(req.params.id);

    logAudit(req, 'user.role_change',
      [{ type: 'user', id: user._id, name: user.name }],
      { de: oldRole, a: user.role },
      { schoolId: target.school || null },
    );

    res.json({ user });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

/* ─── Import ─── */
// GET /superadmin/import — Vista de importación masiva (el superadmin puede elegir la escuela destino)
router.get('/import', async (req, res) => {
  try {
    const schools = await School.find().sort({ name: 1 }).select('_id name color');
    res.render('superadmin/import', { schools });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).send('Error del servidor');
  }
});

// GET /superadmin/import/template — Descarga una plantilla Excel de ejemplo
// Contiene tres hojas: Usuarios, Materias, Cursos con datos de ejemplo
router.get('/import/template', (req, res) => {
  const wb = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['nombre', 'dni', 'email', 'contraseña', 'rol'],
    ['Juan Pérez',   '28456789', 'jperez@escuela.edu.ar',  '28456789', 'teacher'],
    ['Ana García',   '35123456', 'agarcia@escuela.edu.ar', '35123456', 'student'],
    ['Carlos López', '22987654', 'clopez@escuela.edu.ar',  '22987654', 'preceptor'],
  ]), 'Usuarios');

  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['nombre', 'descripcion', 'color'],
    ['Matemáticas',         'Álgebra y geometría',       '#1a73e8'],
    ['Lengua y Literatura', 'Gramática y comprensión',   '#34a853'],
    ['Historia',            'Historia nacional',          '#ea4335'],
  ]), 'Materias');

  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['nombre', 'seccion', 'materia', 'aula', 'email_docente'],
    ['Matemáticas 1A', '1A', 'Matemáticas',         '101', 'jperez@escuela.edu.ar'],
    ['Lengua 2B',      '2B', 'Lengua y Literatura',  '203', 'jperez@escuela.edu.ar'],
  ]), 'Cursos');

  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Disposition', 'attachment; filename="plantilla-importacion.xlsx"');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.send(buffer);
});

// POST /superadmin/import/upload — Parsea el Excel de importación del superadmin
// Detecta las hojas "Usuarios", "Materias", "Cursos" (insensible a mayúsculas)
// Retorna: { usuarios, materias, cursos, warnings } como preview antes de confirmar
router.post('/import/upload', subirExcel, (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No se recibió ningún archivo' });
    const wb = XLSX.read(req.file.buffer, { type: 'buffer' });

    const result = { usuarios: [], materias: [], cursos: [], warnings: [] };

    // Busca una hoja por nombre (case-insensitive)
    const findSheet = (name) => wb.SheetNames.find(s => s.toLowerCase() === name);

    // Hoja Usuarios: campos nombre, dni, email, contraseña/password, rol
    const usuariosSheet = findSheet('usuarios');
    if (usuariosSheet) {
      XLSX.utils.sheet_to_json(wb.Sheets[usuariosSheet]).forEach((r, i) => {
        const nombre   = r['nombre']?.toString().trim();
        const email    = r['email']?.toString().trim().toLowerCase() || '';
        // Acepta "contraseña", "contrasena" o "password" como nombre de columna
        const password = (r['contraseña'] ?? r['contrasena'] ?? r['password'])?.toString().trim();
        const rol      = r['rol']?.toString().trim() || 'student';
        const dni      = r['dni']?.toString().replace(/\D/g, '').trim() || ''; // Elimina caracteres no numéricos
        if (!nombre || !password || (!email && !dni)) {
          result.warnings.push(`Usuarios fila ${i + 2}: faltan campos requeridos (nombre, contraseña y email o dni)`);
          return;
        }
        result.usuarios.push({ nombre, email, password, rol, dni });
      });
    }

    // Hoja Materias: campos nombre, descripcion, color
    const materiasSheet = findSheet('materias');
    if (materiasSheet) {
      XLSX.utils.sheet_to_json(wb.Sheets[materiasSheet]).forEach((r, i) => {
        const nombre = r['nombre']?.toString().trim();
        if (!nombre) { result.warnings.push(`Materias fila ${i + 2}: falta el nombre`); return; }
        result.materias.push({
          nombre,
          descripcion: r['descripcion']?.toString().trim() || '',
          color:       r['color']?.toString().trim()       || '#1a73e8',
        });
      });
    }

    // Hoja Cursos: campos nombre, seccion, materia, aula, email_docente
    const cursosSheet = findSheet('cursos');
    if (cursosSheet) {
      XLSX.utils.sheet_to_json(wb.Sheets[cursosSheet]).forEach((r, i) => {
        const nombre = r['nombre']?.toString().trim();
        if (!nombre) { result.warnings.push(`Cursos fila ${i + 2}: falta el nombre`); return; }
        result.cursos.push({
          nombre,
          seccion:       r['seccion']?.toString().trim()                   || '',
          materia:       r['materia']?.toString().trim()                   || '',
          aula:          r['aula']?.toString().trim()                      || '',
          email_docente: r['email_docente']?.toString().trim().toLowerCase() || '',
        });
      });
    }

    if (!result.usuarios.length && !result.materias.length && !result.cursos.length) {
      return res.status(400).json({ error: 'No se encontraron datos. Verificá que el archivo tenga las hojas "Usuarios", "Materias" y/o "Cursos".' });
    }

    res.json(result);
  } catch (err) {
    res.status(400).json({ error: 'No se pudo leer el archivo: ' + err.message });
  }
});

// POST /superadmin/import/execute — Ejecuta la importación para una escuela específica
// Body: { schoolId, importUsuarios, importMaterias, importCursos, usuarios, materias, cursos }
// Proceso: 1) Usuarios → 2) Resolver docentes para cursos → 3) Materias → 4) Cursos
router.post('/import/execute', async (req, res) => {
  try {
    const { schoolId, importUsuarios, importMaterias, importCursos, usuarios, materias, cursos } = req.body;
    if (!schoolId) return res.status(400).json({ error: 'Escuela no especificada' });

    const results = {
      usuarios: { created: 0, skipped: 0 },
      materias: { created: 0, skipped: 0 },
      cursos:   { created: 0, skipped: 0 },
    };

    // userEmailMap: email o "dni:{dni}" → userId; se construye al crear/resolver cada usuario
    // Se usa después para asignar docentes a cursos
    const userEmailMap = {};

    // Busca un usuario existente: primero por school+DNI, después por email global
    const resolveUser = async (u) => {
      if (u.dni && schoolId) {
        const byDni = await User.findOne({ school: schoolId, dni: u.dni }).select('_id email');
        if (byDni) return byDni;
      }
      if (u.email) {
        return await User.findOne({ email: u.email }).select('_id email');
      }
      return null;
    };

    // 1. Crear/resolver usuarios
    if (importUsuarios && usuarios?.length) {
      for (const u of usuarios) {
        try {
          const userData = { name: u.nombre, password: u.password, role: u.rol, school: schoolId };
          if (u.email) userData.email = u.email;
          if (u.dni)   userData.dni   = u.dni;
          const user = await User.create(userData);
          // Indexa por email Y por "dni:{dni}" para que los cursos puedan resolverlo por cualquiera
          if (u.email) userEmailMap[u.email]           = user._id;
          if (u.dni)   userEmailMap[`dni:${u.dni}`]    = user._id;
          results.usuarios.created++;
        } catch {
          // Ya existe: lo resuelve y lo mapea igual para que los cursos puedan usarlo
          const existing = await resolveUser(u);
          if (existing) {
            if (u.email) userEmailMap[u.email]        = existing._id;
            if (u.dni)   userEmailMap[`dni:${u.dni}`] = existing._id;
          }
          results.usuarios.skipped++;
        }
      }
    }

    // Resolver docentes para cursos aunque no se importen usuarios
    // (el docente puede ya existir en el sistema)
    if (cursos?.length) {
      const emails = [...new Set(cursos.map(c => c.email_docente).filter(Boolean))];
      for (const email of emails) {
        if (!userEmailMap[email]) {
          const existing = await User.findOne({ email }).select('_id');
          if (existing) userEmailMap[email] = existing._id;
        }
      }
    }

    // 2. Crear materias (evita duplicados por nombre+escuela)
    if (importMaterias && materias?.length) {
      for (const m of materias) {
        try {
          const exists = await Subject.findOne({ name: m.nombre, school: schoolId });
          if (!exists) {
            await Subject.create({ name: m.nombre, description: m.descripcion, color: m.color, school: schoolId });
            results.materias.created++;
          } else {
            results.materias.skipped++;
          }
        } catch { results.materias.skipped++; }
      }
    }

    // 3. Crear cursos (el docente debe estar en userEmailMap para asignarlo como owner)
    // El campo "seccion" del Excel se resuelve a una Division (requerida por el schema Course).
    // Los campos "section" y "subject" NO existen en el modelo Course: la sección se guarda
    // como Division y la materia se refleja en Course.name (que ya es el nombre del curso).
    if (importCursos && cursos?.length) {
      // Cache de divisiones por nombre para no crear la misma varias veces
      const divisionCache = {};
      const resolveDivision = async (name) => {
        if (!name) return null;
        if (divisionCache[name]) return divisionCache[name];
        const div = await Division.findOneAndUpdate(
          { name, school: schoolId },
          { name, school: schoolId },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );
        divisionCache[name] = div._id;
        return div._id;
      };

      for (const c of cursos) {
        const teacherId = userEmailMap[c.email_docente];
        if (!teacherId) { results.cursos.skipped++; continue; } // Sin docente: no se puede crear
        try {
          const divisionId = await resolveDivision(c.seccion);
          if (!divisionId) { results.cursos.skipped++; continue; } // Sin sección: no se puede crear
          await Course.create({ name: c.nombre, room: c.aula, division: divisionId, owner: teacherId, school: schoolId });
          results.cursos.created++;
        } catch { results.cursos.skipped++; }
      }
    }

    logAudit(req, 'import.execute', [],
      {
        usuarios_nuevos: results.usuarios.created,
        materias_nuevas: results.materias.created,
        cursos_nuevos:   results.cursos.created,
      },
      { schoolId },
    );

    res.json({ results });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor: ' + err.message });
  }
});

/* ─── Temas ─── */
router.get('/themes', async (req, res) => {
  const schools = await School.find().sort({ name: 1 }).select('name color themes');
  res.render('superadmin/themes', { THEMES, schools, activePage: 'themes' });
});

// Ofrecer o actualizar un tema para una escuela (con config completa y fechas)
router.post('/themes/offer', async (req, res) => {
  try {
    const { schoolId, slug, startDate, endDate, config } = req.body;
    if (!THEMES[slug]) return res.status(400).json({ error: 'Tema no válido' });
    const school = await School.findById(schoolId);
    if (!school) return res.status(404).json({ error: 'Escuela no encontrada' });

    const existing = school.themes.find(t => t.slug === slug);
    if (existing) {
      // Actualizar el tema existente (puede estar offered/accepted/rejected)
      existing.status    = 'offered';
      existing.offeredBy = res.locals.user._id;
      existing.startDate = startDate || THEMES[slug].defaultStart || null;
      existing.endDate   = endDate   || THEMES[slug].defaultEnd   || null;
      existing.config    = buildConfig(slug, config);
    } else {
      school.themes.push({
        slug,
        status:    'offered',
        offeredBy: res.locals.user._id,
        startDate: startDate || THEMES[slug].defaultStart || null,
        endDate:   endDate   || THEMES[slug].defaultEnd   || null,
        config:    buildConfig(slug, config),
      });
    }
    await school.save();
    invalidateSchool(schoolId);
    res.json({ ok: true });
  } catch (e) {
    logDeRuta(e, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// Activar un tema directamente, sin esperar que la escuela lo acepte (Walter, 2026-12-09: el
// superadmin no tiene escuela propia y no siempre hay un administrador que entre a aceptarlo).
router.post('/themes/activate', async (req, res) => {
  try {
    const { schoolId, slug } = req.body;
    if (!THEMES[slug]) return res.status(400).json({ error: 'Tema no válido' });
    const school = await School.findById(schoolId);
    if (!school) return res.status(404).json({ error: 'Escuela no encontrada' });
    let t = school.themes.find(x => x.slug === slug);
    if (!t) {
      school.themes.push({ slug, status: 'accepted', offeredBy: res.locals.user._id, startDate: THEMES[slug].defaultStart || null,
        endDate: THEMES[slug].defaultEnd || null, config: buildConfig(slug, {}) });
    } else t.status = 'accepted';
    await school.save();
    invalidateSchool(schoolId);
    logAudit(req, 'theme.activate', [], { school: String(school._id), slug });
    res.json({ ok: true });
  } catch (e) {
    logDeRuta(e, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// Actualizar configuración de un tema ya ofrecido/aceptado
router.post('/themes/config', async (req, res) => {
  try {
    const { schoolId, slug, startDate, endDate, config } = req.body;
    const school = await School.findById(schoolId);
    if (!school) return res.status(404).json({ error: 'Escuela no encontrada' });
    const t = school.themes.find(t => t.slug === slug);
    if (!t) return res.status(404).json({ error: 'Tema no encontrado en esta escuela' });
    if (startDate) t.startDate = startDate;
    if (endDate)   t.endDate   = endDate;
    t.config = buildConfig(slug, config);
    await school.save();
    invalidateSchool(schoolId);
    res.json({ ok: true });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// Revocar (eliminar) un tema de una escuela
router.post('/themes/revoke', async (req, res) => {
  try {
    const { schoolId, slug } = req.body;
    await School.findByIdAndUpdate(schoolId, {
      $pull: { themes: { slug } },
    });
    invalidateSchool(schoolId);
    res.json({ ok: true });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// Construye el objeto config a partir del body, usando defaults del catálogo
function buildConfig(slug, rawConfig = {}) {
  const theme = THEMES[slug];
  const cfg = {};
  Object.entries(theme.features).forEach(([key, feat]) => {
    cfg[key] = { enabled: rawConfig[key]?.enabled !== false };
    Object.entries(feat.params || {}).forEach(([p, def]) => {
      let val = rawConfig[key]?.[p];
      if (val === undefined || val === '') val = def.default;
      if (def.type === 'range') val = Math.min(def.max, Math.max(def.min, parseInt(val) || def.default));
      if (def.type === 'select') val = def.options.includes(val) ? val : def.default;
      cfg[key][p] = val;
    });
  });
  return cfg;
}

/* ─── Monitor del sistema ─── */
router.get('/monitor', (req, res) => {
  res.render('superadmin/monitor', { activePage: 'monitor' });
});

// Cupo automático de transmisiones (specs/transmision-cupo-automatico.spec.md, D6). Lo sabe el
// proceso de medios; si no contesta, el panel dice que no hay datos en vez de romperse.
router.get('/monitor/transmisiones', async (req, res) => {
  const datos = await require('../services/mediaClient').estadoDelCupo();
  res.json(datos || { sinMedios: true });
});

// Cómo terminaron las transmisiones de los últimos 7 días (specs/transmision-como-termino.spec.md,
// D4). Lee la base, no la memoria del proceso de medios (RN-4): sobrevive a los reinicios.
router.get('/monitor/transmisiones/semana', async (req, res) => {
  try {
    const Transmision = require('../models/Transmision');
    const { resumenComoTermino, filaDeTransmision } = require('../services/transmisionResumen');
    const desde = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const lista = await Transmision.find({ iniciadaAt: { $gte: desde } })
      .sort({ iniciadaAt: -1 }).limit(500)
      .select('iniciadaAt terminadaAt cerradaPor error equipo soloVoz docenteNombre course')
      .populate({ path: 'course', select: 'name division', populate: { path: 'division', select: 'name' } })
      .lean();
    res.json({ resumen: resumenComoTermino(lista), lista: lista.slice(0, 150).map(filaDeTransmision) });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'No se pudo leer' });
  }
});

// ── Videollamadas (specs/monitor-videollamadas.spec.md) ─────────────────────────────────

router.get('/videollamadas', (req, res) => {
  res.render('superadmin/videollamadas', { activePage: 'videollamadas' });
});

// D2. Lo que está al aire ahora. Sale de la base (qué clases transmiten) cruzado con lo que sabe
// el proceso de video (cuántos miran, calidad, reconexión). RN-2: sin video, contesta igual.
router.get('/videollamadas/ahora', async (req, res) => {
  try {
    const medios = require('../services/mediaClient');
    const Transmision = require('../models/Transmision');
    const RoomSession = require('../models/RoomSession');
    const { clasesAhora } = require('../services/videollamadas');
    medios.olvidar();
    const [cupo, video, sesiones] = await Promise.all([
      medios.estadoDelCupo(), medios.estado(),
      RoomSession.find({ closedAt: null, 'transmision.activa': true })
        .select('_id course transmision').lean(),
    ]);
    const abiertas = sesiones.length ? await Transmision.find({ session: { $in: sesiones.map(s => s._id) }, terminadaAt: null })
      .select('session docenteNombre equipo course')
      .populate({ path: 'course', select: 'name division', populate: { path: 'division', select: 'name' } })
      .lean() : [];
    const conVideo = video && video.arriba ? video : null;
    res.json({
      sinMedios: !cupo,
      activo: cupo ? cupo.activo : null,
      presupuesto: cupo ? cupo.presupuesto : null,
      capacidadMedida: cupo ? cupo.capacidadMedida : null,
      achicado: cupo ? cupo.achicado : false,
      medicion: cupo ? cupo.medicion : null,
      entranMas: cupo ? cupo.entranMas : null,
      espera: cupo ? cupo.espera : [],
      registro: cupo ? (cupo.registro || []).slice(0, 40) : [],
      mirando: conVideo ? (conVideo.espectadores || 0) + (conVideo.oyentesVoz || 0) : 0,
      clases: clasesAhora(sesiones, abiertas, conVideo, cupo),
    });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'No se pudo leer' });
  }
});

// D3. Las muestras de hoy (desde la medianoche de Argentina).
router.get('/videollamadas/hoy', async (req, res) => {
  try {
    const TxMuestra = require('../models/TxMuestra');
    const AR = 3 * 60 * 60 * 1000;
    const desde = new Date(Math.floor((Date.now() - AR) / 86400000) * 86400000 + AR);
    const muestras = await TxMuestra.find({ t: { $gte: desde } }).sort({ t: 1 }).limit(1500).lean();
    res.json({ desde, muestras: muestras.map(m => ({ t: m.t, salidaMbps: m.salidaMbps, cpu: m.cpu, perdida: m.perdida, alAire: m.alAire, mirando: m.mirando, presupuesto: m.presupuesto })) });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'No se pudo leer' });
  }
});

// D4. Hoy / 7 / 30 días. RN-3: tope de 2000; la lista, las últimas 200.
router.get('/videollamadas/periodo', async (req, res) => {
  try {
    const Transmision = require('../models/Transmision');
    const { resumenPeriodo, filaDe } = require('../services/videollamadas');
    const dias = [1, 7, 30].includes(Number(req.query.dias)) ? Number(req.query.dias) : 7;
    const AR = 3 * 60 * 60 * 1000;
    const hoy0 = Math.floor((Date.now() - AR) / 86400000) * 86400000 + AR;   // medianoche de hoy en Argentina
    const desde = new Date(hoy0 - (dias - 1) * 86400000);
    const lista = await Transmision.find({ iniciadaAt: { $gte: desde } })
      .sort({ iniciadaAt: -1 }).limit(2000)
      .select('session iniciadaAt terminadaAt cerradaPor error equipo soloVoz docente docenteNombre course picoEspectadores valoracion')
      .populate({ path: 'course', select: 'name division', populate: { path: 'division', select: 'name' } })
      .lean();
    const ahora = new Date();
    const r = resumenPeriodo(lista, { ahora });
    const satisfaccion = require('../services/transmisionEncuesta').resumenValoraciones(lista);
    res.json({ dias, desde, satisfaccion, resumen: { ...r, ranking: r.ranking.slice(0, 15) }, lista: lista.slice(0, 200).map(t => filaDe(t, { ahora })) });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'No se pudo leer' });
  }
});

// ── Permisos de videollamadas por escuela (specs/videollamadas-permisos.spec.md) ─────────

// La lista de escuelas con su resumen: video, Hablar y alumnos.
router.get('/videollamadas/escuelas', async (req, res) => {
  try {
    const { alumnosEnVideollamadas } = require('../config/modulos');
    const escuelas = await School.find({}).select('name modules').sort({ name: 1 }).lean();
    res.json({ escuelas: escuelas.map(e => {
      const m = e.modules || {};
      const eje = (x) => ({ enabled: !!(x && x.enabled), alcance: (x && x.alcance) === 'todos' ? 'todos' : 'lista', cuantos: ((x && x.personas) || []).length });
      const a = alumnosEnVideollamadas(e);
      return { id: String(e._id), nombre: e.name, video: eje(m.transmision), voz: eje(m.hablar),
        alumnos: { hablar: a.hablar, camara: a.camara, grilla: a.grilla, bloqueados: a.bloqueados.length } };
    }) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo leer' }); }
});

// El detalle de una escuela: sus docentes (para las dos listas) y los alumnos bloqueados.
router.get('/videollamadas/escuelas/:id', async (req, res) => {
  if (idMalo(req, res, 'Escuela no encontrada')) return;
  try {
    const { alumnosEnVideollamadas } = require('../config/modulos');
    const e = await School.findById(req.params.id).select('name modules').lean();
    if (!e) return res.status(404).json({ error: 'Escuela no encontrada' });
    const a = alumnosEnVideollamadas(e);
    const [docentes, bloqueados] = await Promise.all([
      User.find({ school: e._id, ...require('../services/roles').conRol('teacher') }).select('name').sort({ name: 1 }).lean(),
      a.bloqueados.length ? User.find({ _id: { $in: a.bloqueados } }).select('name').lean() : [],
    ]);
    const m = e.modules || {};
    const eje = (x) => ({ enabled: !!(x && x.enabled), alcance: (x && x.alcance) === 'todos' ? 'todos' : 'lista', personas: ((x && x.personas) || []).map(String) });
    res.json({
      id: String(e._id), nombre: e.name, video: eje(m.transmision), voz: eje(m.hablar),
      alumnos: { hablar: a.hablar, camara: a.camara, grilla: a.grilla, bloqueados: bloqueados.map(u => ({ id: String(u._id), nombre: u.name })) },
      docentes: docentes.map(u => ({ id: String(u._id), nombre: u.name })),
    });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo leer' }); }
});

// Buscar alumnos de la escuela para bloquear (mínimo 3 letras, hasta 15).
router.get('/videollamadas/escuelas/:id/buscar-alumnos', async (req, res) => {
  if (idMalo(req, res, 'Escuela no encontrada')) return;
  const q = String(req.query.q || '').trim();
  if (q.length < 3) return res.json({ alumnos: [] });
  const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const alumnos = await User.find({ school: req.params.id, role: 'student', name: rx }).select('name').sort({ name: 1 }).limit(15).lean();
  res.json({ alumnos: alumnos.map(u => ({ id: String(u._id), nombre: u.name })) });
});

// Guardar lo de los alumnos. Los bloqueados se VALIDAN contra los alumnos de ESTA escuela
// (como las personas de los módulos). La grilla tipo Meet no se prende desde acá todavía: la
// función no existe hasta medir la capacidad (RN-3), así que se guarda siempre en false.
router.post('/videollamadas/escuelas/:id/alumnos', async (req, res) => {
  if (idMalo(req, res, 'Escuela no encontrada')) return;
  try {
    const b = req.body || {};
    const pedidos = (Array.isArray(b.bloqueados) ? b.bloqueados : []).filter(id => mongoose.isValidObjectId(id));
    const validos = pedidos.length
      ? await User.find({ _id: { $in: pedidos }, school: req.params.id, role: 'student' }).select('_id name').lean()
      : [];
    const school = await School.findByIdAndUpdate(req.params.id, { $set: {
      'modules.transmision.alumnos.hablar': b.hablar !== false,
      'modules.transmision.alumnos.camara': b.camara !== false,
      'modules.transmision.alumnos.grilla': false,
      'modules.transmision.alumnos.bloqueados': validos.map(u => u._id),
    } }, { new: true }).select('name').lean();
    if (!school) return res.status(404).json({ error: 'Escuela no encontrada' });
    invalidateSchool(req.params.id);
    logAudit(req, 'school.edit', [{ type: 'school', id: school._id, name: school.name }],
      { videollamadasAlumnos: { hablar: b.hablar !== false, camara: b.camara !== false, bloqueados: validos.map(u => u.name) } },
      { schoolId: school._id });
    res.json({ ok: true, bloqueados: validos.map(u => ({ id: String(u._id), nombre: u.name })) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'Error del servidor' }); }
});

router.get('/monitor/stats', async (req, res) => {
  try {
    // "Ahora" (2 min) es más ajustado que "activos" (15 min, métrica histórica que ya
    // existía): con el throttle de lastSeen bajado a 1 min (ver middleware/auth.js) da
    // un número que se siente en vivo sin escribir en cada request.
    const nowCutoff      = new Date(Date.now() - 2  * 60 * 1000);
    const fifteenMinAgo  = new Date(Date.now() - 15 * 60 * 1000);
    const [connectedNow, byRoleNow, activeUsers, totalUsers, totalSchools] = await Promise.all([
      User.countDocuments({ lastSeen: { $gte: nowCutoff } }),
      User.aggregate([
        { $match: { lastSeen: { $gte: nowCutoff } } },
        { $group: { _id: '$role', count: { $sum: 1 } } },
      ]),
      User.countDocuments({ lastSeen: { $gte: fifteenMinAgo } }),
      User.countDocuments(),
      School.countDocuments(),
    ]);
    const byRole = {};
    byRoleNow.forEach(r => { byRole[r._id] = r.count; });

    const totalMem = os.totalmem();
    const freeMem  = os.freemem();
    const heap     = process.memoryUsage();
    const loadavg  = os.loadavg();
    const cpuCount = os.cpus().length;

    // Almacenamiento. El escaneo de carpetas está cacheado 60s dentro del servicio
    // (ver services/diskStats.js) porque este endpoint se llama cada 5 segundos.
    // Se aísla en su propio try: si falla (permisos, statfs no soportado), el monitor
    // tiene que seguir mostrando usuarios, RAM y carga igual.
    let disk = null;
    try {
      disk = await getDiskStats(mongoose);
    } catch {
      disk = null;
    }

    res.json({
      users:   { now: connectedNow, byRole, active: activeUsers, total: totalUsers },
      schools: totalSchools,
      network: getNetworkStats(),
      memory: {
        used:    Math.round((totalMem - freeMem) / 1024 / 1024),
        total:   Math.round(totalMem / 1024 / 1024),
        free:    Math.round(freeMem / 1024 / 1024),
        percent: Math.round((totalMem - freeMem) / totalMem * 100),
      },
      heap: {
        used:  Math.round(heap.heapUsed / 1024 / 1024),
        total: Math.round(heap.heapTotal / 1024 / 1024),
        rss:   Math.round(heap.rss / 1024 / 1024),
      },
      load: {
        avg1:    Math.round(loadavg[0] * 100) / 100,
        avg5:    Math.round(loadavg[1] * 100) / 100,
        avg15:   Math.round(loadavg[2] * 100) / 100,
        cpus:    cpuCount,
        percent: Math.min(100, Math.round((loadavg[0] / cpuCount) * 100)),
      },
      uptime: {
        process: Math.round(process.uptime()),
        system:  Math.round(os.uptime()),
      },
      disk,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: err.message });
  }
});

// Cache de la parte histórica, por rango. El monitor refresca cada 5 s y "7d" son ~20 mil
// documentos: sin esto, dejar la pestaña abierta en ese rango serían 4 lecturas por minuto
// de toda la colección para dibujar una curva que cambia una vez por minuto. Mismo criterio
// (y casi el mismo número) que el cache de 60 s de services/diskStats.js.
// El `ahora` NO se cachea: es el dato en vivo y sale del propio request.
// ── Sala en vivo ─────────────────────────────────────────────────────────────
const salaStats  = require('../services/salaStats');
const SalaSample = require('../models/SalaSample');

const salaCache = new Map(); // rango → { t, ... }
const SALA_CACHE_MS = 30 * 1000;

// GET /superadmin/monitor/sala?rango=1h|6h|24h|7d
// Qué cuesta la sala en vivo, qué palanca lo sostiene, y si los mensajes están llegando.
// Ver specs/monitor-sala-escala.spec.md.
//
// Devuelve tres cosas de naturaleza distinta:
//   - `resumen`: los números de cabecera y la efectividad de cada palanca.
//   - `serie`: el eje del TIEMPO, sumando los dos workers por bucket.
//   - `porSalas`: ⭐ el eje que contesta "¿escala?" — el costo por poll contra la cantidad de
//     salas abiertas. Plano escala; curvado hacia arriba no.
router.get('/monitor/sala', async (req, res) => {
  try {
    const rango = salaStats.rangoValido(req.query.rango) ? req.query.rango : '1h';
    const { ventanaMin, bucketMin } = salaStats.configDeRango(rango);
    const desde = new Date(Date.now() - ventanaMin * 60 * 1000);

    let cacheado = salaCache.get(rango);
    if (!cacheado || Date.now() - cacheado.t > SALA_CACHE_MS) {
      const muestras = await SalaSample.find({ minuto: { $gte: desde } })
        .sort({ minuto: 1 })
        .lean();

      cacheado = {
        t: Date.now(),
        desde,
        // ⭐ Desde cuándo hay datos DE VERDAD, que NO es el borde de la ventana pedida.
        //
        // Pedir "24h" con la telemetría desplegada hace 18 minutos dibujaba un eje de 24 horas
        // con 18 minutos de datos, y nada decía cuáles eran cuáles. Reclamo del usuario el
        // 2026-09-08: "no sé desde cuándo es que mide".
        datosDesde: muestras.length ? muestras[0].minuto : null,
        serie:    salaStats.agregarSerie(muestras, bucketMin),
        resumen:  salaStats.resumir(muestras),
        porSalas: salaStats.porCantidadDeSalas(muestras),
      };
      salaCache.set(rango, cacheado);
    }

    res.json({
      rango,
      bucketMin,
      desde:      cacheado.desde,
      datosDesde: cacheado.datosDesde,
      hasta:      new Date(),
      serie:    cacheado.serie,
      resumen:  cacheado.resumen,
      porSalas: cacheado.porSalas,
    });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'No se pudo leer la telemetría de la sala' });
  }
});

const rlCache = new Map(); // rango → { t, serie, resumen, desde }
const RL_CACHE_MS = 30 * 1000;

// GET /superadmin/monitor/ratelimit?rango=1h|6h|24h|7d
// Consumo del rate limit general en el tiempo. Ver specs/monitor-ratelimit.spec.md.
//
// Dos datos de naturaleza distinta en la misma respuesta:
//   - `ahora`: el cupo de LA IP QUE CONSULTA, en EL WORKER que atendió este request. Sale de
//     req.rateLimit, es exacto y es instantáneo. Si el superadmin mira desde su casa, no es
//     el cupo de la escuela: la vista lo aclara.
//   - `serie` y `resumen`: la telemetría acumulada, sumando los dos workers por bucket.
router.get('/monitor/ratelimit', async (req, res) => {
  try {
    const rango = rangoValido(req.query.rango) ? req.query.rango : '1h';
    const { ventanaMin, bucketMin } = configDeRango(rango);
    const desde = new Date(Date.now() - ventanaMin * 60 * 1000);

    let cacheado = rlCache.get(rango);
    if (!cacheado || Date.now() - cacheado.t > RL_CACHE_MS) {
      const muestras = await RateLimitSample.find({ minuto: { $gte: desde } })
        .select('minuto pid pasadas bloqueadas picoUsado picoIp limite')
        .sort({ minuto: 1 })
        .lean();

      cacheado = {
        t:       Date.now(),
        desde,
        serie:   agregarSerie(muestras, bucketMin),
        resumen: resumirMuestras(muestras),
      };
      rlCache.set(rango, cacheado);
    }

    const rl = req.rateLimit;
    res.json({
      rango,
      bucketMin,
      // req.rateLimit no está si la ruta quedó exenta del limiter; hoy no es el caso de
      // /superadmin/*, pero un `skip` nuevo no debería romper el panel entero.
      ahora: rl ? {
        usado:      rl.used,
        restante:   rl.remaining,
        limite:     rl.limit,
        resetEnSeg: rl.resetTime ? Math.max(0, Math.round((new Date(rl.resetTime) - Date.now()) / 1000)) : null,
        pid:        process.pid,
      } : null,
      // Bordes de la ventana: el front rellena con ceros los buckets sin muestra y necesita
      // saber hasta dónde llega el eje, no solo dónde cae el último dato que hubo.
      desde:   cacheado.desde,
      hasta:   new Date(),
      serie:   cacheado.serie,
      resumen: cacheado.resumen,
    });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error al cargar el consumo del rate limit' });
  }
});

/* ─── Guardián del Funnel ─── */
// Muestra lo que hizo tools/funnel-guard.js, que corre por cron cada minuto y deja una línea
// por chequeo. El panel es SOLO LECTURA: no ejecuta nada de Tailscale. Que la reparación viva
// en el cron y no acá no es casual — la app corre como `walter` y el reset necesita root, y
// además un endpoint que resetea el Funnel es un botón para tumbar el sitio desde el navegador.
const FUNNEL_LOG = process.env.FUNNEL_GUARD_LOG
  || path.join(__dirname, '..', 'logs', 'funnel-guard.log');

// Mismo criterio que el cache del rate limit: el monitor refresca cada 5 s y el guardián
// escribe una vez por minuto. Sin esto serían 12 lecturas del archivo entero por minuto y
// por worker para dibujar una franja que cambia una vez por minuto.
const fgCache = new Map(); // rango → { t, payload }
const FG_CACHE_MS = 20 * 1000;

// Un chequeo tendría que llegar cada minuto. Si el último es más viejo que esto, el cron no
// está corriendo — y un panel en verde con el guardián apagado sería lo peor de todo:
// diría "cubierto" justo cuando no hay nadie vigilando.
const FG_VIVO_MS = 5 * 60 * 1000;

// GET /superadmin/monitor/funnel?rango=1h|6h|24h|7d
router.get('/monitor/funnel', async (req, res) => {
  try {
    const rango = rangoValido(req.query.rango) ? req.query.rango : '6h';

    let cacheado = fgCache.get(rango);
    if (!cacheado || Date.now() - cacheado.t > FG_CACHE_MS) {
      const { ventanaMin, bucketMin } = configDeRango(rango);
      const desde = new Date(Date.now() - ventanaMin * 60 * 1000);
      const hasta = new Date();

      let crudo = null;
      try {
        crudo = await fs.promises.readFile(FUNNEL_LOG, 'utf8');
      } catch {
        crudo = null; // el guardián todavía no está instalado en esta máquina
      }

      if (crudo === null) {
        cacheado = { t: Date.now(), payload: { instalado: false, rango, log: FUNNEL_LOG } };
      } else {
        // El archivo está acotado por la rotación del propio guardián (20 mil líneas ≈ 14
        // días), así que leerlo entero y filtrar es más simple que buscar la cola a mano.
        const registros = crudo.split('\n')
          .map(parsearLineaFunnel)
          .filter(r => r && r.fecha >= desde);

        const resumen = resumirFunnel(registros);
        cacheado = {
          t: Date.now(),
          payload: {
            instalado: true,
            rango, bucketMin, desde, hasta,
            serie:   agregarSerieFunnel(registros, desde, hasta, bucketMin),
            resumen,
            // "El guardián está corriendo": se mide contra el último chequeo, no contra la
            // existencia del archivo, que sobrevive al cron que lo escribía.
            vivo: !!(resumen.ultimo && Date.now() - new Date(resumen.ultimo.fecha).getTime() < FG_VIVO_MS),
            config: FUNNEL_CONFIG,
            log: FUNNEL_LOG,
          },
        };
      }
      fgCache.set(rango, cacheado);
    }

    res.json(cacheado.payload);
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error al leer el estado del Funnel' });
  }
});

/* ─── Sugerencias ─── */
// ── Novedades guiadas: cuántos las vieron (specs/recorrido-novedades.spec.md, D7) ──────────
// Solo lectura. Lee los usuarios de los roles de alguna novedad, con lo mínimo.
router.get('/novedades', async (req, res) => {
  try {
    const { NOVEDADES } = require('../config/novedades');
    const { cuentasDeNovedad } = require('../services/novedadesCuentas');
    const escuelasLista = await School.find({}).select('name modules').sort({ name: 1 }).lean();
    const escuela = escuelasLista.some(e => String(e._id) === String(req.query.escuela)) ? String(req.query.escuela) : '';
    const roles = [...new Set(NOVEDADES.flatMap(n => n.roles))];
    const filtro = { role: { $in: roles }, active: { $ne: false } };
    if (escuela) filtro.school = escuela;
    const usuarios = await User.find(filtro).select('name role roles school active novedadesVistas').lean();
    const escuelas = new Map(escuelasLista.map(e => [String(e._id), e]));
    const filas = NOVEDADES.slice().sort((a, b) => (a.desde < b.desde ? 1 : -1))
      .map(n => cuentasDeNovedad(n, { usuarios, escuelas }));
    const ver = filas.find(f => f.id === req.query.ver) || null;
    res.render('superadmin/novedades', {
      activePage: 'novedades', filas, ver, escuela,
      escuelas: escuelasLista.map(e => ({ id: String(e._id), name: e.name })),
    });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).send('Error del servidor');
  }
});

router.get('/suggestions', async (req, res) => {
  try {
    // Default "pending": el superadmin entra directo a lo que necesita atención.
    // "Todas" sigue disponible como tab, pero hay que pedirla explícitamente.
    const status = req.query.status || 'pending';
    const LIMIT  = 25;
    const page   = Math.max(1, parseInt(req.query.page) || 1);
    const filter = status !== 'all' ? { status } : {};

    const [suggestions, total, pendingCount] = await Promise.all([
      Suggestion.find(filter)
        .populate('user', 'name email role')
        .populate('school', 'name color')
        // Por última actividad y no por fecha de alta: cuando alguien responde una sugerencia
        // vieja, ese hilo tiene que subir a la vista. Marcar leída no toca updatedAt
        // (ver POST /suggestions/mine/:id/read), así que esto es actividad real.
        .sort({ updatedAt: -1 })
        .skip((page - 1) * LIMIT)
        .limit(LIMIT),
      Suggestion.countDocuments(filter),
      Suggestion.countDocuments({ status: 'pending' }),
    ]);

    const totalPages = Math.ceil(total / LIMIT) || 1;
    res.render('superadmin/suggestions', {
      suggestions, pendingCount, status, page, totalPages, total, activePage: 'suggestions',
      // La vista pinta la conversación completa sin saber dónde vive cada mensaje.
      hiloDe: hilo,
      esperaAlEquipo,
    });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).send('Error del servidor');
  }
});

router.post('/suggestions/:id/reviewed', async (req, res) => {
  if (idMalo(req, res, 'Sugerencia no encontrada')) return;
  try {
    const s = await Suggestion.findByIdAndUpdate(req.params.id, { status: 'reviewed' }, { new: true });
    if (!s) return res.status(404).json({ error: 'Sugerencia no encontrada' });

    logAudit(req, 'suggestion.status_change',
      [{ type: 'suggestion', id: s._id, name: (s.text || '').slice(0, 60) }],
      { estado: 'revisada' },
      { schoolId: s.school || null },
    );

    res.json({ ok: true });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// POST /superadmin/suggestions/:id/respond — contesta la sugerencia.
//
// Tres cosas por el mismo endpoint, porque para quien responde son la misma acción:
//   1. Responder por primera vez  → llena `response` (el campo de siempre).
//   2. Volver a responder         → suma un mensaje al hilo, sin pisar lo anterior. Es lo que
//                                    permite seguir la conversación cuando el usuario contestó.
//   3. Editar (`isEdit`)          → corrige lo ÚLTIMO que escribió el equipo, esté en
//                                    `response` o en el último mensaje del hilo.
//
// Siempre se resetea readByUser=false: el usuario tiene que ver el badge del sobre tanto por
// un mensaje nuevo como por una corrección de lo que ya había leído.
router.post('/suggestions/:id/respond', async (req, res) => {
  // Antes que la validación del texto: si la sugerencia ni siquiera puede existir, el error
  // útil es ese y no "la respuesta no puede estar vacía".
  if (idMalo(req, res, 'Sugerencia no encontrada')) return;
  try {
    const { text } = req.body;
    if (!text || !text.trim()) {
      return res.status(400).json({ error: 'La respuesta no puede estar vacía' });
    }
    if (text.trim().length > 1000) {
      return res.status(400).json({ error: 'La respuesta no puede superar los 1000 caracteres' });
    }
    const isEdit = req.body.isEdit === true || req.body.isEdit === 'true';

    const s = await Suggestion.findById(req.params.id);
    if (!s) return res.status(404).json({ error: 'Sugerencia no encontrada' });

    const ultimo = ultimoDelEquipo(s); // índice en messages[] · null = está en `response` · undefined = no hay
    let accion;

    if (isEdit && ultimo !== undefined) {
      if (ultimo === null) {
        s.response    = text.trim();
        s.respondedAt = new Date();
        s.respondedBy = req.userId;
      } else {
        s.messages[ultimo].text     = text.trim();
        s.messages[ultimo].editedAt = new Date();
      }
      accion = 'editada';
    } else if (ultimo === undefined) {
      // Primera respuesta: va a los campos de siempre, así las sugerencias con un solo ida y
      // vuelta —que son la enorme mayoría— se siguen leyendo exactamente igual que antes.
      s.response    = text.trim();
      s.respondedAt = new Date();
      s.respondedBy = req.userId;
      accion = 'nueva';
    } else {
      // El hilo no tiene tope del lado del equipo a propósito: el que se topea es el usuario
      // (ver services/suggestionThread.js), y aun con el hilo lleno hay que poder cerrarlo
      // con una última respuesta.
      s.messages.push({ from: 'staff', author: req.userId, text: text.trim() });
      accion = 'seguimiento';
    }

    s.status     = 'answered';
    s.readByUser = false;
    await s.save();

    logAudit(req, 'suggestion.respond',
      [{ type: 'suggestion', id: s._id, name: (s.text || '').slice(0, 60) }],
      { accion },
      { schoolId: s.school || null },
    );

    res.json({ ok: true, suggestion: s });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error al guardar la respuesta' });
  }
});

router.delete('/suggestions/:id', async (req, res) => {
  if (idMalo(req, res, 'Sugerencia no encontrada')) return;
  try {
    // Snapshot antes del delete para preservar el texto de la sugerencia en el log
    const snap = await Suggestion.findById(req.params.id).select('text school').lean();
    await Suggestion.findByIdAndDelete(req.params.id);

    if (snap) {
      logAudit(req, 'suggestion.delete',
        [{ type: 'suggestion', id: req.params.id, name: (snap.text || '').slice(0, 60) }],
        {},
        { schoolId: snap.school || null },
      );
    }

    res.json({ ok: true });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

module.exports = router;
