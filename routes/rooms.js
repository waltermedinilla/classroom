// Sala en vivo de una materia: presencia de los que están conectados + chat de la clase.
// Ver specs/sala-en-vivo.spec.md.
//
// Se monta en /courses (antes que routes/courses.js) y todas sus rutas cuelgan de
// /courses/:id/sala. No colisiona con el GET /courses/:id de aquel router —un path de un
// solo segmento no matchea— pero se monta primero para que el orden sea explícito.
//
// NOTA DE CARGA: el poll de esta ruta corre cada 4 segundos por cada persona que esté en una
// sala. Todo lo que se agregue acá adentro se multiplica por 25 alumnos. Las rutas de la sala
// están exceptuadas del generalLimiter en server.js (ver el comentario largo allá) y tienen
// su propio límite por usuario para la escritura.

const express  = require('express');
const mongoose = require('mongoose');
const multer   = require('multer');
const path     = require('path');
const fs       = require('fs');
const fsp      = require('fs/promises');
const crypto   = require('crypto');

const Course       = require('../models/Course');
const RoomSession  = require('../models/RoomSession');
const SALA_DISENOS_FIJO = require('../config/salaDisenos').DISENO_FIJO;
const RoomMessage  = require('../models/RoomMessage');
const RoomPresence = require('../models/RoomPresence');
// Solo para la preferencia de sonido de quien gestiona: se lee al ABRIR la sala y se escribe
// en /config (specs/sonido-chat-sala.spec.md, RN-05 y RN-06). El poll no la toca nunca.
const User         = require('../models/User');

const { requireAuth }        = require('../middleware/auth');
const { logAudit }           = require('../middleware/audit');
const { roomMessageLimiter, roomUploadLimiter, roomStudentImageLimiter,
        roomLatidoLimiter } = require('../middleware/rate-limits');
const { loadPreceptorScope } = require('../middleware/preceptor');
const { subirImagen, guardarImagenOptimizada, ImagenInvalidaError } = require('../middleware/image-upload');
const { EXT_IMAGENES } = require('../config/imagePresets');
const { logDeRuta, logRechazo } = require('../middleware/route-log');
const { SONIDO_DE_DEFAULT } = require('../public/js/salaSonido');
// Solo por el recorte de la extensión que se loguea al rechazar un formato (§ K de
// specs/correccion-de-entregas.spec.md, RN-47). Nada más del corrector entra a la sala.
const { extensionParaLog } = require('../public/js/correccion');
const live = require('../services/liveRoom');
const { courseCache, invalidateUser } = require('../middleware/cache');
const permisos = require('../services/cursoPermisos');
const salaStats = require('../services/salaStats');

// ── Transmisión en vivo ──────────────────────────────────────────────────────
// Módulo OPCIONAL y de dos ejes: la escuela lo prende y adentro se elige a qué docentes
// (config/modulos.js, D10 de specs/transmision-en-vivo.spec.md). Se despliega APAGADO.
const jwt   = require('jsonwebtoken');
const tx    = require('../services/transmision');
const medios = require('../services/mediaClient');
const aforo  = require('../media/aforo');
const Transmision = require('../models/Transmision');
const { moduloActivo, moduloActivoPara, alumnosEnVideollamadas } = require('../config/modulos');
const { TICKET_TTL_S, CUPO_ACTIVO } = require('../config/transmision');
const cupoTx = require('../services/transmisionCupo');

const router = express.Router();

// ── Almacenamiento de los adjuntos ───────────────────────────────────────────
//
// FUERA de /public, igual que las entregas de alumnos (routes/activities.js:28) y al revés
// que las imágenes de novedades. Es la decisión que sostiene todo lo demás de esta feature:
// un archivo servido como estático es público para cualquiera que tenga la URL, sin login y
// para siempre — o sea que "la docente lo eliminó" sería mentira, y la moderación de un chat
// de menores dejaría de significar algo. Acá cada pedido pasa por cargarSala y se revalida.
//
// Estructura: archivos/salas/{schoolId}/{courseId}/{sessionId}/{archivo}
// El directorio por SESIÓN no es cosmético: es lo que permite que la purga a los 3 meses
// borre de disco una clase entera con un solo rmdir, sin recorrer mensaje por mensaje.
// La constante vive en el servicio porque cleanup-rooms.js también la necesita.
const SALAS_BASE = live.SALAS_BASE;

// Nombre en disco: sin relación con el que subió el usuario. El nombre visible viaja en
// attachment.name, y separarlos evita de raíz los dos problemas del nombre original —
// colisiones ("foto.jpg" de dos clases) y path traversal en el propio nombre.
const nombreEnDisco = (ext) =>
  Date.now().toString(36) + crypto.randomBytes(4).toString('hex') + ext;

// Busboy (multer) decodifica los headers multipart como latin1, pero los navegadores mandan
// el nombre en UTF-8: sin esto, "Guía de estudio.pdf" llega como "GuÃ­a de estudio.pdf".
// Mismo arreglo que routes/activities.js:45 — está duplicado a propósito y no compartido,
// para no crear una dependencia entre dos routers por cuatro líneas.
const arreglarNombre = (s) => Buffer.from(String(s || ''), 'latin1').toString('utf8');

// Roles que entran a mirar SIN aparecer en la sala. Solo el equipo directivo, y solo si no
// son además docentes de esa materia (en ese caso entran como docentes, visibles).
// El preceptor NO está acá a propósito: su ingreso es siempre visible (ver el comentario de
// resolverModo).
const OBSERVER_ROLES = ['directivo', 'admin', 'superadmin'];

// ── Helpers de respuesta ─────────────────────────────────────────────────────

// El usuario autenticado. Vive en res.locals (lo pone middleware/auth.js), no en req.
const usuario = (req) => req.res.locals.user;

// Mismo criterio que middleware/sections.js: la sala es toda fetch(), así que un rechazo
// tiene que llegar como JSON cuando se lo pide por JSON, y como texto cuando es una navegación.
function fallar(req, res, status, mensaje) {
  // Todo rechazo de la sala queda registrado en `warn`. Antes no dejaba NADA: el 2026-08-11
  // una docente no pudo compartir una foto de iPhone y del lado del servidor no había una
  // sola línea que lo dijera, porque esto responde con `res.json()` sin lanzar excepción y
  // el manejador global de errores nunca se entera. El log vacío parecía "no pasó nada".
  logRechazo(res, status, mensaje);
  if (req.accepts('json') && !req.accepts('html')) {
    return res.status(status).json({ error: mensaje });
  }
  return res.status(status).send(mensaje);
}

// ── Carga del curso y resolución de permisos ─────────────────────────────────

// Resuelve el alcance del preceptor SOLO cuando hace falta. loadPreceptorScope consulta
// todas las divisiones de la escuela para los roles sin límite, y esto corre en cada poll:
// llamarlo para un alumno sería una query de más cada 4 segundos, por alumno.
function scopeSiEsPreceptor(req, res, next) {
  if (res.locals.user?.role !== 'preceptor') {
    req.scopeDivisionIds = [];
    return next();
  }
  return loadPreceptorScope(req, res, next);
}

// Carga el curso de :id y decide si este usuario puede estar en su sala.
// Deja en req: course, esAlumno, esGestor (puede abrir/cerrar/moderar), modo.
// El curso de la sala: del cache si está, de la base si no.
//
// ⭐ ESTA ES LA FUNCIÓN QUE SOSTIENE LA ESCALA (RN-1 de specs/sala-en-vivo-escala.spec.md).
// Las cuatro queries de acá abajo corrían en CADA poll, o sea cada 4 segundos por cada persona
// que estuviera en una sala: 11,4 ms medidos, que a 30 salas de 30 alumnos son ~2,6 núcleos
// saturados resolviendo una y otra vez una lista de alumnos que no cambia en toda la hora.
//
// `.lean()` no es un detalle de velocidad, es LA CONDICIÓN para poder cachear esto: un
// documento de Mongoose es mutable y acá se comparte entre requests concurrentes. Por eso los
// permisos se preguntan con las funciones puras de services/cursoPermisos.js y no con los
// métodos del schema — ahí está escrito por qué `Course.hydrate()` no es la salida.
//
// La invalidación NO está acá: vive en models/Course.js, enganchada al schema, para que la
// cubran todos los caminos de escritura y no una lista que haya que mantener a mano.
async function cursoDeLaSala(id) {
  const clave    = String(id);
  const cacheado = courseCache.get(clave);
  if (cacheado) return cacheado;

  // El select tiene que traer school y division además de owner/coTeachers: puedeGestionar y
  // puedeMirarEnVivo los necesitan, y sin ellos el chequeo falla por omisión.
  const course = await Course.findById(clave)
    .populate('students', 'name avatar dni')
    .populate('division', 'name')
    .populate('owner', 'name')
    .lean();
  if (!course) return null;

  // Mismo orden que la solapa Personas (routes/courses.js): los nombres se cargan como
  // "APELLIDO, Nombre", así que ordenar por el string completo alcanza.
  //
  // Se ordena UNA sola vez, al entrar al cache. Antes se reordenaban los 30 alumnos quince
  // veces por minuto y por persona, para obtener siempre exactamente el mismo resultado.
  course.students.sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));

  courseCache.set(clave, course);
  return course;
}

async function cargarSala(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return fallar(req, res, 404, 'Curso no encontrado');
    }

    // ¿Va a salir del cache? Se pregunta ANTES, porque `cursoDeLaSala` no lo dice y esto es un
    // lookup en un Map, gratis. Es el contador de efectividad de RN-1 en /superadmin/monitor.
    req.cursoDelCache = courseCache.get(String(req.params.id)) !== undefined;

    const course = await cursoDeLaSala(req.params.id);
    if (!course) return fallar(req, res, 404, 'Curso no encontrado');

    const user      = res.locals.user;
    const esAlumno  = course.students.some(s => s._id.toString() === req.userId);
    const esGestor  = permisos.puedeGestionar(course, user);
    const puedeVer  = esAlumno || permisos.puedeMirarEnVivo(course, user, req.scopeDivisionIds || []);

    if (!puedeVer) return fallar(req, res, 403, 'Acceso denegado');

    req.course   = course;
    req.esAlumno = esAlumno;
    req.esGestor = esGestor;
    next();
  } catch (err) {
    next(err);
  }
}
// ¿Este usuario puede pedir el modo observación?
// EL MODO LO DECIDE EL ROL, NO LA URL. `?modo=observacion` solo tiene efecto para el equipo
// directivo; para cualquier otro rol se ignora. Si el parámetro por sí solo habilitara el
// modo silencioso, cualquiera que lo descubriera podría espiar sin aparecer — y el preceptor,
// cuyo ingreso tiene que verse (es quien controla la asistencia: su trabajo es que se note
// que está mirando), podría esconderse escribiéndolo a mano.
function puedeObservar(req) {
  if (req.esAlumno || req.esGestor) return false;
  return OBSERVER_ROLES.includes(usuario(req).role);
}

// Resuelve el modo REAL y lo deja en req.modo. Setea 'observacion' cuando el usuario es del
// equipo directivo y todavía no dejó rastro en la sala.
//
// El criterio es la PRESENCIA en la base, no el query param. Derivar el modo de la URL era un
// agujero: el POST de un mensaje no lleva `?modo=observacion`, así que el mismo directivo que
// estaba mirando en silencio pasaba a contar como visible y podía escribir — quedando
// "presente" para el curso sin haberse presentado nunca. La presencia, en cambio, es la misma
// para todas las rutas y es exactamente lo que crea el botón "Presentarme".
//
// Efecto secundario buscado: quien ya se presentó no puede volver a esconderse en esa sesión
// aunque agregue el parámetro a mano. Ya lo vieron; ocultarlo después sería peor.
async function aplicarModo(req, session) {
  req.modo = 'visible';
  if (!session || !puedeObservar(req)) return req.modo;
  const presente = await RoomPresence.exists({ session: session._id, user: usuario(req)._id });
  if (!presente) req.modo = 'observacion';
  return req.modo;
}

// ── Sesión actual ────────────────────────────────────────────────────────────

// Devuelve la sesión abierta de la materia, aplicando el autocierre por inactividad.
//
// El autocierre se evalúa acá, de forma perezosa, y no con un setInterval: PM2 corre dos
// workers, así que un timer se ejecutaría dos veces y sería otra forma de que la app se pise
// a sí misma en cluster. Cada poll ya pasa por acá, que es todo el disparador que hace falta.
async function sesionAbierta(courseId) {
  const session = await live.primeraAbierta(courseId);
  if (!session) return null;
  if (live.shouldAutoClose(session)) {
    await live.closeSession(session, null, { auto: true });
    return null;
  }
  return session;
}

