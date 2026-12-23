// Panel de preceptoría — /preceptor
//
// El preceptor trabaja sobre las divisiones que tiene a cargo ("cursos" en el lenguaje de
// la escuela: 1°1°, 2°3°…). Puede ver sus materias con los docentes que las dictan, la
// nómina de alumnos con su rendimiento, y administrar a esos alumnos: darlos de alta,
// editar sus datos y deshabilitar cuentas.
//
// Lo que NO puede hacer, por diseño: tocar materias, docentes o cualquier usuario que no
// sea alumno de sus divisiones; borrar alumnos definitivamente; resetear contraseñas.
//
// TODA ruta con un :id valida contra el alcance resuelto en middleware/preceptor.js. La
// regla es que el alcance se chequea en el servidor en cada request: ocultar un curso de
// la grilla no impide que alguien escriba el id en la URL.

const express  = require('express');
const mongoose = require('mongoose');
const User     = require('../models/User');
const Course   = require('../models/Course');
const Division = require('../models/Division');
const Activity   = require('../models/Activity');
const Submission = require('../models/Submission');
// Los pedidos de derivación al gabinete. El preceptor escribe acá y NO en el legajo: el
// legajo no lo ve ni antes ni después de derivar (ver services/soeAcceso.js).
const SoeRequest = require('../models/SoeRequest');
const soeAcceso  = require('../services/soeAcceso');
const ActivityView = require('../models/ActivityView');
const actividadAbierta = require('../services/actividadAbierta');
const { requireAuth } = require('../middleware/auth');
const { requirePreceptor, loadPreceptorScope, inScope } = require('../middleware/preceptor');
// Permisos por solapa configurados en /superadmin/roles (ver middleware/sections.js).
const { sectionGuard } = require('../middleware/sections');
const { getDivisionDetail } = require('../services/divisionDetail');
const {
  enrollStudentInDivisionCourses, unenrollStudentFromDivision, contarEntregasEnDivision,
} = require('../services/enrollment');
const { normalizeDni } = require('../services/dni');
// Salas en vivo: el mismo service que alimenta la sala y el panel de dirección.
const liveRoom = require('../services/liveRoom');
const RoomSession  = require('../models/RoomSession');
const RoomPresence = require('../models/RoomPresence');
const asistenciaClases = require('../services/asistenciaClases');
const cuentasSinActivar = require('../services/cuentasSinActivar');
const dia = require('../services/secretariaDia');
// Solapa "Actividades del día": el calendario por curso.
const actDia = require('../services/actividadesDelDia');
const { logAudit } = require('../middleware/audit');
const { invalidateUser } = require('../middleware/cache');
const { logDeRuta } = require('../middleware/route-log');
// Guarda de forma del :id, en la primera línea de cada handler con parámetro.
// Ver middleware/objectId.js y el issue conocido nº 10 de agente.md.
const { idMalo } = require('../middleware/objectId');
// Los campos de verificación de contacto que necesita el chip. Van por constante y no a mano:
// un select que se los olvide muestra 'Sin verificar' para todo el mundo, sin dar ningún error.
const { CAMPOS_SELECT } = require('../public/js/estadoVerificacion');

const router = express.Router();
// sectionGuard va ANTES de loadPreceptorScope para no pagar la query de divisiones en un
// request que va a terminar en 403. Hoy es un no-op (preceptor_dashboard está locked en
// config/sections.js): va por simetría con los otros paneles.
router.use(requireAuth, requirePreceptor, sectionGuard('preceptor'), loadPreceptorScope);

const oid = (id) => new mongoose.Types.ObjectId(id.toString());

// ¿Este alumno pertenece a alguna materia de alguna división del alcance?
//
// Es la guarda de las tres rutas /students/:id. Sin ella alcanzaría con conocer el _id de
// cualquier alumno de la escuela para editarlo: el chequeo de escuela solo, que es lo que
// hacen las rutas del directivo (que es read-only), acá no basta porque hay escritura.
async function alumnoEnAlcance(studentId, scopeDivisionIds) {
  if (!scopeDivisionIds.length) return false;
  const count = await Course.countDocuments({
    division: { $in: scopeDivisionIds.map(oid) },
    students: studentId,
  });
  return count > 0;
}
// Se exporta al pie del archivo (junto con el router) para que routes/verificacion.js use ESTA
// función y no una copia: el alcance del preceptor es la única barrera entre él y los datos de
// los otros cursos, y dos implementaciones de una barrera terminan siendo una sola barrera.

