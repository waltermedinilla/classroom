// Reglas de la transmisión en vivo. Hermano de services/liveRoom.js y con su misma estructura:
// la primera mitad son funciones PURAS (reciben datos, no leen el reloj ni la base) y la
// segunda toca Mongo. Las puras se testean en tests/unit/transmision.test.js sin levantar nada.
//
// Ver specs/transmision-en-vivo.spec.md. Las constantes viven en config/transmision.js y el
// gobernador de ancho de banda en media/aforo.js.

const RoomSession = require('../models/RoomSession');
const Transmision = require('../models/Transmision');
const live        = require('./liveRoom');
const aforo       = require('../media/aforo');
const { CAPA_MAXIMA_EMISOR, PALABRA_INACTIVA_MS } = require('../config/transmision');

// El subdocumento por defecto, para una sesión guardada antes de que esta feature existiera.
// Mongoose devuelve los defaults del schema, pero una sesión traída con .lean() de un
// documento viejo trae `undefined`, y todo esto se pinta en el camino caliente.
const APAGADA = {
  activa: false, iniciadaAt: null,
  micro: false, pantalla: false, camara: false,
  // Hablar (specs/sala-hablar.spec.md): una sesión anterior queda en "Solo yo hablo".
  soloVoz: false, vozAbierta: false,
  capaMax: '360p', degradadaPor: '',
  palabra: null, palabraDesde: null, palabraCamara: false,
  manos: [],
};

const tx = (session) => (session && session.transmision) || APAGADA;

// ── Reglas puras ─────────────────────────────────────────────────────────────

// ¿Esta persona puede EMITIR en esta sala?
//
// `ctx.habilitado` es la respuesta de moduloActivoPara() y viene resuelta desde la ruta: acá no
// se consulta la escuela, porque esta función tiene que poder testearse sin base. Ver D10.
//
// ⭐ El alumno con la palabra también emite. Es la única forma en que un alumno publica algo, y
// la da el docente de a uno (D7).
function puedeEmitir(session, ctx) {
  if (!session) return false;
  if (ctx.esGestor) return !!ctx.habilitado;
  if (alumnoSinVoz(ctx)) return false;

  const t = tx(session);
  if (!t.activa || !t.palabra) return false;
  return String(t.palabra) === String(ctx.userId);
}

// ¿Esta persona puede VER la transmisión?
//
// Cualquiera que pueda estar en la sala, mientras esté al aire. NO se mira el módulo por
// persona: si se mirara, cada alumno tendría que estar en la lista de habilitados para ver a su
// profesora, que es exactamente el error que advierte config/modulos.js.
function puedeVer(session, ctx) {
  if (!session || !tx(session).activa) return false;
  return !!(ctx.esAlumno || ctx.esGestor || ctx.esPersonal);
}

// ¿Puede este alumno pedir la palabra?
// Silenciado en el chat = silenciado entero. Es la misma regla que ya rige para las imágenes en
// live.puedeCompartirImagen: silenciar a alguien no puede dejarle abierto el micrófono.
// Permisos de la escuela para sus alumnos (specs/videollamadas-permisos.spec.md): con "hablar"
// apagado, o el alumno bloqueado, no levanta la mano, no habla y no emite. Mirar, sí.
// `ctx.alumnos` lo arma la ruta; sin él (tests viejos, otros llamadores) rige lo de antes.
function alumnoSinVoz(ctx) {
  if (!ctx.esAlumno || !ctx.alumnos) return false;
  return ctx.alumnos.hablar === false || ctx.alumnos.bloqueados.includes(String(ctx.userId));
}

function puedeLevantarMano(session, ctx) {
  if (!session || !tx(session).activa) return false;
  if (!ctx.esAlumno) return false;
  if (alumnoSinVoz(ctx)) return false;
  return !estaSilenciado(session, ctx.userId);
}

function estaSilenciado(session, userId) {
  return (session.mutedStudents || []).some(u => String(u) === String(userId));
}

// ── Hablar (specs/sala-hablar.spec.md) ───────────────────────────────────────