// El contexto plano que consumen las reglas de permiso de la sala.
//
// Las reglas viven en services/liveRoom.js desde el 2026-08-19 —antes `puedeEscribir` estaba
// acá suelta— porque se componen entre ellas y porque así se testean sin levantar Express.
// Este helper es todo lo que queda del lado del router: traducir `req` a datos.
const ctxSala = (req) => ({
  esGestor: req.esGestor,
  esAlumno: req.esAlumno,
  modo:     req.modo,
  userId:   req.userId,
});

// El mismo contexto, más lo que necesitan las reglas de la transmisión.
//
// `habilitado` es la respuesta del SEGUNDO EJE del módulo (¿este docente en particular puede
// transmitir?). Se resuelve acá, en la ruta, y se le pasa hecho al servicio: las reglas de
// services/transmision.js son puras y no consultan la escuela.
//
// ⭐ Ojo con el sujeto: la pregunta se le hace a QUIEN EMITE. Un alumno nunca necesita estar
// habilitado para mirar a su profesora — ver el comentario largo de moduloActivoPara().
//
// Hay DOS módulos que emiten por el mismo proceso de medios: `transmision` (voz, pantalla y
// cámara) y `hablar` (solo la voz, specs/sala-hablar.spec.md). Quien tiene el de video tiene
// también la voz: transmitir incluye el micrófono.
const puedeVideo = (req) => moduloActivoPara(req.res.locals.school, usuario(req), 'transmision');
const puedeVoz   = (req) => puedeVideo(req)
  || moduloActivoPara(req.res.locals.school, usuario(req), 'hablar');

const ctxTx = (req) => ({
  ...ctxSala(req),
  esPersonal: !req.esAlumno && !req.esGestor,
  habilitado: puedeVoz(req),
  // Lo que la escuela permite a sus alumnos (specs/videollamadas-permisos.spec.md).
  alumnos:    alumnosEnVideollamadas(req.res.locals.school),
});

// ¿Esta escuela tiene alguno de los dos módulos? Se usa para no pintar ni contestar nada donde
// no existe. Con los dos apagados, la sala es byte a byte la de siempre.
const hayTransmision = (req) => moduloActivo(req.res.locals.school, 'transmision')
  || moduloActivo(req.res.locals.school, 'hablar');

// El estado de la transmisión para el poll, más qué botones puede ver el docente: "Hablar"
// (cualquiera de los dos módulos) y "Transmitir" (solo el de video).
function transmisionParaCliente(req, session, extra) {
  const e = tx.estadoParaCliente(session, ctxTx(req), extra);
  e.puedoAbrirVoz   = !!req.esGestor && puedeVoz(req);
  e.puedoAbrirVideo = !!req.esGestor && puedeVideo(req);
  return e;
}

// Payload que consume la vista. Es la ÚNICA forma de la sala: la usan el render inicial y el
// poll, para que no puedan divergir.
// Qué parte de la presencia viaja en esta respuesta. RN-2 de specs/sala-en-vivo-escala.spec.md.
//
// El bloque completo son 4.981 bytes medidos (36 alumnos) y salía en CADA poll, aunque no
// hubiera cambiado nada. `vista` es la huella que el navegador dice tener: si coincide, se le
// manda solo lo que no puede faltarle.
//
// ⭐ LOS CONTADORES VAN SIEMPRE. `presentes` y `total` son 30 bytes y son los que sostienen el
// cartel "N de M presentes" que pinta pintarEstado() en cada vuelta. Si la clave `presencia`
// pudiera venir vacía, esa línea se quedaría sin dato y habría que enseñarle al navegador a
// recordar dos cosas en vez de una. Lo que se ahorra son las DOS LISTAS, que es donde están
// los bytes.
//
// La forma sigue siendo una sola: `presencia` es SIEMPRE un objeto con `presentes` y `total`.
// Lo que puede faltar son `conectados` y `ausentes`, y su ausencia quiere decir exactamente
// "las que ya tenés". El render inicial no manda huella, así que siempre recibe todo.
function presenciaParaCliente(presencia, vista) {
  const presenciaVer = live.huellaDePresencia(presencia);
  const sinCambios   = !!vista && vista === presenciaVer;
  return {
    presencia: sinCambios
      // `asistieron` es el segundo número del cartel ("18 en la sala · 24 de 25 asistieron",
      // specs/sala-presencia-en-actividad.spec.md): va siempre por lo mismo que los otros dos.
      ? { presentes: presencia.presentes, total: presencia.total, asistieron: presencia.asistieron }
      : presencia,
    presenciaVer,
  };
}

async function estadoDeSala(req, session, since = 0, presenciaVista = null) {
  const course = req.course;

  if (!session) {
    return {
      estado: 'cerrada', sessionId: null, seq: 0, puedoEscribir: false,
      puedoCompartirImagen: false,
      mensajes: [],
      settings: {
        studentsCanWrite: true, reactionsOn: true, studentsCanShareImages: true,
        sonido: false, sonidoDe: SONIDO_DE_DEFAULT,
        // Sala cerrada: el docente ve el diseño con el que va a abrir (su preferencia), así lo
        // puede elegir antes de empezar. El resto, Clásico: no hay clase que seguir — salvo
        // con un diseño fijo (config/salaDisenos.js), que vale para todos y en todo momento.
        diseno: (req.esGestor || SALA_DISENOS_FIJO)
          ? live.disenoEfectivo({ guardado: req.res && req.res.locals.user && req.res.locals.user.salaDiseno })
          : 'clasico',
      },
      apertura: null,
      ...presenciaParaCliente({
        presentes: 0, total: course.students.length, asistieron: 0,
        conectados: [], estuvieron: [], ausentes: [],
      }, presenciaVista),
      // Una forma SOLA, también con la sala cerrada: el navegador no tiene que preguntarse si
      // la clave existe. Mismo criterio que el resto de este objeto.
      transmision: hayTransmision(req) ? transmisionParaCliente(req, null) : null,
    };
  }

  // since = 0 (primera carga) trae los últimos 100 y no la conversación entera: una clase
  // larga puede tener cientos de mensajes y nadie sube a leer el principio.
  const query = { session: session._id };
  let mensajes;
  if (since > 0) {
    mensajes = await RoomMessage.find({ ...query, seq: { $gt: since } }).sort({ seq: 1 });

    // Cuánto esperó cada mensaje desde que se escribió hasta que se lo llevan. Es la métrica
    // de "tarda" del monitor (specs/monitor-sala-escala.spec.md), y sale de una resta contra
    // el `createdAt` que ya está acá.
    //
    // ⚠️ SOLO con `since > 0`. Con `since = 0` esto trae los últimos 100 mensajes de la clase,
    // que pueden tener horas: no es demora de entrega, es historial, y mezclarlos convertiría
    // el p95 en ruido.
    if (mensajes.length) {
      const ahoraMs = Date.now();
      req._entregasMs = mensajes.map(m => ahoraMs - new Date(m.createdAt).getTime());
    }
  } else {
    mensajes = (await RoomMessage.find(query).sort({ seq: -1 }).limit(100)).reverse();
  }

  const presences = await RoomPresence.find({ session: session._id }).lean();
  const presencia = live.presenceSummary(presences, course.students);

  // Estado de la transmisión. `null` cuando la escuela no tiene el módulo: el navegador no
  // pinta nada y no se entera de que existe.
  //
  // El número de espectadores lo sabe el proceso de medios, no la base. Va con cache de 3 s
  // (services/mediaClient.js) porque esto corre en el poll, y con el proceso caído devuelve 0
  // en vez de romper: la sala tiene que seguir funcionando entera (RN-10).
  let transmision = null;
  if (hayTransmision(req)) {
    const espectadores = session.transmision?.activa
      ? await medios.espectadoresDeSala(session._id)
      : 0;
    transmision = transmisionParaCliente(req, session, {
      espectadores,
      docenteNombre: course.owner?.name || '',
    });
  }

  const ctx = ctxSala(req);
  return {
    estado:    'abierta',
    sessionId: String(session._id),
    seq:       session.lastSeq,
    transmision,
    puedoEscribir: live.puedeEscribir(session, ctx),
    // Va en el estado y no se decide en el navegador: cuando la docente apaga el interruptor,
    // el botón de la cámara se le va de la pantalla a los alumnos en el poll siguiente, sin
    // que nadie recargue (RN-A6). Y es el MISMO cálculo que autoriza el POST, así que el botón
    // no puede quedar prometiendo algo que el servidor va a rechazar.
    puedoCompartirImagen: live.puedeCompartirImagen(session, ctx),
    // El diseño viaja YA filtrado (specs/sala-disenos.spec.md): un diseño que no está listo o el
    // freno de mano puesto llegan como Clásico, y el navegador nunca pinta una clase que no existe.
    settings:  settingsParaCliente(session.settings),
    // Para la cabecera de los diseños nuevos ("Clase del jueves 24/09 · desde las 08:02"). Son
    // dos strings formateados en la zona de la escuela, igual que la hora de los mensajes.
    apertura:  aperturaParaCliente(session.openedAt),
    ...presenciaParaCliente(presencia, presenciaVista),
    mensajes:  mensajes.map(m => serializarMensaje(m, { ...ctx, courseId: course._id, salaAbierta: true })),
  };
}

// Los settings de la sesión como salen al cliente: los mismos de siempre, con el diseño ya
// pasado por disenoEfectivo(). Se copia el objeto en vez de tocar el subdocumento de mongoose:
// esto corre en el poll y no puede marcar la sesión como modificada.
function settingsParaCliente(settings) {
  const s = settings && typeof settings.toObject === 'function' ? settings.toObject() : { ...(settings || {}) };
  s.diseno = live.disenoEfectivo({ guardado: s.diseno });
  return s;
}

function aperturaParaCliente(openedAt) {
  if (!openedAt) return null;
  const d = new Date(openedAt);
  if (Number.isNaN(d.getTime())) return null;
  const dia = String(live.fechaDia(d)).split(',')[0];          // "jueves"
  const fecha = String(live.fechaCorta(d)).slice(0, 5);        // "24/09"
  return {
    dia:   `${dia} ${fecha}`,
    desde: live.hora(d),
    hoy:   live.diaEscolar(d) === live.diaEscolar(),
    // Para el reloj de la clase del diseño C: el navegador cuenta desde acá.
    inicio: d.toISOString(),
  };
}

// Datos del adjunto que SÍ salen al cliente. `attachment.path` no está en la lista y no puede
// estarlo: es la ruta en disco, y lo único que el navegador necesita es la URL de la ruta
// autenticada. Un adjunto borrado no devuelve nada — ni el nombre del archivo, que en un
// contexto de moderación puede ser justamente el problema.
function serializarAdjunto(m, courseId) {
  if (m.kind !== 'image' && m.kind !== 'file') return null;
  if (m.deletedAt) return null;
  const a = m.attachment || {};
  return {
    nombre: a.name || 'archivo',
    ext:    live.etiquetaExt(a.ext),
    peso:   live.pesoLegible(a.bytes),
    ancho:  a.width  || null,
    alto:   a.height || null,
    url:    `/courses/${courseId}/sala/archivos/${m._id}`,
  };
}

// La cita que sale al cliente. El snapshot ya está guardado en el mensaje (ver replySchema en
// models/RoomMessage.js), así que esto no consulta nada: solo decide qué se muestra.
//
// Un original borrado NO devuelve su texto, aunque el snapshot lo tenga: `reply.borrado` lo
// marca en el momento del borrado (live.apagarCitasDe). Si la cita devolviera el extracto
// igual, borrar un mensaje ofensivo no lo sacaría de ningún lado — seguiría leyéndose en cada
// respuesta que lo citaba.
function serializarCita(m) {
  const r = m.reply;
  if (!r || !r.to) return null;
  return {
    id:       String(r.to),
    seq:      r.seq ?? null,
    autor:    r.autor || '—',
    extracto: r.borrado ? 'Mensaje eliminado' : (r.extracto || ''),
    kind:     r.kind || 'text',
    borrado:  !!r.borrado,
  };
}