/* ─── Inicio · grilla de cursos a cargo ──────────────────────────────────── */
// Una tarjeta por división del alcance, con sus contadores. Los alumnos se cuentan ÚNICOS
// por división (un alumno cursa varias materias del mismo año, sumar students.length de
// cada materia lo contaría repetido) — de ahí el $setUnion sobre el $reduce que aplana.
router.get('/', async (req, res) => {
  if (!res.locals.user.school) return res.render('preceptor/no-scope', { motivo: 'sin-escuela' });
  if (!req.scopeDivisionIds.length) return res.render('preceptor/no-scope', { motivo: 'sin-cursos' });

  try {
    const divisiones = await Division.aggregate([
      { $match: { _id: { $in: req.scopeDivisionIds.map(oid) } } },
      { $lookup: { from: 'courses', localField: '_id', foreignField: 'division', as: 'cursos' } },
      { $project: {
          name: 1,
          materias: { $size: '$cursos' },
          alumnos: { $size: { $setUnion: [{ $reduce: {
              input: '$cursos.students', initialValue: [],
              in: { $concatArrays: ['$$value', '$$this'] },
          } }, []] } },
          docentes: { $size: { $setUnion: ['$cursos.owner', []] } },
      } },
      { $sort: { name: 1 } },
    ]);

    res.render('preceptor/dashboard', {
      divisions: divisiones,
      totals: {
        cursos:  divisiones.length,
        alumnos: divisiones.reduce((a, d) => a + d.alumnos, 0),
      },
      activePage: 'dashboard',
    });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).send('Error del servidor');
  }
});

/* ─── Detalle de un curso ────────────────────────────────────────────────── */
// Lo que pidió el usuario al hacer click en la tarjeta: materias con sus docentes, y la
// nómina de alumnos. Reusa el mismo servicio que el panel del directivo para que ambos
// paneles no puedan divergir en los números.
router.get('/divisions/:id', async (req, res) => {
  // Antes del alcance: con un id mal formado no hay curso que proteger, y 404 dice la verdad
  // (403 sugeriría que existe uno al que este preceptor no llega).
  if (idMalo(req, res, 'Curso no encontrado')) return;
  if (!inScope(req, req.params.id)) return res.status(403).send('Acceso denegado');

  try {
    const detalle = await getDivisionDetail(req.params.id);
    if (!detalle) return res.status(404).send('Curso no encontrado');

    res.render('preceptor/division-detail', {
      division: detalle.division,
      courses:  detalle.courses,
      students: detalle.students,
      stats:    detalle.stats,
      activePage: 'dashboard',
    });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).send('Error del servidor');
  }
});