// ¿Esta persona puede HABLAR en esta sala?
//
// · El gestor, si está habilitado (`ctx.habilitado` ya viene resuelto contra el módulo que
//   corresponde, `hablar` o `transmision`).
// · El alumno, con "Todos pueden hablar" y sin estar silenciado. ⭐ Al alumno NO se le mira el
//   módulo: se le pregunta a quien abrió la voz (D10). Si se le preguntara al alumno, cada chico
//   tendría que estar en una lista para poder contestarle a su profesora.
// · Preceptoría y dirección, nunca (RH-7): escuchan.
function puedeHablar(session, ctx) {
  if (!session) return false;
  const t = tx(session);
  if (!t.activa) return false;
  if (ctx.esGestor) return !!ctx.habilitado;
  if (!ctx.esAlumno) return false;
  if (alumnoSinVoz(ctx)) return false;
  if (t.vozAbierta !== true) return false;
  return !estaSilenciado(session, ctx.userId);
}

// Qué se firma en el ticket del proceso de medios (D4). Es la ÚNICA fuente de lo que esa
// persona puede publicar, así que se calcula en un solo lugar y se testea sin base.
//
//   emitir: true    → el docente, o el alumno con la palabra (D7). Nace sonando.
//   emitir: 'audio' → el alumno con "Todos pueden hablar". Solo voz, nace PAUSADA y suena
//                     mientras aprieta el botón (H3).
//   emitir: false   → escucha.
//
// El video lo lleva aparte: el docente lo tiene salvo en "Hablar" (soloVoz), y el alumno con
// la palabra solo si el docente le dio la cámara.
function datosDelTicket(session, ctx) {
  const NADA = { emitir: false, video: false };
  if (!session) return NADA;
  const t = tx(session);

  if (ctx.esGestor) {
    if (!puedeEmitir(session, ctx)) return NADA;
    return { emitir: true, video: t.soloVoz !== true };
  }
  if (puedeEmitir(session, ctx)) {
    // La cámara del alumno con la palabra, solo si la escuela la permite.
    const camaraOk = !ctx.alumnos || ctx.alumnos.camara !== false;
    return { emitir: true, video: t.palabraCamara === true && camaraOk };
  }
  if (puedeHablar(session, ctx)) return { emitir: 'audio', video: false };
  return NADA;
}

// ── Cámaras de los alumnos (specs/camaras-alumnos.spec.md) ─────────────────────
//
// ¿Este alumno puede tener la cámara prendida para que lo vea el docente? La decide el modo de
// la clase, el permiso de la escuela, y que el docente no se la haya apagado. Va en el ticket
// (`camara`); el proceso de medios no deja publicar la cámara sin eso.
function puedeCamaraAlumno(session, ctx) {
  if (!session || !ctx.esAlumno) return false;
  const t = tx(session);
  if (!t.activa || t.soloVoz === true) return false;
  if ((t.camaras || 'apagadas') !== 'docente') return false;
  if (ctx.alumnos && (ctx.alumnos.camara === false || ctx.alumnos.bloqueados.includes(String(ctx.userId)))) return false;
  if ((t.camarasApagadas || []).some(id => String(id) === String(ctx.userId))) return false;
  return true;
}

// ¿Puede el docente activar "Solo yo las veo"? Quien transmite, en una transmisión con video, en
// una escuela que permite la cámara de los alumnos.
function puedeCambiarCamaras(session, ctx) {
  if (!session || !ctx.esGestor) return false;
  const t = tx(session);
  if (!t.activa || t.soloVoz === true) return false;
  if (!puedeEmitir(session, ctx)) return false;
  return !ctx.alumnos || ctx.alumnos.camara !== false;
}

// ── La cola de manos ─────────────────────────────────────────────────────────
//
// Todas devuelven un array NUEVO: son puras, y así el llamador decide si guarda o no.

function levantarMano(manos, user, ahora = new Date()) {
  const lista = manos || [];
  // Levantar la mano dos veces no adelanta el turno. Es idempotente a propósito: el doble clic
  // y el reintento de un fetch son lo normal, no la excepción.
  if (lista.some(m => String(m.user) === String(user._id))) return lista;
  return [...lista, { user: user._id, nombre: user.name || '', desde: ahora }];
}

function bajarMano(manos, userId) {
  // Sacar a alguien del medio NO altera el orden de los demás: el que estaba tercero pasa a
  // segundo, no vuelve al final. El orden ES el dato de esta cola.
  return (manos || []).filter(m => String(m.user) !== String(userId));
}