// `ctx` lleva { esGestor, esAlumno, modo, userId, courseId, salaAbierta }. Pasó de tres
// parámetros sueltos a un objeto cuando `puedoBorrar` sumó el cuarto y el quinto: con
// posicionales, las cinco llamadas de este archivo se equivocaban de orden tarde o temprano.
function serializarMensaje(m, ctx) {
  const { userId, courseId } = ctx;
  const borrado   = !!m.deletedAt;
  const esAdjunto = m.kind === 'image' || m.kind === 'file';
  return {
    id:    String(m._id),
    seq:   m.seq,
    kind:  m.kind,
    autor: m.kind === 'system' ? '' : (m.authorName || '—'),
    rol:   m.authorRole || '',
    esMio: String(m.author) === String(userId),
    // Quién puede borrar ESTE mensaje lo decide el servidor y no la vista, porque la regla ya
    // no es "soy la docente": el autor borra lo suyo mientras la sala esté abierta (RN-B1).
    // Con la regla repetida en el navegador, alcanzaba con que una de las dos copias quedara
    // vieja para mostrar un botón que responde 403.
    puedoBorrar: live.puedeBorrarMensaje(m, ctx, { salaAbierta: !!ctx.salaAbierta }),
    // A quién le contesta este mensaje, si le contesta a alguien. Un mensaje ya borrado no
    // manda su cita: el hueco dice "Mensaje eliminado" y colgarle de quién era la respuesta
    // sería devolver por la ventana parte de lo que se acaba de sacar.
    respuesta: borrado ? null : serializarCita(m),
    // El texto original se conserva en la base (es lo que permite reconstruir qué pasó si
    // hubo un problema), pero NO se manda al cliente una vez borrado. Un adjunto borrado dice
    // qué era —imagen o archivo— y nada más: el hueco en la conversación tiene que leerse.
    texto:   borrado
      ? (esAdjunto ? (m.kind === 'image' ? 'Imagen eliminada' : 'Archivo eliminado') : 'Mensaje eliminado')
      : m.text,
    borrado,
    adjunto: serializarAdjunto(m, courseId),
    // Actividad a la que apunta el aviso, si es uno de esos. La URL se arma acá y no en el
    // cliente por el mismo motivo que la hora: que el formato de las rutas de la app lo
    // decida un solo lugar. Un mensaje borrado no la manda — el hueco no lleva botón.
    actividad: (m.activity && !borrado)
      ? { id: String(m.activity), url: `/courses/${courseId}?actividad=${m.activity}` }
      : null,
    // Texto ya formateado ("14:05"), NO la fecha cruda. La hora la fija el servidor con la
    // zona de la escuela: si la manda cruda, cada navegador la interpreta con la zona horaria
    // que tenga configurada la máquina y el mismo mensaje aparece a una hora distinta en cada
    // pantalla del aula. Ver el comentario de TZ en services/liveRoom.js.
    hora:    live.hora(m.createdAt),
    reacciones: (m.reactions || []).map(r => ({
      emoji: r.emoji,
      n:     r.users.length,
      mia:   r.users.some(u => String(u) === String(userId)),
    })),
  };
}

router.use('/:id/sala', requireAuth, scopeSiEsPreceptor, cargarSala);

// ── Vista ────────────────────────────────────────────────────────────────────

// GET /courses/:id/sala — la sala como página propia.
// Existe además de la solapa de la materia porque dirección y preceptoría NO tienen acceso a
// GET /courses/:id (y no deben tenerlo): entran acá, que renderiza el mismo partial.
router.get('/:id/sala', async (req, res, next) => {
  try {
    const session = await sesionAbierta(req.course._id);
    await aplicarModo(req, session);

    // Ingreso del personal a una sala abierta.
    if (session && !req.esAlumno && !req.esGestor) {
      // El parámetro solo decide para quien PODRÍA observar y todavía no se hizo ver: si ya
      // tiene presencia, aplicarModo ya devolvió 'visible' y acá no se esconde.
      const quiereObservar = req.query.modo === 'observacion' && req.modo === 'observacion';
      if (quiereObservar) {
        // No toca la presencia ni anuncia nada: para la clase, nadie entró. Queda el registro
        // de auditoría, que es el único lugar donde consta.
        logAudit(req, 'room.observe',
          [{ type: 'course', id: req.course._id, name: req.course.name }],
          { sessionId: String(session._id), docente: req.course.owner?.name || '' });
      } else {
        await anunciarIngreso(req, session);
        req.modo = 'visible';
      }
    }

    const estado = await estadoDeSala(req, session);
    res.render('rooms/standalone', {
      course: req.course,
      sala:   estado,
      modo:   req.modo,
      esGestor: req.esGestor,
      esAlumno: req.esAlumno,
      emojis: live.EMOJIS,
      pollMs: live.POLL_MS,
    });
  } catch (err) { next(err); }
});

// Marca la presencia del personal (preceptoría, o dirección que se presentó) y lo anuncia una
// sola vez. El `creada` de touchPresence es lo que evita que cada F5 meta otro aviso.
async function anunciarIngreso(req, session) {
  const { creada } = await live.touchPresence(session, usuario(req));
  if (creada) {
    const quien = usuario(req);
    const rol   = live.ROLE_LABELS[quien.role] || 'el equipo de la escuela';
    await live.systemMessage(session, `${quien.name}, de ${rol.toLowerCase()}, ingresó a la sala.`);
    logAudit(req, 'room.join_staff',
      [{ type: 'course', id: req.course._id, name: req.course.name }],
      { sessionId: String(session._id) });
  }
}

// ── Poll ─────────────────────────────────────────────────────────────────────

// GET /courses/:id/sala/poll?since=N — el latido de la sala.
// Es la ruta más caliente de la feature: corre cada 4 s por cada persona conectada.
router.get('/:id/sala/poll', async (req, res, next) => {
  // ── Reloj de fases (specs/monitor-sala-escala.spec.md) ────────────────────
  //
  // El panel decía "78 ms por poll" y no había forma de saber a dónde se iban. Sin el desglose
  // había que ADIVINAR entre "es Mongo" y "es el event loop", y llevan a arreglos opuestos: uno
  // se ataca con índices o menos queries, el otro con CPU o con menos trabajo por request.
  //
  // Son tres relojes más por poll: nanosegundos. Lo que NO cubren —la espera para volver de
  // cada await cuando el proceso está ocupado— queda en el "resto", y ese es el dato
  // interesante: resto alto con Mongo bajo significa contención, no base lenta.
  const t0 = process.hrtime.bigint();
  const ms = (desde) => Number(process.hrtime.bigint() - desde) / 1e6;
  try {
    const tSesion = process.hrtime.bigint();
    const session = await sesionAbierta(req.course._id);
    const since   = Math.max(0, parseInt(req.query.since, 10) || 0);
    await aplicarModo(req, session);
    const msSesion = ms(tSesion);

    // La presencia se registra en el poll, no en el render: así el que deja la pestaña
    // abierta sigue contando como presente y el que la cierra desaparece solo.
    // En observación NO se registra: es lo que hace que dirección no aparezca.
    //
    // `escrito` dice si esta vuelta llegó a tocar la base o si RN-3 la frenó por tener el ping
    // todavía fresco. Es lo único que se agrega acá, y es para la telemetría de más abajo.
    const tPresencia = process.hrtime.bigint();
    let presenciaEscrita = false;
    if (session && req.modo !== 'observacion') {
      const r = await live.touchPresence(session, usuario(req));
      presenciaEscrita = !!r.escrito;
    }
    const msPresencia = ms(tPresencia);

    // `pv` es la huella de la presencia que el navegador ya tiene pintada (RN-2). El render
    // inicial no la manda, y por eso siempre recibe el bloque entero.
    const tEstado = process.hrtime.bigint();
    const estado = await estadoDeSala(req, session, since, req.query.pv || null);
    const msEstado = ms(tEstado);

    // Se serializa acá y no en res.json() para saber el peso exacto de la respuesta sin
    // serializarla dos veces. Es el MISMO JSON.stringify que iba a hacer res.json().
    const tCuerpo  = process.hrtime.bigint();
    const cuerpo   = JSON.stringify(estado);
    const msCuerpo = ms(tCuerpo);

    // ── Telemetría de la sala (specs/monitor-sala-escala.spec.md) ────────────
    //
    // ⚠️ ESTA ES LA RUTA MÁS CALIENTE DE LA APP. Lo que se agrega acá son incrementos de
    // enteros en memoria: sin I/O, sin await, sin JSON. La base se toca una vez por minuto y
    // por worker, no una vez por poll. Medido: 0,001 ms por poll.
    //
    // ⚠️⚠️ SE MIDE ACÁ Y NO EN `res.on('finish')`, y la diferencia no es cosmética. `finish`
    // dispara cuando la respuesta terminó de SALIR POR LA RED: con 245 ms hasta Alemania eso
    // mide el viaje, no el trabajo del servidor. Medido en producción el 2026-09-08: daba
    // 137 ms de promedio cuando el handler real cuesta ~4. La tarjeta dice "dentro del
    // servidor", así que tiene que medir eso.
    salaStats.registrarPoll({
      ms: ms(t0),

      // El desglose. La suma de las cuatro NO da el total: la diferencia es el "resto", y es
      // lo que delata contención del event loop — tiempo esperando, no trabajando.
      msSesion, msPresencia, msEstado, msCuerpo,

      // El peso de la respuesta, sin comprimir.
      //
      // ⚠️ DOS CAMINOS DESCARTADOS, medidos el 2026-09-08, para que nadie los reintente:
      //   · `Content-Length`: `compression()` se lo saca a toda respuesta que comprime, así
      //     que la mayoría de los polls reportaba 0 y el promedio daba 44 bytes en vez de 570.
      //   · el delta de `socket.bytesWritten`: al terminar el handler zlib todavía no volcó,
      //     así que también daba casi cero.
      //
      // Serializar a mano no cuesta nada extra: `res.json()` iba a hacer exactamente el mismo
      // `JSON.stringify`. Solo se movió de lugar para saber el largo.
      bytes: cuerpo.length,

      cacheAcierto:     req.cursoDelCache === true,                            // RN-1
      presenciaEnviada: !!(estado.presencia && estado.presencia.conectados),   // RN-2
      presenciaEscrita,                                                        // RN-3

      // ⭐ EL SÍNTOMA DE "NO ME LLEGAN LOS MENSAJES": cuántos mensajes de diferencia hay entre
      // lo que el navegador dice tener (`since`) y lo que la sala tiene (`lastSeq`). En una
      // sala sana es 0 casi siempre.
      //
      // Un valor alto SUELTO no es una falla: es alguien que se reconectó y se baja el
      // atrasado. Lo que delata un cursor congelado es que se repita poll tras poll — de eso
      // se ocupa `pollsMuyAtrasados` en services/salaStats.js.
      //
      // Solo con `since > 0`: una pestaña recién abierta pide desde 0 y estaría "atrasada" por
      // definición, lo cual no dice nada.
      atraso: session && since > 0 ? Math.max(0, (session.lastSeq || 0) - since) : 0,

      // Cuánto esperó cada mensaje entregado en esta respuesta. Lo arma estadoDeSala, que es
      // donde están los documentos crudos con su `createdAt`. Los muy viejos los separa
      // salaStats como reenganche: no son entregas lentas.
      entregasMs: req._entregasMs,
    });

    res.type('json').send(cuerpo);
  } catch (err) { next(err); }
});

// ── Latido del alumno fuera de la sala ───────────────────────────────────────

// POST /courses/:id/sala/latido — el alumno tiene la materia abierta, pero no la sala.
// specs/sala-presencia-en-actividad.spec.md, RN-4 a RN-8.
//
// Es lo que convierte "estuvo y se fue" en "está haciendo la actividad". NO es el poll: no
// devuelve la sala, no escribe `lastPingAt` y no mantiene viva la sesión (ver registrarLatido).
// Una vez por minuto, y solo con la solapa de la sala fuera de vista (SalaPresencia.debeLatir).
//
// 204 sin cuerpo también cuando no escribe —porque el alumno nunca entró a la sala, o porque
// el latido anterior es reciente—: no hay nada que contarle al navegador, y un código distinto
// solo serviría para que alguien averigüe desde afuera qué registra la sala.
router.post('/:id/sala/latido', roomLatidoLimiter, async (req, res, next) => {
  try {
    if (!req.esAlumno || req.esGestor) return fallar(req, res, 403, 'Solo para alumnos de la materia');
    const session = await sesionAbierta(req.course._id);
    // 409 directo y NO por fallar(): no es un rechazo, es la respuesta normal a una pestaña que
    // todavía no sabe si hay clase (ver `salaConfirmada` en views/partials/live-room.ejs). Con
    // fallar() dejaría una línea `warn` por cada alumno que abre la materia sin clase en curso.
    if (!session) return res.status(409).json({ error: 'La sala no está abierta' });
    await live.registrarLatido(session, usuario(req));
    res.status(204).end();
  } catch (err) { next(err); }
});