/* ─── Alta de alumno en un curso ─────────────────────────────────────────── */
// Mismo comportamiento que el alta del admin (services/enrollment.js): crea la cuenta y
// la inscribe en TODAS las materias de la división, con enrollmentDates = ahora para que
// no le figuren las tareas que ya vencieron.
//
// El caso "el DNI ya existe" está contemplado igual que en /admin/users/create: el índice
// único {school, dni} solo permite una cuenta por DNI, así que si la persona ya está en el
// sistema no se crea otra — se le completa la matrícula en las materias que le falten.
router.post('/divisions/:id/students', async (req, res) => {
  if (idMalo(req, res, 'Curso no encontrado')) return;
  if (!inScope(req, req.params.id)) return res.status(403).json({ error: 'Acceso denegado' });

  try {
    const { name, email, password, dni } = req.body;
    const school = res.locals.user.school;

    if (!name || !name.trim())  return res.status(400).json({ error: 'El nombre es obligatorio' });
    if (!email || !email.trim()) return res.status(400).json({ error: 'El correo es obligatorio' });
    if (!password || password.length < 5) {
      return res.status(400).json({ error: 'La contraseña debe tener al menos 5 caracteres' });
    }
    const { value: trimmedDni, error: dniError } = normalizeDni(dni);
    if (dniError) return res.status(400).json({ error: dniError });

    const existing = await User.findOne({ school, dni: trimmedDni });
    if (existing) {
      // Ya existe con otro rol: no es un alumno al que le falte matrícula, es un choque
      // real de identidad. El preceptor no puede resolverlo — lo derivamos a un admin.
      if (existing.role !== 'student') {
        return res.status(409).json({
          error: `Este DNI ya pertenece a ${existing.name}, que no es alumno. Pedile a un administrador que lo revise.`,
        });
      }
      const enrolledIn = await enrollStudentInDivisionCourses(
        req, existing, req.params.id, school, 'alta-alumno-preceptor-dni-existente');
      return res.status(200).json({ user: existing, enrolledIn, existedAlready: true });
    }

    // El rol va fijo: un preceptor da de alta alumnos, nunca otro tipo de cuenta.
    const user = await User.create({
      name: name.trim(), email: email.trim(), password,
      role: 'student', school, dni: trimmedDni,
    });

    logAudit(req, 'user.create',
      [{ type: 'user', id: user._id, name: user.name }],
      { rol: 'student', email: user.email, via: 'preceptor' },
    );

    const enrolledIn = await enrollStudentInDivisionCourses(
      req, user, req.params.id, school, 'alta-alumno-preceptor');

    res.status(201).json({ user, enrolledIn, existedAlready: false });
  } catch (err) {
    if (err.code === 11000) return res.status(400).json({ error: 'El correo ya está registrado' });
    if (err.name === 'ValidationError') {
      return res.status(400).json({ error: Object.values(err.errors).map(e => e.message).join(', ') });
    }
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

/* ─── Perfil de un alumno ────────────────────────────────────────────────── */
// Datos editables + rendimiento. Las materias y entregas que se muestran son SOLO las de
// las divisiones a cargo: si el alumno además cursa algo fuera del alcance del preceptor
// (repitentes, materias de otro año), eso no es asunto suyo y no aparece.
router.get('/students/:id', async (req, res) => {
  if (idMalo(req, res, 'Alumno no encontrado')) return;
  try {
    const student = await User.findById(req.params.id)
      .select('_id name email dni active role school phone createdAt ' + CAMPOS_SELECT);
    if (!student) return res.status(404).send('Alumno no encontrado');
    if (student.role !== 'student') return res.status(404).send('El usuario no es alumno');
    if (!await alumnoEnAlcance(student._id, req.scopeDivisionIds)) {
      return res.status(403).send('Acceso denegado');
    }

    const courses = await Course.find({
      students: student._id,
      division: { $in: req.scopeDivisionIds.map(oid) },
    })
      .populate('owner', 'name')
      .populate('division', 'name')
      .select('_id name owner division');

    const courseIds = courses.map(c => c._id);
    const activities = await Activity.find({ course: { $in: courseIds } })
      .populate('course', 'name')
      .select('_id title description attachments course dueDate points grades')
      .sort({ createdAt: -1 });

    // «La abrió» (specs/encuesta-etapa1.spec.md, E1-A): la primera vez que el alumno abrió cada actividad.
    const aperturas = actividadAbierta.mapaDeAperturas(await ActivityView.find({
      student: student._id, activity: { $in: activities.map(a => a._id) },
    }).select('activity firstViewedAt viewCount').lean());

    const submissions = await Submission.find({
      student:  student._id,
      activity: { $in: activities.map(a => a._id) },
    }).select('activity createdAt updatedAt');
    const subByActivity = Object.fromEntries(submissions.map(s => [s.activity.toString(), s]));

    // Una fila por actividad de sus materias: entregó o no, tarde o no, y con qué nota.
    // Se compara updatedAt (último reenvío) contra dueDate — usar createdAt marcaría como
    // puntual a quien entregó a tiempo y después reenvió tarde.
    const entries = activities.map(act => {
      const sub = subByActivity[act._id.toString()];
      const g   = act.grades.find(x => x.student.toString() === student._id.toString());
      const normalized = g && act.points > 0
        ? Math.round(((g.points / act.points) * 10) * 10) / 10
        : null;
      return {
        activityTitle: act.title,
        courseName:    act.course?.name || '—',
        dueDate:       act.dueDate,
        submitted:     !!sub,
        submittedAt:   sub ? sub.createdAt : null,
        late:          !!(sub && act.dueDate && sub.updatedAt > act.dueDate),
        points:        g ? g.points : null,
        maxPoints:     act.points,
        normalized,
        apertura:      actividadAbierta.aperturaDe(aperturas, act._id),
        // «Ver la consigna»: solo lo que ya ve el alumno, sin entregas ni correcciones.
        consigna:      act.description || '',
        adjuntos:      (act.attachments || []).map(a => ({ name: a.name, url: a.url, type: a.type })),
      };
    });

    const calificadas = entries.filter(e => e.normalized !== null);
    const avg = calificadas.length
      ? Math.round((calificadas.reduce((a, e) => a + e.normalized, 0) / calificadas.length) * 10) / 10
      : null;

    // ── Datos para el bloque de matriculación ────────────────────────────────
    // Las acciones (sacar del curso, mover) son por CURSO, no por materia suelta: el alumno
    // cursa el año completo. Por eso las materias se agrupan por división y cada grupo trae
    // su propio conteo de entregas, que es lo que habilita o bloquea el botón de sacar.
    const porDivision = new Map();
    for (const c of courses) {
      const key = c.division?._id?.toString();
      if (!key) continue;
      if (!porDivision.has(key)) {
        porDivision.set(key, { _id: key, name: c.division.name, materias: 0 });
      }
      porDivision.get(key).materias++;
    }

    const matriculacion = await Promise.all(
      [...porDivision.values()].map(async (d) => {
        const { entregas, materias } = await contarEntregasEnDivision(
          student._id, d._id, res.locals.user.school);
        // Cuántas materias tiene la división en total, para poder mostrar "3 de 9"
        const totalMaterias = await Course.countDocuments({ division: oid(d._id) });
        return {
          ...d,
          totalMaterias,
          entregas,
          materiasConEntrega: materias,
          // Con entregas no se puede sacar ni mover: se perdería de vista trabajo ya hecho.
          bloqueado: entregas > 0,
        };
      })
    );

    // Cursos del alcance a los que se lo puede mover: todos menos los que ya cursa.
    const yaCursa = new Set(porDivision.keys());
    const destinos = (await Division.find({ _id: { $in: req.scopeDivisionIds.map(oid) } })
      .sort({ name: 1 }).select('_id name').lean())
      .filter(d => !yaCursa.has(d._id.toString()))
      .map(d => ({ _id: d._id.toString(), name: d.name }));

    // El último pedido de derivación al gabinete para este alumno, sea de quien sea.
    //
    // ⚠️ Es TODO lo que este panel sabe del SOE, y tiene que seguir siendo así: acá NO se
    // consulta si el alumno tiene legajo. Que el preceptor pueda deducir "a este chico lo
    // están siguiendo" mirando la ficha sería exactamente la filtración que el recorte de
    // acceso evita (decisión D4 de specs/soe-derivacion-y-linea-de-tiempo.spec.md).
    //
    // Se trae el último y no solo el pendiente: con el pedido ya resuelto, el preceptor
    // tiene que poder leer en qué quedó y la respuesta que le dejó el gabinete.
    const pedidoSoe = await SoeRequest.findOne({ student: student._id })
      .populate('solicitadaPor', 'name')
      .sort({ createdAt: -1 })
      .lean();

    res.render('preceptor/student-detail', {
      student,
      courses: courses.map(c => ({
        _id: c._id, name: c.name,
        teacher:  c.owner?.name    || '—',
        division: c.division?.name || '—',
      })),
      matriculacion,
      destinos,
      entries,
      pedidoSoe,
      soeAcceso,
      stats: {
        totalActividades: entries.length,
        entregadas: entries.filter(e => e.submitted).length,
        tardias:    entries.filter(e => e.late).length,
        avg,
      },
      activePage: 'dashboard',
    });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).send('Error del servidor');
  }
});

/* ─── Derivar un alumno al gabinete ──────────────────────────────────────── */
//
// El preceptor es el que ve al chico todos los días. Hasta el 2026-08-27 no tenía ninguna
// forma de avisarle al SOE dentro de la plataforma: el aviso viajaba por WhatsApp.
//
// Lo que crea acá es un PEDIDO, no un legajo. El gabinete lo toma o lo descarta — ese filtro
// es deliberado (decisión D2 de specs/soe-derivacion-y-linea-de-tiempo.spec.md): el legajo
// psicopedagógico lo abre quien lo va a escribir.
router.post('/students/:id/derivar-soe', async (req, res) => {
  if (idMalo(req, res, 'Alumno no encontrado')) return;
  try {
    const student = await User.findById(req.params.id).select('_id name role school');
    if (!student) return res.status(404).send('Alumno no encontrado');
    if (student.role !== 'student') return res.status(404).send('El usuario no es alumno');
    // La misma guarda que el resto de /students/:id. Sin esto alcanzaría con conocer el _id
    // de cualquier alumno de la escuela para meterle una observación en su legajo.
    if (!await alumnoEnAlcance(student._id, req.scopeDivisionIds)) {
      return res.status(403).send('Acceso denegado');
    }

    const motivo = (req.body.motivo || '').trim().slice(0, 2000);
    if (!motivo) return res.redirect(`/preceptor/students/${student._id}#soe`);

    // Un solo pedido pendiente por alumno: dos preceptores de turnos distintos pueden
    // derivar al mismo chico la misma semana. El chequeo es la primera barrera y da un
    // mensaje claro; el índice único parcial de SoeRequest es la red del click doble.
    const yaHay = await SoeRequest.findOne({ student: student._id, estado: 'pendiente' }).lean();
    if (yaHay) return res.redirect(`/preceptor/students/${student._id}#soe`);

    // La división para la bandeja del gabinete. Snapshot, como en SoeCase: es para listar
    // sin joins, y la autorización del otro lado no lo lee.
    const curso = await Course.findOne({
      students: student._id,
      division: { $in: req.scopeDivisionIds.map(oid) },
    }).select('division').lean();

    const pedido = await SoeRequest.create({
      student:  student._id,
      school:   res.locals.user.school,
      division: curso ? curso.division : null,
      motivo,
      urgencia: soeAcceso.URGENCIAS.includes(req.body.urgencia) ? req.body.urgencia : 'media',
      solicitadaPor: res.locals.user._id,
    });

    logAudit(req, 'soe.request_in',
      [{ type: 'user', id: student._id, name: student.name }],
      { urgencia: pedido.urgencia });

    res.redirect(`/preceptor/students/${student._id}#soe`);
  } catch (err) {
    // Choque del índice único parcial: alguien ganó la carrera. No es un error para el
    // usuario — el pedido que quería mandar ya está.
    if (err && err.code === 11000) return res.redirect(`/preceptor/students/${req.params.id}#soe`);
    logDeRuta(err, res);
    res.status(500).send('Error del servidor');
  }
});

/* ─── Mis derivaciones al SOE ────────────────────────────────────────────── */
//
// ⚠️ Esta pantalla NO es una ventana al legajo, y no puede convertirse en una. Muestra el
// motivo que escribió el propio preceptor, en qué quedó el pedido, y la `respuesta` que el
// gabinete le haya dejado — que es el único texto del SOE que llega hasta acá.
//
// El filtro es por `solicitadaPor`, no por división: son SUS pedidos. Un preceptor no tiene
// por qué ver a quién derivó el colega del otro turno.
//
// Sin sectionGuard propio: el del router (línea 50) resuelve solo qué sección corresponde al
// path, y 'preceptor_soe' está en el catálogo con path /preceptor/soe. Apagar la solapa desde
// /superadmin/roles apaga también esta ruta.
router.get('/soe', async (req, res) => {
  try {
    const pedidos = await SoeRequest.find({ solicitadaPor: res.locals.user._id })
      .populate('student', 'name avatar dni')
      .populate('division', 'name')
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    res.render('preceptor/soe', {
      activePage: 'soe',
      pedidos,
      soeAcceso,
    });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).send('Error del servidor');
  }
});

/* ─── Editar datos de un alumno ──────────────────────────────────────────── */
// Nombre, correo, DNI y teléfono. La contraseña NO se toca acá: resetearla quedó fuera del
// alcance del rol (decisión explícita del usuario) y sigue siendo cosa del admin.
router.post('/students/:id/edit', async (req, res) => {
  if (idMalo(req, res, 'Alumno no encontrado')) return;
  try {
    const student = await User.findById(req.params.id);
    if (!student) return res.status(404).json({ error: 'Alumno no encontrado' });
    if (student.role !== 'student') return res.status(403).json({ error: 'El usuario no es alumno' });
    if (!await alumnoEnAlcance(student._id, req.scopeDivisionIds)) {
      return res.status(403).json({ error: 'Acceso denegado' });
    }

    const { name, email, dni, phone } = req.body;
    if (!name || !name.trim())   return res.status(400).json({ error: 'El nombre es obligatorio' });
    if (!email || !email.trim()) return res.status(400).json({ error: 'El correo es obligatorio' });
    // El DNI también es obligatorio al editar: es la vía por la que se completa el dato en
    // las cuentas viejas que se crearon sin él.
    const { value: nuevoDni, error: dniError } = normalizeDni(dni);
    if (dniError) return res.status(400).json({ error: dniError });

    const cambios = [];
    if (name.trim() !== student.name)                 cambios.push('nombre');
    if (email.trim().toLowerCase() !== student.email) cambios.push('correo');
    if (nuevoDni !== student.dni)                     cambios.push('DNI');
    if ((phone ? String(phone).trim() : null) !== student.phone) cambios.push('teléfono');

    student.name = name.trim();
    student.dni  = nuevoDni;
    // setEmail()/setPhone() y no asignación directa: cambiar el dato BORRA su verificación, y
    // acá es donde más importa — el preceptor corrige el teléfono que le pasó la familia, y si
    // la marca verde sobreviviera al cambio quedaría certificando un número que nadie confirmó.
    // Ver la regla de oro en models/User.js.
    student.setEmail(email);
    student.setPhone(phone);
    await student.save({ validateModifiedOnly: true });

    // El doc vive cacheado 45s por worker: sin invalidar, el propio alumno seguiría viendo
    // sus datos viejos en el header hasta que expire el TTL.
    invalidateUser(student._id);

    if (cambios.length) {
      logAudit(req, 'user.edit',
        [{ type: 'user', id: student._id, name: student.name }],
        { campos: cambios.join(', '), via: 'preceptor' },
      );
    }

    res.json({ ok: true, user: student });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(400).json({ error: 'Ya existe otra cuenta con ese correo o DNI en la escuela' });
    }
    if (err.name === 'ValidationError') {
      return res.status(400).json({ error: Object.values(err.errors).map(e => e.message).join(', ') });
    }
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

/* ─── Sacar a un alumno de un curso ──────────────────────────────────────── */
// Lo desmatricula de TODAS las materias de esa división. No borra la cuenta ni sus datos:
// se lo puede volver a matricular después.
//
// Se BLOQUEA si ya entregó algo en ese curso (409), con el mismo criterio que rige para los
// docentes en `DELETE /courses/:id/students/:studentId`. Sacarlo escondería su trabajo y la
// corrección del docente sin dejar rastro de que existieron.
router.post('/students/:id/unenroll', async (req, res) => {
  if (idMalo(req, res, 'Alumno no encontrado')) return;
  try {
    const { divisionId } = req.body;
    if (!inScope(req, divisionId)) return res.status(403).json({ error: 'Ese curso no está a tu cargo' });

    const student = await User.findById(req.params.id);
    if (!student) return res.status(404).json({ error: 'Alumno no encontrado' });
    if (student.role !== 'student') return res.status(403).json({ error: 'El usuario no es alumno' });
    if (!await alumnoEnAlcance(student._id, req.scopeDivisionIds)) {
      return res.status(403).json({ error: 'Acceso denegado' });
    }

    const school = res.locals.user.school;
    const { entregas, materias } = await contarEntregasEnDivision(student._id, divisionId, school);
    if (entregas > 0) {
      return res.status(409).json({
        error: `No se puede sacar a ${student.name} de este curso: ya tiene ${entregas} entrega(s) ` +
               `en ${materias} materia(s). Si igual hay que moverlo, primero tiene que resolverlo un administrador.`,
      });
    }

    const removed = await unenrollStudentFromDivision(req, student, divisionId, school, 'preceptor-sacar-del-curso');
    if (!removed) return res.status(400).json({ error: 'El alumno no estaba matriculado en ese curso.' });

    res.json({
      ok: true, removed,
      mensaje: `${student.name} salió de ${removed} materia(s) del curso. La cuenta sigue activa.`,
    });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

/* ─── Mover a un alumno de un curso a otro ───────────────────────────────── */
// Lo saca de todas las materias del curso viejo y lo inscribe en todas las del nuevo.
// Ambos cursos tienen que estar a cargo del preceptor: mover a alguien a un curso que no
// administra sería sacárselo de encima hacia un lugar donde no puede seguirlo.
//
// Misma guarda de entregas que arriba, y por el mismo motivo: si ya entregó en el curso
// de origen, mudarlo dejaría ese trabajo colgado de una materia donde ya no figura.
router.post('/students/:id/move', async (req, res) => {
  if (idMalo(req, res, 'Alumno no encontrado')) return;
  try {
    const { fromDivisionId, toDivisionId } = req.body;
    if (!inScope(req, fromDivisionId)) return res.status(403).json({ error: 'El curso de origen no está a tu cargo' });
    if (!inScope(req, toDivisionId))   return res.status(403).json({ error: 'El curso de destino no está a tu cargo' });
    if (String(fromDivisionId) === String(toDivisionId)) {
      return res.status(400).json({ error: 'El curso de origen y el de destino son el mismo.' });
    }

    const student = await User.findById(req.params.id);
    if (!student) return res.status(404).json({ error: 'Alumno no encontrado' });
    if (student.role !== 'student') return res.status(403).json({ error: 'El usuario no es alumno' });
    if (!await alumnoEnAlcance(student._id, req.scopeDivisionIds)) {
      return res.status(403).json({ error: 'Acceso denegado' });
    }

    const school = res.locals.user.school;
    const { entregas, materias } = await contarEntregasEnDivision(student._id, fromDivisionId, school);
    if (entregas > 0) {
      return res.status(409).json({
        error: `No se puede mover a ${student.name}: ya tiene ${entregas} entrega(s) en ${materias} ` +
               'materia(s) del curso actual. Moverlo dejaría ese trabajo fuera de su legajo.',
      });
    }

    // El orden importa: primero sacar, después inscribir. Al revés, si las dos divisiones
    // compartieran alguna materia, el alta la sumaría y la baja la volvería a quitar.
    const removed  = await unenrollStudentFromDivision(req, student, fromDivisionId, school, 'preceptor-mover-origen');
    const enrolled = await enrollStudentInDivisionCourses(req, student, toDivisionId, school, 'preceptor-mover-destino');

    const destino = await Division.findById(toDivisionId).select('name').lean();
    res.json({
      ok: true, removed, enrolled,
      mensaje: `${student.name} pasó a ${destino?.name || 'el curso nuevo'}: ` +
               `salió de ${removed} materia(s) y quedó inscripto en ${enrolled}.`,
    });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

/* ─── Habilitar / deshabilitar la cuenta de un alumno ────────────────────── */
// Baja LÓGICA: active:false impide iniciar sesión pero no borra nada (ver middleware/auth.js).
// El borrado definitivo no está disponible para este rol.
router.post('/students/:id/toggle-active', async (req, res) => {
  if (idMalo(req, res, 'Alumno no encontrado')) return;
  try {
    const student = await User.findById(req.params.id);
    if (!student) return res.status(404).json({ error: 'Alumno no encontrado' });
    if (student.role !== 'student') return res.status(403).json({ error: 'El usuario no es alumno' });
    if (!await alumnoEnAlcance(student._id, req.scopeDivisionIds)) {
      return res.status(403).json({ error: 'Acceso denegado' });
    }

    // setActive y no una asignación: rehabilitar borra la marca de fusión (RN-18).
    student.setActive(student.active === false);
    await student.save({ validateModifiedOnly: true });
    invalidateUser(student._id);

    logAudit(req, 'user.toggle_active',
      [{ type: 'user', id: student._id, name: student.name }],
      { estado: student.active ? 'habilitado' : 'deshabilitado', via: 'preceptor' },
    );

    res.json({ ok: true, active: student.active });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

/* ─── Clases en vivo ──────────────────────────────────────────────────────── */
// Las salas abiertas de las divisiones a cargo. Mismas tarjetas que el panel de dirección
// (partials/live-cards.ejs), con dos diferencias que importan:
//
//   1. ALCANCE. Se filtra por req.scopeDivisionIds, que resuelve loadPreceptorScope. Un array
//      vacío significa "ninguna", jamás "todas" — getOpenSessions devuelve [] en ese caso.
//      Filtrar las tarjetas no alcanza por sí solo: entrar a la sala por URL también valida el
//      alcance, en Course.canWatchLive() (routes/rooms.js). Las dos barreras son necesarias.
//   2. INGRESO VISIBLE. El preceptor entra a la vista de todos: aparece su círculo y se avisa
//      en la sala. Es lo contrario del ingreso de dirección, y es a propósito: quien controla
//      la asistencia tiene que notarse. Eso lo decide el ROL en routes/rooms.js, no esta
//      pantalla — un directivo que entre desde acá sigue entrando en observación.

async function panelEnVivoPreceptor(school, scopeDivisionIds) {
  const opciones = { divisionIds: scopeDivisionIds };
  const [salas, cerradasHoy] = await Promise.all([
    liveRoom.getOpenSessions(school, opciones),
    liveRoom.getTodayClosed(school, opciones),
  ]);
  return { salas, cerradasHoy };
}

router.get('/en-vivo', async (req, res) => {
  if (!res.locals.user.school) return res.render('preceptor/no-scope', { motivo: 'sin-cursos' });

  try {
    const datos = await panelEnVivoPreceptor(res.locals.user.school, req.scopeDivisionIds);
    res.render('preceptor/en-vivo', {
      ...datos,
      ingreso:  res.locals.user.role === 'preceptor' ? 'visible' : 'observacion',
      scopeAll: res.locals.scopeAll,
      pollMs:   liveRoom.DIRECTIVO_POLL_MS,
      activePage: 'envivo',
    });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).send('Error del servidor');
  }
});

router.get('/en-vivo/poll', async (req, res) => {
  if (!res.locals.user.school) return res.json({ salas: [], cerradasHoy: [] });
  try {
    res.json(await panelEnVivoPreceptor(res.locals.user.school, req.scopeDivisionIds));
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

/* ─── Cuentas sin activar (specs/encuesta-etapa4.spec.md, E4-B) ─────────────── */
// SOLO LECTURA. Los alumnos de los cursos del preceptor que nunca entraron, los que no entran
// hace más de 14 días y las cuentas deshabilitadas. Nunca muestra ni imprime contraseñas.
async function datosCuentas(req, res, cursoElegido) {
  const enAlcance = req.scopeDivisionIds.map(String);
  const divisiones = await Division.find({ _id: { $in: enAlcance.map(oid) } }).select('_id name').sort({ name: 1 }).lean();
  const curso = enAlcance.includes(String(cursoElegido || '')) ? String(cursoElegido) : '';
  const nombreDiv = new Map(divisiones.map(d => [String(d._id), d.name]));
  const materias = await Course.find({ school: res.locals.user.school, division: { $in: (curso ? [curso] : enAlcance).map(oid) } })
    .select('_id division students').lean();
  const cursosDe = new Map();
  for (const c of materias) {
    const dn = nombreDiv.get(String(c.division)) || '—';
    for (const s of c.students || []) {
      const k = String(s);
      if (!cursosDe.has(k)) cursosDe.set(k, new Set());
      cursosDe.get(k).add(dn);
    }
  }
  const ids = [...cursosDe.keys()];
  const alumnos = ids.length
    ? await User.find({ _id: { $in: ids.map(oid) }, role: 'student' }).select('_id name email active lastSeen createdAt').lean()
    : [];
  // Huellas de uso anteriores a lastSeen (30/06/2026): entregó o abrió alguna actividad.
  const sinUltimo = alumnos.filter(a => !a.lastSeen).map(a => a._id);
  const huellas = new Set();
  if (sinUltimo.length) {
    const [subs, vistas] = await Promise.all([
      Submission.distinct('student', { student: { $in: sinUltimo } }),
      ActivityView.distinct('student', { student: { $in: sinUltimo } }),
    ]);
    for (const x of [...subs, ...vistas]) huellas.add(String(x));
  }
  const r = cuentasSinActivar.resumenCuentas({
    alumnos: alumnos.map(a => ({ ...a, cursos: [...(cursosDe.get(String(a._id)) || [])].sort() })),
    huellas,
  });
  return { divisiones, curso, ...r };
}

// GET /preceptor/cuentas?curso=<division>
router.get('/cuentas', async (req, res) => {
  if (!res.locals.user.school) return res.render('preceptor/no-scope', { motivo: 'sin-cursos' });
  try {
    const datos = await datosCuentas(req, res, req.query.curso);
    const url = `${req.protocol}://${req.get('host')}`;
    res.render('preceptor/cuentas', {
      ...datos,
      mensaje: cuentasSinActivar.mensajeFamilias({ escuela: res.locals.school?.name || 'la escuela', url }),
      activePage: 'cuentas',
    });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).send('Error del servidor');
  }
});

// GET /preceptor/cuentas/imprimir?curso=<division> — una tirita por alumno para recortar.
router.get('/cuentas/imprimir', async (req, res) => {
  if (!res.locals.user.school) return res.render('preceptor/no-scope', { motivo: 'sin-cursos' });
  try {
    const datos = await datosCuentas(req, res, req.query.curso);
    logAudit(req, 'preceptor.cuentas_imprimir', [], { curso: datos.curso || 'todos', alumnos: datos.filas.length });
    res.render('preceptor/cuentas-imprimir', {
      filas: datos.filas.filter(f => f.estado !== 'deshabilitada'),
      url: `${req.protocol}://${req.get('host')}`,
      escuela: res.locals.school?.name || '',
    });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).send('Error del servidor');
  }
});

/* ─── Asistencia de cada clase en vivo (specs/encuesta-etapa2.spec.md) ──────── */
// SOLO LECTURA: es una ayuda para el preceptor; la asistencia oficial sigue siendo la toma.
// GET /preceptor/en-vivo/clases?fecha=YYYY-MM-DD&curso=<division>&clase=<RoomSession>
router.get('/en-vivo/clases', async (req, res) => {
  if (!res.locals.user.school) return res.render('preceptor/no-scope', { motivo: 'sin-cursos' });
  try {
    const ahora = new Date();
    const fecha = dia.fechaValida(req.query.fecha, ahora);
    const enAlcance = req.scopeDivisionIds.map(String);
    const divisiones = await Division.find({ _id: { $in: enAlcance.map(oid) } }).sort({ name: 1 }).select('_id name').lean();
    const curso = enAlcance.includes(String(req.query.curso || '')) ? String(req.query.curso) : '';

    const sesiones = (await RoomSession.find({
      school: res.locals.user.school,
      division: { $in: (curso ? [curso] : enAlcance).map(oid) },
      openedAt: dia.ventanaDelDia(fecha),
    }).sort({ openedAt: 1 }).populate({ path: 'course', select: 'name owner students', populate: { path: 'owner', select: 'name' } })
      .populate('division', 'name').lean())
      .filter(s => dia.fechaDe(s.openedAt) === fecha && s.course);

    const presencias = sesiones.length
      ? await RoomPresence.find({ session: { $in: sesiones.map(s => s._id) } })
        .select('session user userRole firstSeenAt lastPingAt enMateriaAt msPresente').lean()
      : [];
    const porSesion = new Map();
    for (const p of presencias) {
      const k = String(p.session);
      if (!porSesion.has(k)) porSesion.set(k, []);
      porSesion.get(k).push(p);
    }

    const alumnosIds = [...new Set(sesiones.flatMap(s => (s.course.students || []).map(String)))];
    const alumnos = alumnosIds.length
      ? await User.find({ _id: { $in: alumnosIds.map(oid) }, active: { $ne: false } }).select('_id name').lean()
      : [];
    const alumnoPorId = new Map(alumnos.map(a => [String(a._id), a]));

    const clases = sesiones.map(s => {
      const deLaMateria = (s.course.students || []).map(id => alumnoPorId.get(String(id))).filter(Boolean);
      const r = asistenciaClases.resumenClase({ sesion: s, presencias: porSesion.get(String(s._id)) || [], alumnos: deLaMateria, ahora });
      return {
        id: String(s._id), materia: s.course.name, docente: s.course.owner?.name || '—',
        curso: s.division?.name || '—', divisionId: String(s.division?._id || s.division),
        desde: liveRoom.hora(s.openedAt), hasta: s.closedAt ? liveRoom.hora(s.closedAt) : '',
        enVivo: !s.closedAt, ...r, color: asistenciaClases.colorDeAsistencia(r.estuvieron, r.total),
      };
    });
    const elegida = clases.find(c => c.id === String(req.query.clase || '')) || null;
    if (req.query.clase && !elegida) return res.status(404).send('Clase no encontrada');

    res.render('preceptor/clases-en-vivo', {
      fecha, hoy: dia.fechaDe(ahora), anterior: dia.diaAnterior(fecha),
      siguiente: fecha < dia.fechaDe(ahora) ? dia.diaSiguiente(fecha) : null,
      divisiones, curso, clases, elegida, activePage: 'envivo',
    });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).send('Error del servidor');
  }
});

/* ─── Actividades del día ─────────────────────────────────────────────────── */
// Calendario del mes por curso: qué materias dejaron actividad cada día y cuáles no.
// SOLO LECTURA — no hay ni un POST acá, y no debe haberlo (ver la spec).
// Ver specs/actividades-en-clase.spec.md.

// GET /preceptor/actividades?division=<id>&mes=YYYY-MM
router.get('/actividades', async (req, res) => {
  if (!res.locals.user.school)      return res.render('preceptor/no-scope', { motivo: 'sin-escuela' });
  if (!req.scopeDivisionIds.length) return res.render('preceptor/no-scope', { motivo: 'sin-cursos' });

  try {
    // El curso pedido tiene que estar en el alcance; si no vino ninguno (o vino uno ajeno), se
    // usa el primero del alcance en vez de rechazar: es la pantalla de entrada de la solapa.
    const pedido    = req.query.division;
    const divisionId = inScope(req, pedido) ? String(pedido) : req.scopeDivisionIds[0];
    const mes        = actDia.mesValido(req.query.mes) ? req.query.mes : actDia.mesActual();

    const [divisiones, resumen] = await Promise.all([
      Division.find({ _id: { $in: req.scopeDivisionIds.map(oid) } }).select('name').sort({ name: 1 }).lean(),
      actDia.mesDeDivision(divisionId, mes),
    ]);

    res.render('preceptor/actividades', {
      divisiones,
      divisionId,
      division: divisiones.find(d => String(d._id) === String(divisionId)) || null,
      mes,
      mesNombre: actDia.nombreDelMes(mes),
      mesAnterior: actDia.mesAnterior(mes),
      mesSiguiente: actDia.mesSiguiente(mes),
      semanas: actDia.grillaDelMes(mes),
      porDia: resumen.porDia,
      totalMaterias: resumen.totalMaterias,
      hoy: liveRoom.diaEscolar(),
      scopeAll: res.locals.scopeAll,
      activePage: 'actividades',
    });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).send('Error del servidor');
  }
});

// GET /preceptor/actividades/:divisionId/dia/:fecha — el panel de la derecha, en JSON.
// Va por fetch y no recargando la pantalla: tocar día por día un mes entero con una recarga
// completa cada vez es justamente lo que hace que nadie use un calendario.
router.get('/actividades/:divisionId/dia/:fecha', async (req, res) => {
  // `:fecha` no se valida acá: no es un ObjectId, lo parsea el propio handler.
  if (idMalo(req, res, 'Curso no encontrado', { param: 'divisionId', como: 'json' })) return;
  if (!inScope(req, req.params.divisionId)) return res.status(403).json({ error: 'Acceso denegado' });
  if (!actDia.diaValido(req.params.fecha))  return res.status(400).json({ error: 'Fecha inválida' });

  try {
    res.json(await actDia.diaDeDivision(req.params.divisionId, req.params.fecha));
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

module.exports = router;
// Para routes/verificacion.js: la verificación asistida deja que el preceptor confirme el
// celular de un alumno, y tiene que respetar exactamente el mismo alcance que este panel.
// Mismo patrón que routes/backup.js con COLLECTIONS — una sola definición, varios consumidores.
module.exports.alumnoEnAlcance = alumnoEnAlcance;