const siguienteEnLaCola = (manos) => (manos && manos.length ? manos[0] : null);

const tieneLaMano = (manos, userId) =>
  (manos || []).some(m => String(m.user) === String(userId));

// ── La palabra ───────────────────────────────────────────────────────────────

// ¿Se le puede dar la palabra a esta persona? Devuelve null si sí, o el motivo del rechazo.
function porQueNoLaPalabra(session, alumnoId) {
  if (!session)             return 'La sala no está abierta';
  if (!tx(session).activa)  return 'La transmisión no está al aire';
  if (estaSilenciado(session, alumnoId)) {
    return 'Esa persona está silenciada en la sala. Sacale el silencio primero.';
  }
  return null;
}

// ¿Hay que cortarle la palabra por inactividad? El micrófono abierto y olvidado en la casa de
// un chico es lo peor que puede pasar en una sala de menores, así que se corta solo.
function palabraVencida(session, ahora = Date.now()) {
  const t = tx(session);
  if (!t.activa || !t.palabra || !t.palabraDesde) return false;
  return ahora - new Date(t.palabraDesde).getTime() > PALABRA_INACTIVA_MS;
}

// ── El estado que consume el poll ────────────────────────────────────────────

// La clave `transmision` que se agrega al JSON de estadoDeSala(). Una forma SOLA, siempre: la
// transmisión apagada devuelve el mismo objeto con los campos en su default, igual que hace la
// sala cerrada. Un cliente que reciba dos formas distintas termina lleno de `if (x && x.y)`.
function estadoParaCliente(session, ctx, extra = {}) {
  const t = tx(session);
  const activa = !!t.activa && !!session;

  return {
    activa,
    micro:    !!t.micro,
    pantalla: !!t.pantalla,
    camara:   !!t.camara,
    docente:  extra.docenteNombre || '',
    desde:    activa && t.iniciadaAt ? live.hora(t.iniciadaAt) : '',
    // La abrió quien mira: si se le cortó, puede retomarla (specs/transmision-reconexion.spec.md).
    esMia:    activa && !!t.docente && String(t.docente) === String(ctx.userId),

    capaMax:      t.capaMax || '360p',
    degradadaPor: t.degradadaPor || '',

    // Lo que decide qué botones se pintan. Va calculado en el SERVIDOR y no en el navegador,
    // por lo mismo que `puedoEscribir` en la sala: es el MISMO cálculo que autoriza el POST,
    // así que el botón no puede quedar prometiendo algo que el servidor va a rechazar.
    puedoVer:    puedeVer(session, ctx),
    // Para el docente: ¿puede darle la palabra con cámara? (specs/videollamadas-permisos.spec.md)
    alumnosCamara: !ctx.alumnos || ctx.alumnos.camara !== false,
    // Cámaras de los alumnos (specs/camaras-alumnos.spec.md).
    camaras: {
      modo: activa ? (t.camaras || 'apagadas') : 'apagadas',
      puedoCambiar: puedeCambiarCamaras(session, ctx),
      puedoPrender: puedeCamaraAlumno(session, ctx),
      meLaApagaron: !!(ctx.esAlumno && (t.camarasApagadas || []).some(id => String(id) === String(ctx.userId))),
    },
    puedoEmitir: puedeEmitir(session, ctx),

    // Hablar. Mismo criterio que `puedoEmitir`: calculado con la MISMA función que decide el
    // ticket, así el botón de pulsar no promete algo que el proceso de medios va a rechazar.
    soloVoz:     t.soloVoz === true,
    vozAbierta:  t.vozAbierta === true,
    puedoHablar: puedeHablar(session, ctx),
    puedoPedirLaPalabra: puedeLevantarMano(session, ctx),

    miMano: tieneLaMano(t.manos, ctx.userId),
    manos:  (t.manos || []).map(m => ({
      uid:    String(m.user),
      nombre: m.nombre || '—',
      desde:  live.hora(m.desde),
    })),

    palabra: t.palabra ? {
      uid:    String(t.palabra),
      nombre: (t.manos || []).find(m => String(m.user) === String(t.palabra))?.nombre
              || extra.palabraNombre || '—',
      camara: !!t.palabraCamara,
      mia:    String(t.palabra) === String(ctx.userId),
    } : null,

    // Cuántos están mirando. Lo sabe el proceso de medios, no la base: se inyecta desde la
    // ruta. Sin dato, 0 — nunca `undefined`, que en la vista se pinta como "undefined mirando".
    espectadores: extra.espectadores || 0,
  };
}