// ── Abrir / cerrar ───────────────────────────────────────────────────────────

router.post('/:id/sala/abrir', async (req, res, next) => {
  try {
    if (!req.esGestor) return fallar(req, res, 403, 'Solo la o el docente puede hacer esto');

    // La sala nueva hereda el sonido que eligió QUIEN ABRE en su última clase (RN-05 de
    // specs/sonido-chat-sala.spec.md). Se lee de la base y NO de usuario(req): eso sale del
    // cache de 45 s, que es por worker, e invalidateUser solo limpia el worker que atendió el
    // /config. La docente que cambia el sonido, cierra y reabre en menos de 45 s —y le toca el
    // otro worker— heredaría el valor viejo. Una query por apertura de clase no pesa nada.
    // Si falla, leerPreferenciaSonido devuelve el sonido apagado y la sala se abre igual.
    // El diseño de la sala sale del mismo lugar y con el mismo criterio que el sonido
    // (specs/sala-disenos.spec.md, RN-4): si la lectura falla, la sala se abre en Clásico.
    const { session, creada } = await live.openSession(req.course, usuario(req), req.body.title, {
      ...await live.leerPreferenciaSonido(User, req.userId),
      diseno: await live.leerPreferenciaDiseno(User, req.userId),
    });
    if (creada) {
      logAudit(req, 'room.open',
        [{ type: 'course', id: req.course._id, name: req.course.name }],
        { sessionId: String(session._id) });
    }
    res.json({ ok: true, sessionId: String(session._id), creada });
  } catch (err) { next(err); }
});

router.post('/:id/sala/cerrar', async (req, res, next) => {
  try {
    if (!req.esGestor) return fallar(req, res, 403, 'Solo la o el docente puede hacer esto');

    const session = await sesionAbierta(req.course._id);
    if (!session) return res.json({ ok: true, yaCerrada: true });

    await live.closeSession(session, usuario(req));
    logAudit(req, 'room.close',
      [{ type: 'course', id: req.course._id, name: req.course.name }],
      { sessionId: String(session._id) });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// ── Mensajes ─────────────────────────────────────────────────────────────────

router.post('/:id/sala/mensajes', roomMessageLimiter, async (req, res, next) => {
  try {
    const session = await sesionAbierta(req.course._id);
    if (!session) return fallar(req, res, 409, 'La sala está cerrada');
    // El modo se resuelve acá también, y no solo al renderizar: este POST no lleva el
    // parámetro de la URL, y sin esto quien estaba observando en silencio podía escribir.
    await aplicarModo(req, session);
    if (!live.puedeEscribir(session, ctxSala(req))) {
      return fallar(req, res, 403, 'No podés escribir en esta sala');
    }

    // La cita se resuelve contra la SESIÓN ABIERTA: un id de otra clase, inventado o de un
    // aviso del sistema devuelve null y el mensaje sale sin cita, no con un error (RN-C7).
    const cita = await live.resolverCita(session, req.body.replyTo);

    const msg = await live.postMessage(session, usuario(req), req.body.text, { reply: cita });
    if (!msg) return fallar(req, res, 400, 'El mensaje está vacío');

    res.json({ ok: true, mensaje: serializarMensaje(msg, { ...ctxSala(req), courseId: req.course._id, salaAbierta: true }) });
  } catch (err) { next(err); }
});

router.delete('/:id/sala/mensajes/:mid', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.mid)) {
      return fallar(req, res, 404, 'Mensaje no encontrado');
    }

    // Desde el 2026-08-19 el borrado ya no es solo de quien gestiona: el AUTOR borra lo suyo
    // mientras la sala esté abierta (RN-B1), que es el "subí la foto equivocada" de un alumno.
    // Por eso hay que leer el mensaje ANTES de marcarlo: el permiso depende de quién lo
    // escribió, y eso no se sabe hasta tenerlo. La escritura sigue siendo un solo
    // findOneAndUpdate condicionado a `deletedAt: null`, así que dos borrados simultáneos del
    // mismo mensaje no se pisan.
    const previo = await RoomMessage.findOne({ _id: req.params.mid, course: req.course._id })
      .select('_id author kind deletedAt session').lean();
    if (!previo) return fallar(req, res, 404, 'Mensaje no encontrado');

    // El orden de los tres chequeos importa, y el primero es QUIÉN.
    //
    // Preceptoría y dirección entran a la sala y no moderan nada: para ellos la respuesta es
    // la misma sea cual sea el estado del mensaje. Preguntando antes por el estado, un
    // mensaje ya borrado les contestaba 404 y uno vivo 403 — o sea que quien no tiene ningún
    // derecho sobre el mensaje podía averiguar si existe y si sigue en pie probando el
    // borrado. No es grave, pero es información que no le corresponde y no cuesta nada no darla.
    const esAutor = String(previo.author) === req.userId && previo.kind !== 'system';
    if (!req.esGestor && !esAutor) {
      return fallar(req, res, 403, 'Solo podés borrar tus propios mensajes');
    }
    if (previo.deletedAt) return fallar(req, res, 404, 'Mensaje no encontrado');

    // Recién acá hace falta saber si la clase sigue abierta, y solo para el autor: la docente
    // borra igual con la sala cerrada (es moderación). La query se paga después de los dos
    // rechazos baratos, no antes.
    const abierta = await sesionAbierta(req.course._id);
    const salaAbierta = !!abierta && String(abierta._id) === String(previo.session);

    if (!live.puedeBorrarMensaje(previo, ctxSala(req), { salaAbierta })) {
      // Al alumno que se equivocó de foto hay que decirle qué hacer, no "acceso denegado".
      return fallar(req, res, 403, 'La clase terminó: pedile a la o el docente que lo borre');
    }

    // El texto NO se borra: se marca. Ver models/RoomMessage.js.
    const msg = await RoomMessage.findOneAndUpdate(
      { _id: req.params.mid, course: req.course._id, deletedAt: null },
      { $set: { deletedAt: new Date(), deletedBy: usuario(req)._id } },
      { new: true }
    );
    if (!msg) return fallar(req, res, 404, 'Mensaje no encontrado');

    // Las respuestas que CITABAN a este mensaje dejan de mostrar su texto (RN-B4). Sin esto,
    // borrar algo ofensivo lo deja vivo dentro de cada cita, porque el texto está copiado en
    // otro documento.
    await live.apagarCitasDe(msg);

    // Con un adjunto, el archivo se borra de disco DE VERDAD, y el documento queda marcado
    // como cualquier otro mensaje (quién lo borró, cuándo, y qué archivo era). Ver el
    // comentario de deletedAt en models/RoomMessage.js: conservar el texto por si hay que
    // reconstruir un episodio es una cosa; conservar la foto que la docente sacó de la vista
    // de un curso de menores es otra.
    const esAdjunto = msg.kind === 'image' || msg.kind === 'file';
    if (esAdjunto) await borrarArchivoDeAdjunto(msg);

    logAudit(req, 'room.delete_message',
      [{ type: 'course', id: req.course._id, name: req.course.name }],
      {
        sessionId: String(msg.session), autor: msg.authorName, seq: msg.seq,
        ...(esAdjunto ? { tipo: msg.kind === 'image' ? 'imagen' : 'archivo',
                          archivo: msg.attachment?.name || '' } : {}),
      });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

router.post('/:id/sala/mensajes/:mid/reaccion', async (req, res, next) => {
  try {
    const emoji = String(req.body.emoji || '');
    if (!live.EMOJIS.includes(emoji)) return fallar(req, res, 400, 'Emoji no válido');
    if (!mongoose.isValidObjectId(req.params.mid)) {
      return fallar(req, res, 404, 'Mensaje no encontrado');
    }

    const session = await sesionAbierta(req.course._id);
    if (!session) return fallar(req, res, 409, 'La sala está cerrada');
    if (!session.settings.reactionsOn) return fallar(req, res, 403, 'Las reacciones están desactivadas');
    await aplicarModo(req, session);
    if (req.modo === 'observacion') return fallar(req, res, 403, 'No podés reaccionar en esta sala');

    const msg = await RoomMessage.findOne({ _id: req.params.mid, session: session._id });
    if (!msg) return fallar(req, res, 404, 'Mensaje no encontrado');

    // Toggle: la segunda pulsada del mismo emoji saca la reacción en vez de duplicarla.
    const r = msg.reactions.find(x => x.emoji === emoji);
    if (!r) {
      msg.reactions.push({ emoji, users: [usuario(req)._id] });
    } else {
      const i = r.users.findIndex(u => String(u) === req.userId);
      if (i >= 0) r.users.splice(i, 1); else r.users.push(usuario(req)._id);
      if (r.users.length === 0) msg.reactions = msg.reactions.filter(x => x.emoji !== emoji);
    }
    await msg.save();

    res.json({ ok: true, mensaje: serializarMensaje(msg, { ...ctxSala(req), courseId: req.course._id, salaAbierta: true }) });
  } catch (err) { next(err); }
});

// ── Adjuntos ─────────────────────────────────────────────────────────────────

// Resuelve la ruta en disco de un adjunto y verifica que caiga DENTRO de SALAS_BASE.
// `attachment.path` lo escribimos nosotros y nunca viene del cliente, pero el chequeo se hace
// igual: es una línea, y es la diferencia entre un bug de ese campo y servir /etc/passwd.
// Mismo criterio que el borrado de imágenes de routes/announcements.js:199-204.
function rutaDeAdjunto(relativa) {
  if (!relativa) return null;
  const abs = path.resolve(SALAS_BASE, relativa);
  return abs.startsWith(path.resolve(SALAS_BASE) + path.sep) ? abs : null;
}

// Borra el archivo de un adjunto. Se traga los errores a propósito: si el archivo ya no
// estaba, el borrado igual tiene que completarse — lo que no puede quedar es el mensaje sin
// marcar. Un archivo que sobreviva a esto lo levanta cleanup-files.js (que barre los de
// mensajes ya borrados); un adjunto visible que la docente creyó haber borrado, no lo
// levanta nadie.
async function borrarArchivoDeAdjunto(msg) {
  const abs = rutaDeAdjunto(msg?.attachment?.path);
  if (!abs) return;
  await fsp.unlink(abs).catch(() => {});
}

// Solo quien gestiona la materia, y solo con la sala abierta.
//
// Va ANTES de multer en la cadena, y ese orden ES la mitigación: multer corre antes que el
// handler, así que con el chequeo adentro del handler el archivo de alguien sin permiso ya
// estaría escrito en disco para cuando respondemos 403. Es el mismo bug que documenta
// middleware/image-upload.js:6-11, mirado desde el otro lado.
async function exigirGestorEnSalaAbierta(req, res, next) {
  try {
    if (!req.esGestor) return fallar(req, res, 403, 'Solo la o el docente puede hacer esto');
    const session = await sesionAbierta(req.course._id);
    if (!session) return fallar(req, res, 409, 'La sala está cerrada');
    req.sala = session;
    next();
  } catch (err) { next(err); }
}

// La misma puerta, para las IMÁGENES, que desde el 2026-08-19 comparte también el alumno.
//
// Va igual de temprano que su hermana y por el mismo motivo (RN-A4): multer corre antes que
// el handler, así que con el chequeo adentro del handler la foto de alguien sin permiso ya
// estaría escrita en disco cuando se responde 403.
//
// Los tres rechazos dicen cosas distintas a propósito. El alumno que toca la cámara y recibe
// "acceso denegado" no tiene forma de saber si se rompió algo, si la profe apagó las fotos o
// si está silenciado — y esas tres cosas se resuelven de tres maneras distintas.
async function exigirPermisoDeImagen(req, res, next) {
  try {
    const session = await sesionAbierta(req.course._id);
    if (!session) return fallar(req, res, 409, 'La sala está cerrada');

    // El modo se resuelve acá también, y no solo al renderizar: este POST no lleva el
    // `?modo=observacion` de la URL, y sin esto quien mira en silencio podría dejar una foto
    // —o sea, aparecer en la sala— sin haberse presentado nunca.
    await aplicarModo(req, session);

    const ctx = ctxSala(req);
    if (!live.puedeCompartirImagen(session, ctx)) {
      if (req.esAlumno && session.settings?.studentsCanShareImages === false) {
        return fallar(req, res, 403, 'La o el docente desactivó las imágenes de los alumnos');
      }
      if (req.esAlumno) return fallar(req, res, 403, 'No podés compartir imágenes en esta sala');
      // Preceptoría y dirección: entran a mirar la clase, no a dejar material en ella (RN-A2).
      return fallar(req, res, 403, 'Solo la clase puede compartir imágenes en la sala');
    }

    req.sala = session;
    next();
  } catch (err) { next(err); }
}

// Elige el cupo de subida según quién sube: 5 cada 10 minutos para el alumno, 20 para quien da
// la clase (ver middleware/rate-limits.js).
//
// Se despacha en tiempo de pedido y no con dos rutas distintas porque el endpoint ES el mismo:
// partirlo en /adjuntos/imagen y /adjuntos/imagen-alumno duplicaría el handler entero —el que
// recomprime, guarda y audita— para cambiar un número.
//
// `req.esAlumno` ya está resuelto: el router.use de arriba corre cargarSala antes que esto.
function limitarSubidaDeImagen(req, res, next) {
  const limiter = req.esAlumno && !req.esGestor ? roomStudentImageLimiter : roomUploadLimiter;
  return limiter(req, res, next);
}

// Directorio de esta sesión, relativo a SALAS_BASE. Un directorio por clase: la purga de los
// 3 meses borra la carpeta entera en vez de recorrer mensaje por mensaje.
// 'general' cubre al usuario sin escuela, mismo fallback que usan el resto de los uploads
// (routes/activities.js:81, routes/announcements.js:97).
const dirDeSesion = (req) => path.join(
  usuario(req).school?.toString() || 'general',
  String(req.course._id),
  String(req.sala._id),
);

// Los ARCHIVOS van directo a disco (pueden pesar 20 MB y no hay nada que procesar en
// memoria). Las IMÁGENES no pasan por acá: usan subirImagen de middleware/image-upload.js,
// que las recibe en memoria porque sharp necesita el buffer para recomprimirlas.
const subirArchivo = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const dir = path.join(SALAS_BASE, dirDeSesion(req));
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (req, file, cb) => cb(null, nombreEnDisco(path.extname(file.originalname).toLowerCase())),
  }),
  limits:  { fileSize: live.MAX_ARCHIVO_BYTES },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    // La extensión sola y recortada, nunca el nombre del archivo (§ K, RN-46/RN-47).
    const extParaLog = extensionParaLog(file.originalname);
    const permitida = live.EXT_ARCHIVOS.includes(ext);
    // Sin esta línea el rechazo era mudo, que es el mismo bug que ya había dejado escrito
    // logRechazo cuando la sala rebotaba los .heic: un log vacío parece "no pasó nada".
    if (!permitida) {
      logRechazo(req.res, 400, 'formato no permitido',
        { evento: 'formato_rechazado', ext: extParaLog, ruta: 'sala_archivo', origen: 'servidor' });
    }
    cb(null, permitida);
  },
});

// Envuelve a multer para contestar en español y con el código correcto, igual que hace
// subirImagen. Sin esto, pasarse de tamaño devuelve el "File too large" de multer.
function conArchivo(campo) {
  return (req, res, next) => {
    subirArchivo.single(campo)(req, res, (err) => {
      if (!err) return next();
      if (err.code === 'LIMIT_FILE_SIZE') {
        const mb = Math.round(live.MAX_ARCHIVO_BYTES / (1024 * 1024));
        return res.status(413).json({ error: `El archivo es demasiado grande (máximo ${mb} MB)` });
      }
      return res.status(400).json({ error: err.message || 'Error al subir el archivo' });
    });
  };
}

// POST /courses/:id/sala/adjuntos/imagen — foto del pizarrón, una consigna, un mapa.
// Se recomprime a WebP con el preset 'sala' antes de tocar el disco: lo que la docente sube
// desde el celular pesa 3 MB y termina en ~100 KB, que es lo que van a bajar los 30 alumnos.
router.post('/:id/sala/adjuntos/imagen', limitarSubidaDeImagen, exigirPermisoDeImagen,
  subirImagen('imagen'), async (req, res, next) => {
    try {
      // Sin req.file hay dos causas y el usuario tiene que poder distinguirlas: o el
      // fileFilter rechazó la extensión (el caso real: un .heic de iPhone, que hasta el
      // 2026-08-11 devolvía "No se recibió ninguna imagen" y no explicaba nada), o
      // efectivamente no se adjuntó nada. Mismo criterio que el POST de archivo.
      if (!req.file) {
        return fallar(req, res, 400,
          `Esa imagen no se puede compartir. Aceptamos: ${EXT_IMAGENES.join(', ')}`);
      }

      const relDir  = dirDeSesion(req);
      const guardada = await guardarImagenOptimizada(req.file, {
        preset: 'sala',
        dir:    path.join(SALAS_BASE, relDir),
      });

      // El nombre VISIBLE lleva la extensión que quedó en disco, no la que subió la docente:
      // si sube "pizarron.jpg" y se guarda como WebP, mostrar ".jpg" haría que el archivo
      // descargado no coincida con su propio nombre.
      const extFinal = path.extname(guardada.filename).toLowerCase();
      const base     = path.basename(arreglarNombre(req.file.originalname), path.extname(req.file.originalname));

      // La cita viaja como un campo más del formulario. Se lee DESPUÉS de multer —que es
      // quien llena req.body en un multipart— y no antes: arriba, en el guard, `req.body`
      // todavía está vacío. Mostrar la carpeta contestándole a la consigna es el caso de uso
      // que pidió el usuario (RN-C5).
      const cita = await live.resolverCita(req.sala, req.body.replyTo);

      const msg = await live.postAttachment(req.sala, usuario(req), 'image', {
        name:   `${base}${extFinal}`.slice(0, 120),
        ext:    extFinal,
        mime:   extFinal === '.webp' ? 'image/webp' : (req.file.mimetype || ''),
        bytes:  guardada.bytes,
        path:   path.join(relDir, guardada.filename),
        width:  guardada.width,
        height: guardada.height,
      }, { reply: cita });
      // Mismo caso que en el POST de archivo: la sesión se cerró entre el chequeo y la
      // escritura. La imagen YA está en disco y no va a tener mensaje que la muestre, así que
      // se limpia acá en vez de dejarla esperando a cleanup-files.js.
      if (!msg) {
        await fsp.unlink(path.join(SALAS_BASE, relDir, guardada.filename)).catch(() => {});
        return fallar(req, res, 409, 'La sala está cerrada');
      }

      // `deQuien` no es decorativo: desde que los alumnos comparten fotos, la pregunta que se
      // le hace a la auditoría dejó de ser "qué material subió la docente" y pasó a ser "quién
      // subió esto". El nombre ya va en el registro; esto deja el ROL a la vista en la lista,
      // sin abrir cada entrada (RN-A7).
      logAudit(req, 'room.share_file',
        [{ type: 'course', id: req.course._id, name: req.course.name }],
        { sessionId: String(req.sala._id), tipo: 'imagen', archivo: msg.attachment.name,
          deQuien: req.esGestor ? 'docente' : 'alumno' });

      res.status(201).json({ ok: true, mensaje: serializarMensaje(msg, { ...ctxSala(req), courseId: req.course._id, salaAbierta: true }) });
    } catch (err) {
      if (err instanceof ImagenInvalidaError) return fallar(req, res, 400, err.message);
      next(err);
    }
  });

// POST /courses/:id/sala/adjuntos/archivo — el PDF de la guía, la presentación, la planilla.
router.post('/:id/sala/adjuntos/archivo', roomUploadLimiter, exigirGestorEnSalaAbierta,
  conArchivo('archivo'), async (req, res, next) => {
    try {
      // fileFilter rechaza en silencio (deja req.file vacío): el mensaje de por qué lo damos acá.
      if (!req.file) {
        return fallar(req, res, 400,
          `Ese tipo de archivo no se puede compartir. Aceptamos: ${live.EXT_ARCHIVOS.join(', ')}`);
      }

      const relDir = dirDeSesion(req);
      const ext    = path.extname(req.file.filename).toLowerCase();

      // Mismo criterio que la imagen: la cita llega como campo del formulario y se lee
      // después de multer. Este endpoint sigue siendo solo de quien gestiona la materia — el
      // alumno comparte fotos, no documentos (RN-A1).
      const cita = await live.resolverCita(req.sala, req.body.replyTo);

      const msg = await live.postAttachment(req.sala, usuario(req), 'file', {
        name:  arreglarNombre(req.file.originalname).slice(0, 120),
        ext,
        mime:  req.file.mimetype || '',
        bytes: req.file.size,
        path:  path.join(relDir, req.file.filename),
      }, { reply: cita });
      // La sesión se cerró entre el chequeo y la escritura: el archivo ya está en disco y no
      // va a tener mensaje que lo muestre, así que se limpia acá mismo.
      if (!msg) {
        await fsp.unlink(path.join(SALAS_BASE, relDir, req.file.filename)).catch(() => {});
        return fallar(req, res, 409, 'La sala está cerrada');
      }

      logAudit(req, 'room.share_file',
        [{ type: 'course', id: req.course._id, name: req.course.name }],
        { sessionId: String(req.sala._id), tipo: 'archivo', archivo: msg.attachment.name });

      res.status(201).json({ ok: true, mensaje: serializarMensaje(msg, { ...ctxSala(req), courseId: req.course._id, salaAbierta: true }) });
    } catch (err) { next(err); }
  });