// ── Mongo ────────────────────────────────────────────────────────────────────

// Prende la transmisión. Devuelve { ok, transmision, error }.
//
// El gobernador corre ACÁ y no en el navegador: es el único lugar donde se sabe cuánta gente
// hay mirando en TODA la escuela, y es el que puede decir que no.
// ── Cómo terminó (specs/transmision-como-termino.spec.md) ────────────────────────────────

// D3. Celular o computadora, y el navegador, a partir del User-Agent. Pura. El orden importa:
// Edge y Samsung dicen "Chrome"; Chrome dice "Safari".
function equipoDe(userAgent) {
  const ua = String(userAgent || '');
  const tipo = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) ? 'celular' : 'computadora';
  const navegador = /Edg\//.test(ua) ? 'Edge'
    : /SamsungBrowser/.test(ua) ? 'Samsung'
    : /Firefox|FxiOS/.test(ua) ? 'Firefox'
    : /Chrome|CriOS/.test(ua) ? 'Chrome'
    : /Safari/.test(ua) ? 'Safari'
    : 'otro';
  return { tipo, navegador };
}

// D2 / RN-2. Los tipos de error que se guardan con su nombre; cualquier otro queda como 'otro'.
const ERRORES_CONOCIDOS = ['NotAllowedError', 'NotFoundError', 'NotReadableError', 'AbortError', 'OverconstrainedError', 'conexion'];
const MINUTOS_PARA_ERROR = 2;

// RN-1 y RN-2. Lo que llega del navegador al cerrar: si dice que fue una falla AL ARRANCAR (y
// la transmisión lleva menos de 2 minutos), se guarda como 'error' con el tipo; si no, 'docente'.
function motivoDeCierre(cuerpo, { iniciadaAt, ahora = new Date() } = {}) {
  const b = cuerpo || {};
  if (b.motivo !== 'error') return { cerradaPor: 'docente' };
  const desde = iniciadaAt ? new Date(iniciadaAt).getTime() : 0;
  if (!desde || ahora.getTime() - desde > MINUTOS_PARA_ERROR * 60 * 1000) return { cerradaPor: 'docente' };
  const e = b.error || {};
  const nombre = ERRORES_CONOCIDOS.includes(e.nombre) ? e.nombre : 'otro';
  return { cerradaPor: 'error', error: { nombre, mensaje: String(e.mensaje || '').slice(0, 200) } };
}

// Para "Clases anteriores" y el Monitor: cómo terminó, en palabras.
const TEXTO_ERROR = {
  NotAllowedError: 'no se dio permiso a la cámara o al micrófono',
  NotFoundError: 'el equipo no tiene cámara o micrófono',
  NotReadableError: 'la cámara estaba ocupada por otro programa',
  AbortError: 'la cámara estaba ocupada por otro programa',
  OverconstrainedError: 'la cámara no es compatible',
  conexion: 'no se pudo conectar con el servidor de video',
  otro: 'falló al arrancar',
};
function comoTermino(t) {
  if (!t) return '';
  if (t.cerradaPor === 'error') return 'se cortó: ' + (TEXTO_ERROR[(t.error && t.error.nombre) || 'otro'] || TEXTO_ERROR.otro);
  if (t.cerradaPor === 'caida') return 'se cortó: se reinició el servidor de video';
  if (t.cerradaPor === 'desconexion') return 'se cortó: el docente perdió la conexión';
  if (t.cerradaPor === 'cierre-sala') return 'terminó al cerrarse la sala';
  if (t.cerradaPor === 'docente') return 'la terminó el docente';
  return '';
}