// Content-Disposition con el nombre real, acentos incluidos. El `filename` ASCII es el
// fallback para clientes viejos; `filename*` en UTF-8 es el que usan los navegadores.
function disposicion(tipo, nombre) {
  const ascii = String(nombre).replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${tipo}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nombre)}`;
}

// Se muestran DENTRO del navegador la imagen y el PDF, que es lo que el alumno espera al
// tocar la card ("verla", no "bajarla"). El resto se descarga: un .docx no se abre en el
// navegador, y forzar la descarga evita cualquier discusión sobre qué hace el visor con él.
const VER_EN_LINEA = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.pdf'];

// GET /courses/:id/sala/archivos/:mid — el archivo, servido con permiso revalidado.
//
// Esta ruta es el motivo por el que los adjuntos no viven en /public. Pasa por el mismo
// cargarSala que el resto de la sala, así que un alumno de otra división recibe 403 igual que
// en el chat, y un archivo eliminado ya no existe para nadie.
router.get('/:id/sala/archivos/:mid', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.mid)) {
      return fallar(req, res, 404, 'Archivo no encontrado');
    }

    // Por CURSO y no por sesión abierta: los adjuntos de una clase anterior se siguen viendo
    // desde su transcripción, que es media razón para compartirlos.
    const msg = await RoomMessage.findOne({
      _id:    req.params.mid,
      course: req.course._id,
      kind:   { $in: ['image', 'file'] },
    }).lean();

    if (!msg) return fallar(req, res, 404, 'Archivo no encontrado');
    if (msg.deletedAt) return fallar(req, res, 404, 'Este archivo fue eliminado');

    const abs = rutaDeAdjunto(msg.attachment?.path);
    // El documento existe pero el archivo no: pasa con una clase ya purgada (los mensajes se
    // borran a los 3 meses junto con sus archivos). 404 con el motivo, no un 500.
    if (!abs || !fs.existsSync(abs)) {
      return fallar(req, res, 404, 'El archivo ya no está disponible');
    }

    const ext    = String(msg.attachment.ext || '').toLowerCase();
    const enLinea = VER_EN_LINEA.includes(ext);

    // nosniff es obligatorio acá: sin él, un navegador podría adivinar el tipo de un archivo
    // subido y ejecutarlo como HTML. La lista cerrada de extensiones ya lo impide, pero las
    // dos defensas cuestan una línea entre las dos.
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', disposicion(enLinea ? 'inline' : 'attachment', msg.attachment.name || 'archivo'));
    // Privado y corto: 30 alumnos abriendo la misma imagen no la piden 30 veces, pero un
    // archivo eliminado tampoco sobrevive en la caché de nadie más que unos minutos.
    res.setHeader('Cache-Control', 'private, max-age=300');

    res.sendFile(abs, (err) => { if (err && !res.headersSent) next(err); });
  } catch (err) { next(err); }
});

// ── Moderación y configuración ───────────────────────────────────────────────

router.post('/:id/sala/config', async (req, res, next) => {
  try {
    if (!req.esGestor) return fallar(req, res, 403, 'Solo la o el docente puede hacer esto');
    const session = await sesionAbierta(req.course._id);
    if (!session) return fallar(req, res, 409, 'La sala está cerrada');

    // El sonido se valida ANTES de tocar cualquier interruptor (RN-06 de
    // specs/sonido-chat-sala.spec.md): con una categoría inválida no se aplica NADA del pedido,
    // tampoco la palabra o las fotos que viajaban junto. Y va después del 403: un alumno que
    // manda basura recibe "no podés", no "eso no existe".
    const sonido = live.configDeSonido(req.body);
    if (sonido.error) return fallar(req, res, 400, 'Esa opción de sonido no existe.');

    // Un formulario manda strings ('true'), un fetch manda booleanos. Los dos entran.
    const bandera = (v) => v === true || v === 'true';

    // Cada aviso se anuncia SOLO si su propio interruptor vino en el pedido. Antes se
    // anunciaba el estado de la palabra en cualquier llamada a /config, así que apagar otra
    // cosa metía un "la docente habilitó la palabra" en el chat sin que nadie la hubiera
    // tocado. Con tres interruptores eso pasaba de rareza a mentira.
    const avisos = [];

    if (req.body.studentsCanWrite !== undefined) {
      session.settings.studentsCanWrite = bandera(req.body.studentsCanWrite);
      avisos.push(session.settings.studentsCanWrite
        ? 'La docente habilitó la palabra para el curso.'
        : 'La docente puso la sala en modo "solo docente".');
    }
    if (req.body.reactionsOn !== undefined) {
      session.settings.reactionsOn = bandera(req.body.reactionsOn);
    }
    // El interruptor de las fotos de los alumnos (RN-A3). Se anuncia en el chat, igual que la
    // palabra: el alumno que ve desaparecer el botón de la cámara tiene que poder leer por qué,
    // o lo va a reportar como que "se rompió".
    if (req.body.studentsCanShareImages !== undefined) {
      session.settings.studentsCanShareImages = bandera(req.body.studentsCanShareImages);
      avisos.push(session.settings.studentsCanShareImages
        ? 'La docente habilitó las imágenes para el curso.'
        : 'La docente desactivó las imágenes de los alumnos.');
    }
    // El sonido NO se anuncia en el chat: no desaparece ningún botón de la pantalla del alumno
    // ni se le prohíbe nada, así que no hay nada que explicarle, y un aviso por cada vez que la
    // docente prueba el volumen ensucia la transcripción.
    if (sonido.cambios.sonido !== undefined)   session.settings.sonido   = sonido.cambios.sonido;
    if (sonido.cambios.sonidoDe !== undefined) session.settings.sonidoDe = sonido.cambios.sonidoDe;

    await session.save();
    for (const aviso of avisos) await live.systemMessage(session, aviso);

    // Y queda como preferencia de quien lo eligió, para la próxima clase que abra en cualquiera
    // de sus cursos (D2). Solo los campos que vinieron: un /config que toca la palabra no le
    // mueve el sonido a nadie.
    //
    // FALLA ABIERTO: la clase ya tiene el sonido cambiado, que es lo que la docente está
    // mirando. Si esto tira, se loguea y la respuesta sigue siendo 200.
    const preferencia = {};
    if (sonido.cambios.sonido !== undefined)   preferencia.salaSonido   = sonido.cambios.sonido;
    if (sonido.cambios.sonidoDe !== undefined) preferencia.salaSonidoDe = sonido.cambios.sonidoDe;
    if (Object.keys(preferencia).length) {
      try {
        await User.updateOne({ _id: req.userId }, { $set: preferencia });
        invalidateUser(req.userId);
      } catch (err) {
        logDeRuta(err, res, { codigo: 'SOUND_PREF_NOT_SAVED', courseId: String(req.course._id) });
      }
    }

    res.json({ ok: true, settings: session.settings });
  } catch (err) { next(err); }
});

// POST /courses/:id/sala/diseno — el docente elige cómo se ve la sala (specs/sala-disenos.spec.md).
//
// Solo visual: no toca ningún permiso ni anuncia nada en el chat (cambiar el diseño no es un
// evento de la clase). Queda en la sesión, que es lo que ven los alumnos en el poll siguiente,
// y en el usuario, que es con lo que arranca su próxima clase (RN-4).
router.post('/:id/sala/diseno', async (req, res, next) => {
  try {
    if (!req.esGestor) return fallar(req, res, 403, 'Solo la o el docente puede hacer esto');
    const diseno = String(req.body?.diseno || '');
    if (!live.disenoValido(diseno)) return fallar(req, res, 400, 'Diseño no válido');

    // Con la sala CERRADA también se puede elegir: queda como preferencia del docente y la
    // próxima clase abre con ese diseño (RN-4). Antes respondía 409 y el docente veía "No se
    // pudo cambiar el diseño" sin entender por qué (prueba real del 2026-11-22).
    const session = await sesionAbierta(req.course._id);
    if (session) {
      await RoomSession.updateOne({ _id: session._id }, { $set: { 'settings.diseno': diseno } });
    }

    // FALLA ABIERTO, igual que la preferencia de sonido: la clase ya cambió, que es lo que el
    // docente está mirando. Si guardar la preferencia falla, se loguea y se responde 200.
    // Con la sala cerrada la preferencia ES el cambio: ahí un error sí se informa.
    try {
      await User.updateOne({ _id: req.userId }, { $set: { salaDiseno: diseno } });
      invalidateUser(req.userId);
    } catch (err) {
      logDeRuta(err, res, { codigo: 'DESIGN_PREF_NOT_SAVED', courseId: String(req.course._id) });
      if (!session) return fallar(req, res, 500, 'No se pudo guardar el diseño');
    }

    logAudit(req, 'room.diseno',
      [{ type: 'course', id: req.course._id, name: req.course.name }],
      { sessionId: session ? String(session._id) : null, diseno });

    res.json({ ok: true, diseno });
  } catch (err) { next(err); }
});

router.post('/:id/sala/silenciar/:uid', async (req, res, next) => {
  try {
    if (!req.esGestor) return fallar(req, res, 403, 'Solo la o el docente puede hacer esto');
    if (!mongoose.isValidObjectId(req.params.uid)) {
      return fallar(req, res, 404, 'Alumno no encontrado');
    }
    const session = await sesionAbierta(req.course._id);
    if (!session) return fallar(req, res, 409, 'La sala está cerrada');

    const alumno = req.course.students.find(s => s._id.toString() === req.params.uid);
    if (!alumno) return fallar(req, res, 404, 'Alumno no encontrado');

    const mutear = req.body.muted === true || req.body.muted === 'true';
    if (mutear) {
      await RoomSession.updateOne({ _id: session._id }, { $addToSet: { mutedStudents: alumno._id } });
      // Silenciado = silenciado entero, también la voz (RN-5 de la transmisión). Se le corta en
      // el acto: el ticket se verifica al conectar, no en cada paquete. Mejor esfuerzo: con el
      // proceso de medios caído no hay voz que cortar.
      if (session.transmision?.activa) {
        await medios.cerrarVoces(session._id, alumno._id);
        // Si tenía la palabra, también se la quita (silenciado = silenciado entero).
        if (String(session.transmision.palabra || '') === String(alumno._id)) {
          await tx.quitarLaPalabra(session._id);
          await medios.palabra(session._id, null);
        }
      }
    } else {
      await RoomSession.updateOne({ _id: session._id }, { $pull: { mutedStudents: alumno._id } });
    }

    logAudit(req, 'room.mute',
      [{ type: 'course', id: req.course._id, name: req.course.name },
       { type: 'user',   id: alumno._id,     name: alumno.name }],
      { sessionId: String(session._id), silenciado: mutear });

    res.json({ ok: true, muted: mutear });
  } catch (err) { next(err); }
});

// ── Presentarse (solo dirección, saliendo del modo observación) ──────────────

router.post('/:id/sala/presentarme', async (req, res, next) => {
  try {
    if (!OBSERVER_ROLES.includes(usuario(req).role) || req.esAlumno) {
      return fallar(req, res, 403, 'Acceso denegado');
    }
    const session = await sesionAbierta(req.course._id);
    if (!session) return fallar(req, res, 409, 'La sala está cerrada');

    await anunciarIngreso(req, session);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// ── Transmisión en vivo ──────────────────────────────────────────────────────
//
// Ver specs/transmision-en-vivo.spec.md. Todas cuelgan de /:id/sala, así que ya pasaron por
// cargarSala: quien llega acá tiene derecho a estar en esta sala. Lo que se decide en estas
// rutas es otra cosa — si además puede EMITIR.

// Guarda de módulo, eje 1 (la escuela). Va en cada ruta y no en un router.use() porque estas
// rutas están intercaladas con las del chat, que no llevan guarda.
//
// 403 y no 404: es el mismo código y el mismo texto que usa middleware/modulos.js para
// `recursos`. La casa ya tiene una pantalla de rechazo; inventarle otra a este módulo sería
// darle al usuario dos experiencias distintas para la misma situación.
function exigirModulo(req, res) {
  if (hayTransmision(req)) return false;
  fallar(req, res, 403, 'Acceso denegado');
  return true;
}

// Guarda de módulo, eje 2 (esta persona). Solo para las rutas que EMITEN.
//
// `video: false` alcanza con el módulo `hablar` (o el de transmisión, que incluye la voz).
// `video: true` exige el de transmisión: Hablar da la voz y nada más (CA-07b).
function exigirPoderEmitir(req, res, { video = true } = {}) {
  if (exigirModulo(req, res)) return true;
  if (!req.esGestor) {
    fallar(req, res, 403, 'Solo la o el docente puede hacer esto');
    return true;
  }
  if (!(video ? puedeVideo(req) : puedeVoz(req))) {
    fallar(req, res, 403, video
      ? 'Tu escuela todavía no te habilitó para transmitir'
      : 'Tu escuela todavía no te habilitó para hablar en la sala');
    return true;
  }
  return false;
}

// POST /courses/:id/sala/transmision/abrir — prende la transmisión.
//
// Es la ruta donde corre EL GOBERNADOR (media/aforo.js), y por eso es la única de la feature
// que puede contestar 503: cuando no entra, no entra, y se dice con todas las letras.
router.post('/:id/sala/transmision/abrir', async (req, res, next) => {
  try {
    // "Hablar" abre SOLO la voz y alcanza con el módulo `hablar`; la transmisión completa
    // necesita el de video.
    const soloVoz = req.body?.soloVoz === true;
    if (exigirPoderEmitir(req, res, { video: !soloVoz })) return;

    const session = await sesionAbierta(req.course._id);
    if (!session) return fallar(req, res, 409, 'Primero abrí la sala');
    if (session.transmision?.activa) return res.json({ ok: true, yaEstaba: true });

    // ⭐ El cupo (specs/transmision-cupo-automatico.spec.md, D3 y D4): antes de prender la
    // cámara se le pregunta al proceso de medios si entra una clase más en calidad media. Si no
    // entra, el docente queda en la lista de espera y la cámara NO se abre (RN-1). "Hablar"
    // (solo voz) no pasa por acá: cuesta 40 kbps por oyente y no es lo que llena el puerto.
    // Si el proceso de medios no contesta, se decide como antes del cupo (RN-6).
    if (!soloVoz && CUPO_ACTIVO) {
      const pedido = await cupoTx.datosDelPedido({ course: req.course, session, docente: usuario(req) });
      const lugar = await medios.pedirLugar(pedido);
      if (lugar && !lugar.entra) {
        logAudit(req, 'tx.espera',
          [{ type: 'course', id: req.course._id, name: req.course.name }],
          { sessionId: String(session._id), posicion: lugar.posicion, motivo: lugar.motivo, tieneClase: pedido.tieneClase });
        return res.json({ ok: false, espera: true, posicion: lugar.posicion, reservaHasta: lugar.reservaHasta || null,
          mensaje: cupoTx.mensajeDeEspera(lugar) });
      }
    }

    // El aforo se mide sobre TODA la escuela, no sobre esta aula: el puerto es uno solo.
    const global = await medios.estado();

    const r = await tx.abrir(session, req.course, usuario(req), {
      espectadores: global.espectadores,
      clases:       global.clasesVideo ?? global.clases,
      modo:         { ...(req.body || {}), soloVoz },
      equipo:       tx.equipoDe(req.get('user-agent')),   // D3 de transmision-como-termino
    });

    if (!r.ok) {
      logAudit(req, 'tx.rejected',
        [{ type: 'course', id: req.course._id, name: req.course.name }],
        { sessionId: String(session._id), motivo: r.motivo, espectadores: global.espectadores });
      return res.status(503).json({ error: r.error });
    }

    await live.systemMessage(session, soloVoz
      ? `${usuario(req).name} está hablando en la sala. Tocá "Escuchar" para oírla.`
      : `${usuario(req).name} empezó a transmitir la clase.`);
    logAudit(req, soloVoz ? 'voz.start' : 'tx.start',
      [{ type: 'course', id: req.course._id, name: req.course.name }],
      { sessionId: String(session._id), capa: r.capa });

    res.json({ ok: true, capa: r.capa, aviso: r.aviso || '' });
  } catch (err) { next(err); }
});

// POST /courses/:id/sala/transmision/cupo — el docente que espera renueva su lugar (cada 5 s).
//
// No admite: solo mantiene vivo el pedido, recalcula si ahora tiene clase (RN-3) y contesta el
// lugar. Si se liberó lugar y es el primero, el proceso de medios le reserva 3 minutos (D4) y
// acá se le dice; arrancar sigue siendo tocar Transmitir (que pasa por /abrir).
router.post('/:id/sala/transmision/cupo', async (req, res, next) => {
  try {
    if (exigirPoderEmitir(req, res, { video: true })) return;
    const session = await sesionAbierta(req.course._id);
    if (!session) return res.json({ espera: false });
    if (session.transmision?.activa || !CUPO_ACTIVO) return res.json({ espera: false });
    const pedido = await cupoTx.datosDelPedido({ course: req.course, session, docente: usuario(req) });
    const lugar = await medios.pedirLugar({ ...pedido, consultar: true });
    if (!lugar) return res.json({ espera: false, sinMedios: true });
    res.json({ espera: true, posicion: lugar.posicion, reservaHasta: lugar.reservaHasta || null, mensaje: cupoTx.mensajeDeEspera(lugar) });
  } catch (err) { next(err); }
});

// POST /courses/:id/sala/transmision/cupo/salir — "Dejar de esperar".
router.post('/:id/sala/transmision/cupo/salir', async (req, res, next) => {
  try {
    if (exigirPoderEmitir(req, res, { video: true })) return;
    const session = await sesionAbierta(req.course._id);
    if (session) await medios.salirDeLaLista(session._id);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// POST /courses/:id/sala/transmision/cerrar
// ── Cámaras de los alumnos (specs/camaras-alumnos.spec.md, fase 1) ─────────────────────

// POST /courses/:id/sala/transmision/camaras — el docente que transmite elige el modo:
// { modo: 'apagadas' | 'docente' }. Al apagarlas se cierran todas en el acto.
router.post('/:id/sala/transmision/camaras', async (req, res, next) => {
  try {
    if (exigirModulo(req, res)) return;
    const session = await sesionAbierta(req.course._id);
    if (!session || !session.transmision?.activa) return fallar(req, res, 409, 'No hay una transmisión al aire.');
    const ctx = ctxTx(req);
    if (!tx.puedeCambiarCamaras(session, ctx)) return fallar(req, res, 403, 'No podés cambiar las cámaras de esta clase.');
    const modo = req.body?.modo === 'docente' ? 'docente' : 'apagadas';
    await RoomSession.updateOne({ _id: session._id, 'transmision.activa': true }, {
      $set: { 'transmision.camaras': modo, ...(modo === 'apagadas' ? { 'transmision.camarasApagadas': [] } : {}) },
    });
    if (modo === 'apagadas') await medios.camaras(session._id, null);
    logAudit(req, 'tx.camaras', [{ type: 'course', id: req.course._id, name: req.course.name }],
      { sessionId: String(session._id), modo });
    res.json({ ok: true, modo });
  } catch (err) { next(err); }
});

// POST /courses/:id/sala/transmision/camaras/apagar/:uid — el docente le apaga la cámara a un
// alumno (D2). No la puede volver a prender en esta transmisión.
router.post('/:id/sala/transmision/camaras/apagar/:uid', async (req, res, next) => {
  try {
    if (exigirModulo(req, res)) return;
    if (!mongoose.isValidObjectId(req.params.uid)) return fallar(req, res, 400, 'Alumno inválido.');
    const session = await sesionAbierta(req.course._id);
    if (!session || !session.transmision?.activa) return fallar(req, res, 409, 'No hay una transmisión al aire.');
    if (!tx.puedeCambiarCamaras(session, ctxTx(req))) return fallar(req, res, 403, 'No podés cambiar las cámaras de esta clase.');
    await RoomSession.updateOne({ _id: session._id }, { $addToSet: { 'transmision.camarasApagadas': req.params.uid } });
    await medios.camaras(session._id, req.params.uid);
    logAudit(req, 'tx.camara_apagada', [{ type: 'course', id: req.course._id, name: req.course.name }],
      { sessionId: String(session._id), alumno: req.params.uid });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// ── Encuesta al terminar (specs/transmision-encuesta.spec.md) ───────────────────────────
const encuestaTx = require('../services/transmisionEncuesta');

// Solo al docente que la dio, si duró 2 min o más, una vez por día. Marcarla como preguntada va
// ACÁ (al mostrarla) y no al responder: "Ahora no" también cuenta (RN-3).
async function encuestaPara(req, registro, cerradaPor) {
  if (!registro || !req.esGestor || cerradaPor !== 'docente') return null;
  if (String(registro.docente) !== String(req.userId)) return null;
  const segundos = Math.round((new Date(registro.terminadaAt) - new Date(registro.iniciadaAt)) / 1000);
  const yo = await User.findById(req.userId).select('encuestaTxAt').lean();
  if (!encuestaTx.hayQuePreguntar({ segundos, ultimaVez: yo && yo.encuestaTxAt })) return null;
  await User.updateOne({ _id: req.userId }, { $set: { encuestaTxAt: new Date() } });
  return {
    id: String(registro._id),
    materia: [req.course.name, req.course.division && req.course.division.name].filter(Boolean).join(' · '),
    minutos: Math.max(1, Math.round(segundos / 60)),
    alumnos: registro.picoEspectadores || 0,
    soloVoz: !!registro.soloVoz,
    fallas: encuestaTx.FALLAS,
  };
}

// POST /courses/:id/sala/transmision/valorar — la respuesta. RN-1: solo el docente que la dio,
// una sola vez.
router.post('/:id/sala/transmision/valorar', async (req, res, next) => {
  try {
    if (!req.esGestor) return res.status(403).json({ error: 'Solo el docente puede valorarla.' });
    const id = String(req.body?.id || '');
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ error: 'Transmisión inválida.' });
    const v = encuestaTx.validar(req.body);
    if (!v.ok) return res.status(400).json({ error: v.error });
    const t = await Transmision.findOne({ _id: id, course: req.course._id }).select('docente valoracion').lean();
    if (!t) return res.status(404).json({ error: 'No se encontró la transmisión.' });
    if (String(t.docente) !== String(req.userId)) return res.status(403).json({ error: 'Solo el docente que la dio puede valorarla.' });
    const r = await Transmision.updateOne({ _id: id, 'valoracion.estrellas': null }, { $set: { valoracion: v.valoracion } });
    if (!r.matchedCount) return res.status(409).json({ error: 'Ya la valoraste.' });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// POST /courses/:id/sala/transmision/retomar — el docente al que se le cortó (o que recargó la
// página) vuelve a emitir en SU transmisión, sin pedir cupo: el lugar es suyo (RN-2 y RN-3 de
// specs/transmision-reconexion.spec.md). Devuelve el modo con el que estaba.
router.post('/:id/sala/transmision/retomar', async (req, res, next) => {
  try {
    if (exigirPoderEmitir(req, res, { video: false })) return;
    const session = await sesionAbierta(req.course._id);
    if (!session || !session.transmision?.activa) return res.status(409).json({ error: 'La transmisión ya terminó.' });
    const t = session.transmision;
    if (!t.docente || String(t.docente) !== String(req.userId)) {
      return res.status(403).json({ error: 'Solo el docente que la empezó puede retomarla.' });
    }
    logAudit(req, t.soloVoz ? 'voz.retomar' : 'tx.retomar',
      [{ type: 'course', id: req.course._id, name: req.course.name }], { sessionId: String(session._id) });
    res.json({ ok: true, modo: { micro: !!t.micro, pantalla: !!t.pantalla, camara: !!t.camara, soloVoz: !!t.soloVoz } });
  } catch (err) { next(err); }
});

router.post('/:id/sala/transmision/cerrar', async (req, res, next) => {
  try {
    if (exigirPoderEmitir(req, res, { video: false })) return;

    const session = await sesionAbierta(req.course._id);
    if (!session || !session.transmision?.activa) return res.json({ ok: true, yaEstaba: true });

    const soloVoz = session.transmision.soloVoz === true;
    // Lo que el proceso de medios sabe de esta sala, para el registro (H9). Sin el proceso, se
    // cierra igual con lo que haya.
    const datos = await medios.datosDeSala(session._id);
    // ¿La cortó el docente o falló al arrancar? (specs/transmision-como-termino.spec.md, D1)
    const motivo = tx.motivoDeCierre(req.body, { iniciadaAt: session.transmision.iniciadaAt });
    const registro = await tx.cerrar(session, {
      ...motivo,
      metricas:   tx.metricasDeMedios(datos),
    });
    await medios.cerrarSala(session._id);
    await live.systemMessage(session, soloVoz
      ? 'La docente dejó de hablar en la sala.'
      : 'Terminó la transmisión de la clase.');
    logAudit(req, soloVoz ? 'voz.stop' : 'tx.stop',
      [{ type: 'course', id: req.course._id, name: req.course.name }],
      { sessionId: String(session._id), cerradaPor: motivo.cerradaPor, ...(motivo.error ? { error: motivo.error.nombre } : {}) });

    // ¿Le preguntamos cómo anduvo? (specs/transmision-encuesta.spec.md, D2). Mejor esfuerzo:
    // si algo falla acá, la transmisión ya se cerró igual (RN-4).
    let encuesta = null;
    try {
      encuesta = await encuestaPara(req, registro, motivo.cerradaPor);
    } catch (e) { encuesta = null; }
    res.json({ ok: true, ...(encuesta ? { encuesta } : {}) });
  } catch (err) { next(err); }
});

// POST /courses/:id/sala/transmision/modo — prende y apaga micrófono, pantalla y cámara.
router.post('/:id/sala/transmision/modo', async (req, res, next) => {
  try {
    // Prender pantalla o cámara es video: con solo el módulo `hablar` no se puede (CA-07b).
    // Apagarlas, o tocar el micrófono, alcanza con la voz.
    const pideVideo = req.body?.pantalla === true || req.body?.camara === true;
    if (exigirPoderEmitir(req, res, { video: pideVideo })) return;

    const session = await sesionAbierta(req.course._id);
    if (!session || !session.transmision?.activa) {
      return fallar(req, res, 409, 'La transmisión no está al aire');
    }

    const cambios = {};
    for (const k of ['micro', 'pantalla', 'camara']) {
      if (k in (req.body || {})) cambios[k] = req.body[k] === true;
    }
    await tx.cambiarModo(session, cambios);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// POST /courses/:id/sala/transmision/ticket — LA ÚNICA PUERTA al proceso de medios.
//
// Ver D4: el proceso de medios no consulta Mongo ni conoce roles. Solo verifica esta firma.
// Reimplementar los permisos allá sería fabricar la segunda copia que se queda vieja, que es
// exactamente lo que produjo la fuga de datos por la API del curso.
router.post('/:id/sala/transmision/ticket', async (req, res, next) => {
  try {
    if (exigirModulo(req, res)) return;

    const session = await sesionAbierta(req.course._id);
    if (!session) return fallar(req, res, 409, 'La sala está cerrada');

    const ctx = ctxTx(req);
    // Qué puede publicar: todo sale de UNA función pura (services/transmision.js), la misma que
    // pinta los botones. `emitir` puede ser true, 'audio' (Hablar: el alumno con "Todos pueden
    // hablar") o false.
    const { emitir, video } = tx.datosDelTicket(session, ctx);
    // Quien no emite tiene que poder al menos mirar. Si no puede ninguna de las dos, no hay
    // ticket: no existe un motivo legítimo para abrir el WebSocket.
    if (!emitir && !tx.puedeVer(session, ctx)) {
      return fallar(req, res, 403, 'No hay una transmisión para vos en esta sala');
    }

    const u = usuario(req);
    const ticket = jwt.sign({
      sid: String(session._id),
      cid: String(req.course._id),
      uid: String(u._id),
      nom: u.name || '',
      rol: u.role || '',
      emitir,
      video,
      // La cámara del alumno para el docente (specs/camaras-alumnos.spec.md).
      ...(tx.puedeCamaraAlumno(session, ctx) ? { camara: true } : {}),
    }, process.env.JWT_SECRET, { expiresIn: TICKET_TTL_S });

    const soloVoz = session.transmision?.soloVoz === true;
    const capa    = soloVoz ? 'voz' : (session.transmision?.capaMax || '360p');
    res.json({
      ticket,
      ttl:  TICKET_TTL_S,
      capa,
      // Lo que el alumno ve ANTES de decidir mirar o escuchar (D12 y H6).
      mbPorHora: aforo.estimarMB(capa, 60),
    });
  } catch (err) { next(err); }
});

// POST /courses/:id/sala/transmision/voz — "Solo yo hablo" / "Todos pueden hablar".
//
// Ver H2 y H8 de specs/sala-hablar.spec.md. Es el espejo del interruptor de escribir en el
// chat, con UNA diferencia: cerrar la voz corta a los alumnos EN EL ACTO, sin esperar el poll,
// porque el ticket se verificó al conectar y un alumno que ya hablaba seguiría hablando.
router.post('/:id/sala/transmision/voz', async (req, res, next) => {
  try {
    if (exigirPoderEmitir(req, res, { video: false })) return;

    const session = await sesionAbierta(req.course._id);
    if (!session || !session.transmision?.activa) {
      return fallar(req, res, 409, 'Primero tocá "Hablar"');
    }

    const abierta = req.body?.abierta === true;
    if (abierta === (session.transmision.vozAbierta === true)) {
      return res.json({ ok: true, vozAbierta: abierta, yaEstaba: true });
    }

    await tx.cambiarVoz(session, abierta);
    // Mejor esfuerzo: con el proceso de medios caído el modo ya quedó guardado y los alumnos se
    // enteran por el poll (RH-9). La sala no se rompe por el audio.
    if (!abierta) await medios.cerrarVoces(session._id);

    await live.systemMessage(session, abierta
      ? `${usuario(req).name} habilitó a todos a hablar: mantené apretado el botón del micrófono.`
      : `${usuario(req).name} volvió a "solo yo hablo".`);
    logAudit(req, abierta ? 'voz.abrir_alumnos' : 'voz.cerrar_alumnos',
      [{ type: 'course', id: req.course._id, name: req.course.name }],
      { sessionId: String(session._id) });

    res.json({ ok: true, vozAbierta: abierta });
  } catch (err) { next(err); }
});

// POST /courses/:id/sala/transmision/mano — el alumno levanta o baja la mano.
//
// Va por HTTP y su resultado viaja por el POLL, no por el WebSocket: la cola de manos aguanta
// perfectamente 4 segundos de retraso, y así el WebSocket queda solo para lo que de verdad no
// puede esperar (D3).
router.post('/:id/sala/transmision/mano', async (req, res, next) => {
  try {
    if (exigirModulo(req, res)) return;

    const session = await sesionAbierta(req.course._id);
    if (!session) return fallar(req, res, 409, 'La sala está cerrada');

    const levantar = req.body?.levantar !== false;
    const ctx = ctxTx(req);

    if (levantar && !tx.puedeLevantarMano(session, ctx)) {
      return fallar(req, res, 403, 'No podés pedir la palabra en este momento');
    }

    const manos = levantar
      ? tx.levantarMano(session.transmision.manos, usuario(req))
      : tx.bajarMano(session.transmision.manos, req.userId);

    await tx.guardarManos(session._id, manos);

    // Bajar la mano de quien TIENE la palabra se la quita: son la misma acción desde el punto
    // de vista del alumno ("ya está, terminé").
    if (!levantar && String(session.transmision.palabra || '') === String(req.userId)) {
      await tx.quitarLaPalabra(session._id);
      await medios.palabra(session._id, null);   // se le corta en el acto (sala-palabra-alumno)
    }

    res.json({ ok: true, manos: manos.length });
  } catch (err) { next(err); }
});

// POST /courses/:id/sala/transmision/palabra/:uid — el docente da o quita la palabra.
router.post('/:id/sala/transmision/palabra/:uid', async (req, res, next) => {
  try {
    if (exigirPoderEmitir(req, res)) return;
    if (!mongoose.isValidObjectId(req.params.uid)) {
      return fallar(req, res, 400, 'Alumno no encontrado');
    }

    const session = await sesionAbierta(req.course._id);
    if (!session) return fallar(req, res, 409, 'La sala está cerrada');

    // `dar=false` quita la palabra a quien la tenga.
    if (req.body?.dar === false) {
      await tx.quitarLaPalabra(session._id);
      await medios.palabra(session._id, null);   // se le corta en el acto (sala-palabra-alumno)
      logAudit(req, 'tx.revoke_mic',
        [{ type: 'course', id: req.course._id, name: req.course.name },
         { type: 'user',   id: req.params.uid, name: '' }],
        { sessionId: String(session._id) });
      return res.json({ ok: true });
    }

    const alumno = req.course.students.find(s => String(s._id) === req.params.uid);
    if (!alumno) return fallar(req, res, 404, 'Ese alumno no está en la materia');

    const motivo = tx.porQueNoLaPalabra(session, alumno._id);
    if (motivo) return fallar(req, res, 409, motivo);

    // Permisos de la escuela (specs/videollamadas-permisos.spec.md).
    const permisos = alumnosEnVideollamadas(res.locals.school);
    if (!permisos.hablar) return fallar(req, res, 403, 'En esta escuela los alumnos no pueden hablar en las videollamadas.');
    if (permisos.bloqueados.includes(String(alumno._id))) return fallar(req, res, 403, 'La escuela no le permite a este alumno hablar en las videollamadas.');
    const camara = req.body?.camara === true && permisos.camara;
    await tx.darLaPalabra(session._id, alumno._id, { camara });
    await medios.palabra(session._id, alumno._id);   // al que la tenía antes, se le corta
    await live.systemMessage(session,
      `${usuario(req).name} le dio la palabra a ${alumno.name}.`);

    logAudit(req, 'tx.grant_mic',
      [{ type: 'course', id: req.course._id, name: req.course.name },
       { type: 'user',   id: alumno._id,     name: alumno.name }],
      { sessionId: String(session._id), camara });

    res.json({ ok: true });
  } catch (err) { next(err); }
});

// ── Historial de clases ──────────────────────────────────────────────────────

// GET /courses/:id/sala/clases — listado de clases anteriores.
// Va ANTES de cualquier ruta con :sid para que "clases" no se lea como un id.
router.get('/:id/sala/clases', async (req, res, next) => {
  try {
    const sesiones = await RoomSession.find({ course: req.course._id })
      .sort({ openedAt: -1 }).limit(60).lean();

    // Presentes de cada sesión, en una sola query en vez de una por clase.
    const ids   = sesiones.map(s => s._id);
    const pres  = await RoomPresence.find({ session: { $in: ids } })
      .select('session userRole').lean();
    const porSesion = new Map();
    for (const p of pres) {
      if (live.STAFF_ROLES.includes(p.userRole)) continue;
      const k = String(p.session);
      porSesion.set(k, (porSesion.get(k) || 0) + 1);
    }

    res.render('rooms/clases', {
      course: req.course,
      fmt:    live.fmt,
      total:  req.course.students.length,
      sesiones: sesiones.map(s => ({
        ...s,
        presentes: porSesion.get(String(s._id)) || 0,
        enVivo:    !s.closedAt,
      })),
    });
  } catch (err) { next(err); }
});

// Carga una sesión de ESTA materia. El chequeo de pertenencia no es decorativo: sin él,
// cambiar el id en la barra de direcciones dejaría leer la clase de otra división.
async function cargarSesion(req, res, next) {
  if (!mongoose.isValidObjectId(req.params.sid)) {
    return fallar(req, res, 404, 'Clase no encontrada');
  }
  const session = await RoomSession.findOne({ _id: req.params.sid, course: req.course._id });
  if (!session) return fallar(req, res, 404, 'Clase no encontrada');
  req.session_ = session;
  next();
}

// GET /courses/:id/sala/clases/:sid — transcripción + asistencia de una clase.
router.get('/:id/sala/clases/:sid', cargarSesion, async (req, res, next) => {
  try {
    const [mensajes, presences, transmisiones] = await Promise.all([
      RoomMessage.find({ session: req.session_._id }).sort({ seq: 1 }).lean(),
      RoomPresence.find({ session: req.session_._id }).lean(),
      // Cómo terminó cada transmisión de esta clase (specs/transmision-como-termino.spec.md, D4).
      Transmision.find({ session: req.session_._id }).sort({ iniciadaAt: 1 })
        .select('iniciadaAt terminadaAt cerradaPor error soloVoz equipo').lean(),
    ]);

    const porUser = new Map(presences.map(p => [String(p.user), p]));
    const asistencia = req.course.students.map(a => {
      const p = porUser.get(String(a._id));
      return {
        nombre:  a.name,
        presente: !!p,
        desde:   p ? p.firstSeenAt : null,
        minutos: p ? live.minutosPresente(p) : 0,
        // Minutos en la materia fuera de la sala (haciendo la actividad). null = clase anterior
        // a este dato; la vista no muestra nada (specs/sala-presencia-en-actividad.spec.md).
        enMateria: p ? live.minutosEnMateria(p) : null,
      };
    });

    res.render('rooms/session', {
      course:  req.course,
      fmt:     live.fmt,
      // ¿Este usuario puede abrir /courses/:id? De eso depende que el aviso de una actividad
      // muestre su botón "Ver actividad": el link va a la materia, y dirección y preceptoría
      // —que sí llegan a esta transcripción— reciben 403 ahí. Mismo criterio que el botón del
      // chat en vivo, resuelto acá porque la vista archivada no tiene JS que lo decida.
      puedeAbrirMateria: req.esGestor || req.esAlumno,
      // Los mismos helpers que usa el chat, para que la card de la transcripción diga el peso
      // y la extensión igual que la del día de la clase.
      pesoLegible: live.pesoLegible,
      etiquetaExt: live.etiquetaExt,
      sesion:  req.session_,
      mensajes,
      asistencia,
      transmisiones: transmisiones.map(t => ({ ...t, como: tx.comoTermino(t) })),
      presentes: asistencia.filter(a => a.presente).length,
      // Una clase purgada conserva su asistencia pero ya no su conversación (3 meses,
      // cleanup-rooms.js). Distinguir "no hay mensajes" de "los mensajes ya no están" evita
      // que la pantalla parezca rota.
      purgada: mensajes.length === 0
               && !!req.session_.closedAt
               && (Date.now() - new Date(req.session_.closedAt).getTime()) > live.PURGE_AFTER_MS,
    });
  } catch (err) { next(err); }
});

// GET /courses/:id/sala/clases/:sid/export?tipo=asistencia|transcripcion
router.get('/:id/sala/clases/:sid/export', cargarSesion, async (req, res, next) => {
  try {
    const tipo  = req.query.tipo === 'transcripcion' ? 'transcripcion' : 'asistencia';
    const fecha = new Date(req.session_.openedAt).toISOString().slice(0, 10);
    const slug  = req.course.name.replace(/[^\w]+/g, '-').toLowerCase();

    let csv;
    if (tipo === 'transcripcion') {
      const mensajes = await RoomMessage.find({ session: req.session_._id }).sort({ seq: 1 }).lean();
      csv = live.csvTranscripcion(mensajes);
    } else {
      const presences = await RoomPresence.find({ session: req.session_._id }).lean();
      csv = live.csvAsistencia(req.course.students, presences);
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${tipo}-${slug}-${fecha}.csv"`);
    res.send(csv);
  } catch (err) { next(err); }
});

module.exports = router;