async function abrir(session, course, docente, { espectadores = 0, clases = 0, modo = {}, equipo = null } = {}) {
  const soloVoz  = modo.soloVoz === true;
  const decision = aforo.decidir(espectadores, { clases });
  if (!decision.capa) {
    return { ok: false, error: decision.mensaje, motivo: decision.motivo };
  }

  // El emisor nunca sube más alto que el techo, aunque el gobernador permita más.
  const capa = decision.capa === '360p' ? CAPA_MAXIMA_EMISOR : decision.capa;

  const registro = await Transmision.create({
    session:  session._id,
    course:   course._id,
    school:   course.school,
    division: course.division?._id || course.division,
    docente:  docente._id,
    docenteNombre: docente.name || '',
    capaMaxAlcanzada: capa,
    soloVoz,
    ...(equipo ? { equipo } : {}),
  });

  await RoomSession.updateOne({ _id: session._id }, {
    $set: {
      'transmision.activa':       true,
      'transmision.iniciadaAt':   new Date(),
      'transmision.docente':      docente._id,
      'transmision.camaras':        'apagadas',
      'transmision.camarasApagadas': [],
      'transmision.sinEmisorDesde': null,
      // El micrófono y la CÁMARA arrancan prendidos y la pantalla apagada (C1 de
      // specs/transmision-camara-primero.spec.md, que reemplazó a D6 tras la prueba real del
      // 2026-11-22): el docente espera verse, como en Meet. La pantalla se comparte después.
      // "Hablar" (soloVoz) abre SOLO el micrófono, y arranca en "Solo yo hablo": abrirles la
      // voz a los alumnos es un segundo toque, consciente (H2 de specs/sala-hablar.spec.md).
      'transmision.micro':        soloVoz ? true  : modo.micro    !== false,
      'transmision.pantalla':     soloVoz ? false : modo.pantalla === true,
      'transmision.camara':       soloVoz ? false : modo.camara   !== false,
      'transmision.soloVoz':      soloVoz,
      'transmision.vozAbierta':   false,
      'transmision.vozAbiertaAt': null,
      'transmision.capaMax':      capa,
      'transmision.degradadaPor': decision.motivo,
      'transmision.palabra':      null,
      'transmision.palabraDesde': null,
      'transmision.palabraCamara': false,
      'transmision.manos':        [],
      // La transmisión ES actividad: sin esto, una clase expositiva de 35 minutos sin un solo
      // mensaje de chat se autocerraría en el medio (RN-4).
      lastActivityAt: new Date(),
    },
  });

  return { ok: true, transmision: registro, capa, aviso: decision.mensaje };
}

// Traduce lo que devuelve el proceso de video (mediaClient.datosDeSala) a los campos del
// registro histórico. UNA sola traducción para los dos caminos que cierran una transmisión
// ("Terminar" y cerrar la sala): antes solo la tenía "Terminar", y cerrar la sala transmitiendo
// guardaba 0 espectadores. Sin datos (proceso caído o sin respuesta), no pisa nada.
function metricasDeMedios(datos) {
  if (!datos) return {};
  return {
    picoEspectadores:             datos.pico || 0,
    alumnosQueHablaron:           datos.alumnosQueHablaron || 0,
    pulsacionesRechazadasPorTope: datos.rechazadasPorTope || 0,
  };
}

// Apaga la transmisión y cierra su registro histórico.
async function cerrar(session, { cerradaPor = 'docente', metricas = {}, error = null } = {}) {
  // Si se cierra con "Todos pueden hablar" prendido, ese rato también cuenta.
  await sumarVozAbierta(session).catch(() => {});

  await RoomSession.updateOne({ _id: session._id }, {
    $set: {
      'transmision.activa':        false,
      'transmision.sinEmisorDesde': null,
      'transmision.micro':         false,
      'transmision.pantalla':      false,
      'transmision.camara':        false,
      'transmision.soloVoz':       false,
      'transmision.vozAbierta':    false,
      'transmision.vozAbiertaAt':  null,
      'transmision.palabra':       null,
      'transmision.palabraDesde':  null,
      'transmision.palabraCamara': false,
      'transmision.manos':         [],
      'transmision.degradadaPor':  '',
    },
  });

  // Se cierra la ÚLTIMA abierta de esta sesión. Si no hay ninguna —porque el proceso de medios
  // se cayó y ya la cerró— no pasa nada: cerrar es idempotente.
  // Devuelve el registro ya cerrado (o null si no había ninguno abierto): la ruta de "Terminar"
  // lo usa para decidir si pregunta cómo anduvo (specs/transmision-encuesta.spec.md).
  return Transmision.findOneAndUpdate(
    { session: session._id, terminadaAt: null },
    { $set: { terminadaAt: new Date(), cerradaPor, ...(error ? { error } : {}), ...metricas } },
    { sort: { iniciadaAt: -1 }, new: true },
  );
}

// Prende o apaga micrófono, pantalla o cámara sin cortar la emisión.
async function cambiarModo(session, cambios) {
  const set = { lastActivityAt: new Date() };
  for (const k of ['micro', 'pantalla', 'camara']) {
    if (k in cambios) set[`transmision.${k}`] = cambios[k] === true;
  }
  // Prender pantalla o cámara convierte el "Hablar" en una transmisión completa. La ruta ya
  // verificó que ese docente tenga el módulo de video.
  if (cambios.pantalla === true || cambios.camara === true) set['transmision.soloVoz'] = false;
  await RoomSession.updateOne({ _id: session._id }, { $set: set });
  return set;
}

// Aplica una decisión del gobernador a una transmisión ya abierta. La usa el proceso de medios
// cuando el aforo cambia: las clases YA abiertas también bajan de calidad (criterio 20).
async function aplicarCapa(sessionId, capa, motivo) {
  await RoomSession.updateOne({ _id: sessionId }, {
    $set: { 'transmision.capaMax': capa, 'transmision.degradadaPor': motivo || '' },
  });
  if (motivo) {
    await Transmision.findOneAndUpdate(
      { session: sessionId, terminadaAt: null },
      { $inc: { degradaciones: 1 } },
      { sort: { iniciadaAt: -1 } },
    );
  }
}

// "Solo yo hablo" (false) / "Todos pueden hablar" (true). Toca `lastActivityAt` por lo mismo
// que cambiarModo: es actividad de la clase.
async function cambiarVoz(session, abierta) {
  const ahora = new Date();
  await RoomSession.updateOne({ _id: session._id }, {
    $set: {
      'transmision.vozAbierta':   abierta === true,
      'transmision.vozAbiertaAt': abierta === true ? ahora : null,
      lastActivityAt: ahora,
    },
  });
  if (abierta !== true) await sumarVozAbierta(session, ahora);
}

// Suma al registro histórico el rato que estuvo "Todos pueden hablar" (H9). Es para dimensionar
// cuánto se usa la voz de los alumnos, no para saber quién dijo qué.
async function sumarVozAbierta(session, ahora = new Date()) {
  const desde = session.transmision?.vozAbiertaAt;
  if (!desde) return;
  const segundos = Math.max(0, Math.round((ahora - new Date(desde)) / 1000));
  await Transmision.findOneAndUpdate(
    { session: session._id, terminadaAt: null },
    { $inc: { vozAbiertaSegundos: segundos } },
    { sort: { iniciadaAt: -1 } },
  );
}

async function guardarManos(sessionId, manos) {
  await RoomSession.updateOne({ _id: sessionId }, { $set: { 'transmision.manos': manos } });
}

async function darLaPalabra(sessionId, alumnoId, { camara = false } = {}) {
  await RoomSession.updateOne({ _id: sessionId }, {
    $set: {
      'transmision.palabra':       alumnoId,
      'transmision.palabraDesde':  new Date(),
      'transmision.palabraCamara': camara === true,
    },
  });
}

async function quitarLaPalabra(sessionId) {
  await RoomSession.updateOne({ _id: sessionId }, {
    $set: {
      'transmision.palabra':       null,
      'transmision.palabraDesde':  null,
      'transmision.palabraCamara': false,
    },
  });
}

module.exports = {
  // puras
  puedeEmitir, puedeVer, puedeLevantarMano, estaSilenciado, puedeHablar, datosDelTicket,
  levantarMano, bajarMano, siguienteEnLaCola, tieneLaMano,
  porQueNoLaPalabra, palabraVencida, estadoParaCliente, metricasDeMedios, APAGADA,
  alumnoSinVoz, puedeCamaraAlumno, puedeCambiarCamaras, equipoDe, motivoDeCierre, comoTermino, ERRORES_CONOCIDOS, TEXTO_ERROR,
  // mongo
  abrir, cerrar, cambiarModo, cambiarVoz, aplicarCapa, guardarManos,
  darLaPalabra, quitarLaPalabra,
};
