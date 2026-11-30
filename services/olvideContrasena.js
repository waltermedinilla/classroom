// "¿Olvidaste tu contraseña?" — la lógica. Ver specs/olvide-contrasena.spec.md.
//
// El flujo, sin sesión:
//   1. buscar(dni)              → las cuentas activas con ese DNI, con el correo TAPADO (R2).
//   2. pedir(dni, i, nuevo?)    → manda el enlace al correo de siempre o al nuevo (D1: opción C,
//                                 el cambio es inmediato; riesgo aceptado por Walter).
//   3. mirar(token)             → para dibujar la pantalla; NO consume nada (los antivirus de
//                                 los correos abren los enlaces antes que la persona).
//   4. completar(token, p1, p2) → guarda la contraseña, el correo nuevo si lo pidió (R3),
//                                 corta las sesiones (R5) y avisa al correo anterior (R6).
//
// Nunca throwea hacia la ruta por un error esperable: devuelve { ok:false, status, error }.

const User          = require('../models/User');
const PasswordReset = require('../models/PasswordReset');
const { enviar }    = require('./canales');
const { invalidateUser } = require('../middleware/cache');
const { LIMITES, APP_URL, canalActivo } = require('../config/verificacion');
const logger = require('../config/logger');

// La cuenta del dueño del sistema no puede cambiar su correo por acá: ese correo está fijo como
// constante de seguridad en varios archivos (mismo motivo que /courses/profile/change-email).
const CORREO_PROTEGIDO = 'waltermedinilla@gmail.com';

const MINUTOS_DE_ENLACE = 60;
const PEDIDOS_POR_HORA  = 5;
const LARGO_MINIMO      = 8;
const RE_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const limpiarDni = (d) => String(d || '').replace(/\D/g, '');
const normalizar = (c) => String(c || '').toLowerCase().trim();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// "natalia.sorolla@gmail.com" → "na*****la@gmail.com". Alcanza para reconocer el propio, no
// para leerle la dirección a otro. El dominio va entero: "gmail.com" no identifica a nadie y
// ayuda a acordarse de cuál era.
function tapar(correo) {
  const c = normalizar(correo);
  const at = c.lastIndexOf('@');
  if (at < 1) return c ? '*****' : '';
  const local = c.slice(0, at), dominio = c.slice(at + 1);
  let t;
  if (local.length <= 2)      t = local[0] + '****';
  else if (local.length <= 5) t = local[0] + '****' + local.slice(-1);
  else                        t = local.slice(0, 2) + '*****' + local.slice(-2);
  return t + '@' + dominio;
}

const primerNombre = (nombre) => {
  // Los nombres vienen "APELLIDO, Nombre Segundo": se saluda por el primer nombre.
  const n = String(nombre || '');
  const despues = n.includes(',') ? n.split(',')[1] : n;
  const p = despues.trim().split(/\s+/)[0] || '';
  return p ? p[0].toUpperCase() + p.slice(1).toLowerCase() : '';
};

const disponible = () => canalActivo('email');

async function cuentasDelDni(dni) {
  return User.find({ dni, active: true })
    .select('name email dni school role')
    .populate('school', 'name')
    .sort({ _id: 1 })
    .lean();
}

/** Paso 1. Las cuentas activas de un DNI, para elegir y confirmar el correo. */
async function buscar(dniCrudo) {
  if (!disponible()) return { ok: false, status: 503, error: 'Por ahora no podemos enviar correos. Pedile a la escuela que te restablezca la contraseña.' };
  const dni = limpiarDni(dniCrudo);
  if (dni.length < 6 || dni.length > 9) return { ok: false, status: 400, error: 'Escribí tu DNI, solo números.' };
  const cuentas = await cuentasDelDni(dni);
  if (!cuentas.length) {
    return { ok: false, status: 404, error: 'No encontramos una cuenta con ese DNI. Revisalo o pedile ayuda a la escuela.' };
  }
  return {
    ok: true,
    cuentas: cuentas.map((u, i) => ({
      i,
      nombre:  primerNombre(u.name),
      escuela: u.school?.name || '',
      correo:  tapar(u.email),
      tieneCorreo: !!u.email,
      puedeCambiarCorreo: normalizar(u.email) !== CORREO_PROTEGIDO,
    })),
  };
}

function urlDelEnlace(token) {
  return `${APP_URL}/olvide/nueva/${token}`;
}

function mensajeEnlace({ nombre, url, destino, cambiaCorreo, escuela }) {
  const firma = escuela || 'San José Conecta';
  const saludo = nombre ? `Hola, ${nombre}:` : 'Hola:';
  const texto = [
    saludo, '',
    'Pediste crear una contraseña nueva para entrar a la plataforma de la escuela. Entrá a esta dirección:',
    url, '',
    `El enlace vence en ${MINUTOS_DE_ENLACE / 60} hora y sirve una sola vez.`,
    cambiaCorreo ? `A partir de ahora vas a entrar con este correo: ${destino}.` : '',
    '',
    '¿No fuiste vos? Ignorá este correo y avisá en secretaría. Tu contraseña no cambia hasta que alguien use el enlace.',
    '', firma,
  ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#202124;max-width:520px">
      <div style="font-size:20px;font-weight:800;color:#1a3a6b;margin-bottom:12px">${esc(firma)}</div>
      <p>${esc(saludo)}</p>
      <p>Pediste crear una contraseña nueva para entrar a la plataforma de la escuela.</p>
      <p style="margin:24px 0;text-align:center">
        <a href="${esc(url)}" style="background:#1a73e8;color:#ffffff;text-decoration:none;padding:12px 26px;border-radius:22px;display:inline-block;font-weight:bold">Crear mi contraseña nueva</a>
      </p>
      <p style="color:#5f6368;font-size:13px">Si el botón no funciona, copiá y pegá esta dirección:<br><span style="word-break:break-all">${esc(url)}</span></p>
      <p style="color:#5f6368;font-size:13px">El enlace vence en ${MINUTOS_DE_ENLACE / 60} hora y sirve una sola vez.${cambiaCorreo ? ` A partir de ahora entrás con este correo: <b>${esc(destino)}</b>.` : ''}</p>
      <p style="color:#5f6368;font-size:13px">¿No fuiste vos? Ignorá este correo y avisá en secretaría. Tu contraseña no cambia hasta que alguien use el enlace.</p>
    </div>`;
  return { asunto: 'Creá tu contraseña nueva', texto, html };
}

// R6: el aviso al correo anterior. Es la única alarma que le queda a la persona si otro sabía su
// DNI (D1, opción C), así que sale tanto al PEDIR el cambio de correo como al COMPLETARLO.
function mensajeAviso({ nombre, cuando, nuevo, escuela }) {
  const firma = escuela || 'San José Conecta';
  const saludo = nombre ? `Hola, ${nombre}:` : 'Hola:';
  const que = cuando === 'pedido'
    ? `Alguien pidió cambiar el correo de tu cuenta a ${tapar(nuevo)} para restablecer la contraseña.`
    : (nuevo
      ? `Se cambió la contraseña de tu cuenta y ahora se entra con otro correo: ${tapar(nuevo)}.`
      : 'Se cambió la contraseña de tu cuenta.');
  const texto = [saludo, '', que, '', 'Si fuiste vos, no tenés que hacer nada.',
    'Si NO fuiste vos, avisá cuanto antes en secretaría o a un administrador de la plataforma.', '', firma].join('\n');
  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#202124;max-width:520px">
      <div style="font-size:20px;font-weight:800;color:#1a3a6b;margin-bottom:12px">${esc(firma)}</div>
      <p>${esc(saludo)}</p><p><b>${esc(que)}</b></p>
      <p>Si fuiste vos, no tenés que hacer nada.</p>
      <p style="color:#c5221f">Si <b>no</b> fuiste vos, avisá cuanto antes en secretaría o a un administrador de la plataforma.</p>
    </div>`;
  return { asunto: cuando === 'pedido' ? 'Pidieron cambiar el correo de tu cuenta' : 'Se cambió tu contraseña', texto, html };
}

async function avisar(destino, datos) {
  if (!destino) return;
  const r = await enviar('email', { destino, ...mensajeAviso(datos) });
  if (!r.ok) logger.warn(`[olvide] no salió el aviso al correo anterior: ${r.error}`);
}

/**
 * Paso 2. Manda el enlace. `correoNuevo` vacío = al correo de siempre.
 */
async function pedir({ dni: dniCrudo, i = 0, correoNuevo = '', correoNuevo2 = null }) {
  if (!disponible()) return { ok: false, status: 503, error: 'Por ahora no podemos enviar correos.' };
  const dni = limpiarDni(dniCrudo);
  const cuentas = dni.length >= 6 ? await cuentasDelDni(dni) : [];
  const cuenta = cuentas[Number(i) || 0];
  if (!cuenta) return { ok: false, status: 404, error: 'No encontramos esa cuenta. Empezá de nuevo.' };

  const actual = normalizar(cuenta.email);
  let destino = actual;
  let cambiaCorreo = false;
  const nuevo = normalizar(correoNuevo);
  if (nuevo) {
    if (correoNuevo2 !== null && normalizar(correoNuevo2) !== nuevo) {
      return { ok: false, status: 400, error: 'Los dos correos no coinciden.' };
    }
    if (!RE_CORREO.test(nuevo)) return { ok: false, status: 400, error: 'Ese correo no parece válido.' };
    if (actual === CORREO_PROTEGIDO) {
      return { ok: false, status: 403, error: 'El correo de esta cuenta no se puede cambiar por acá.' };
    }
    if (nuevo !== actual) {
      const otro = await User.findOne({ email: nuevo, _id: { $ne: cuenta._id } }).select('_id').lean();
      if (otro) return { ok: false, status: 409, error: 'Ese correo ya lo usa otra cuenta. Escribí otro.' };
      destino = nuevo;
      cambiaCorreo = true;
    }
  }
  if (!destino) return { ok: false, status: 400, error: 'Tu cuenta no tiene correo cargado: escribí uno nuevo.' };

  const ahora = new Date();
  // Límites por persona (R7), nunca por IP: la escuela sale toda por la misma.
  const recientes = await PasswordReset.find({ user: cuenta._id, enviadoEn: { $gte: new Date(ahora - 60 * 60 * 1000) } })
    .sort({ enviadoEn: -1 }).select('enviadoEn').lean();
  if (recientes.length) {
    const pasados = (ahora - recientes[0].enviadoEn) / 1000;
    if (pasados < LIMITES.segundosEntreEnvios) {
      const espera = Math.ceil(LIMITES.segundosEntreEnvios - pasados);
      return { ok: false, status: 429, esperaSegundos: espera, error: `Esperá ${espera} segundos antes de pedir otro.` };
    }
  }
  if (recientes.length >= PEDIDOS_POR_HORA) {
    return { ok: false, status: 429, error: 'Pediste muchos enlaces seguidos. Probá de nuevo en una hora.' };
  }
  const school = cuenta.school?._id || null;
  if (school) {
    const medianoche = new Date(ahora); medianoche.setHours(0, 0, 0, 0);
    const hoy = await PasswordReset.countDocuments({ school, enviadoEn: { $gte: medianoche } });
    if (hoy >= LIMITES.topeDiarioPorEscuela) {
      logger.warn(`[olvide] tope diario alcanzado: escuela=${school}`);
      return { ok: false, status: 429, error: 'La escuela llegó al límite de envíos por hoy. Probá mañana.' };
    }
  }

  const token = PasswordReset.nuevoToken();
  const pedido = await PasswordReset.create({
    user: cuenta._id, school, tokenHash: PasswordReset.hashear(token),
    destino, correoAnterior: actual || null, cambiaCorreo,
    enviadoEn: ahora, expiraEn: new Date(ahora.getTime() + MINUTOS_DE_ENLACE * 60 * 1000),
  });
  // Recién ahora se anulan los anteriores (R4): si el create fallara, no quedaría ninguno vivo.
  await PasswordReset.updateMany(
    { user: cuenta._id, usadoEn: null, _id: { $ne: pedido._id } },
    { $set: { usadoEn: ahora } },
  );

  const nombre = primerNombre(cuenta.name);
  const escuela = cuenta.school?.name || '';
  const envio = await enviar('email', { destino, ...mensajeEnlace({ nombre, url: urlDelEnlace(token), destino, cambiaCorreo, escuela }) });
  pedido.proveedor = envio.proveedor; pedido.envioId = envio.id; pedido.envioError = envio.error;
  if (!envio.ok) pedido.usadoEn = new Date();   // que el cooldown no corra por algo que no salió
  await pedido.save();
  if (!envio.ok) return { ok: false, status: 502, error: 'No pudimos enviar el correo. Probá de nuevo en un rato.' };

  if (cambiaCorreo && actual) await avisar(actual, { nombre, cuando: 'pedido', nuevo: destino, escuela });

  return {
    ok: true, destino, cambiaCorreo, minutos: MINUTOS_DE_ENLACE,
    esperaSegundos: LIMITES.segundosEntreEnvios,
    usuario: { _id: cuenta._id, name: cuenta.name, school },
  };
}

async function pedidoVivo(token) {
  if (!token || typeof token !== 'string' || token.length > 200) return null;
  const p = await PasswordReset.findOne({ tokenHash: PasswordReset.hashear(token) });
  return p && p.estaVivo() ? p : null;
}

/** Paso 3. Para la pantalla del enlace. No consume. */
async function mirar(token) {
  const p = await pedidoVivo(token);
  if (!p) return { ok: false, estado: 'vencido' };
  return { ok: true, estado: 'vivo', destino: p.destino };
}

/** Paso 4. Guarda la contraseña (y el correo nuevo, si lo pidió). */
async function completar(token, clave, clave2) {
  const p = await pedidoVivo(token);
  if (!p) return { ok: false, status: 410, estado: 'vencido', error: 'Este enlace ya no sirve. Pedí uno nuevo.' };
  const c = String(clave || '');
  if (c.length < LARGO_MINIMO) return { ok: false, status: 400, error: `La contraseña tiene que tener al menos ${LARGO_MINIMO} caracteres.` };
  if (c.length > 200) return { ok: false, status: 400, error: 'Esa contraseña es demasiado larga.' };
  if (c !== String(clave2 || '')) return { ok: false, status: 400, error: 'Las dos contraseñas no coinciden.' };

  // Se marca usado ANTES de tocar la cuenta y de forma atómica: dos pestañas con el mismo enlace
  // no pueden usarlo las dos.
  const tomado = await PasswordReset.findOneAndUpdate(
    { _id: p._id, usadoEn: null }, { $set: { usadoEn: new Date() } }, { new: true },
  );
  if (!tomado) return { ok: false, status: 410, estado: 'vencido', error: 'Este enlace ya se usó.' };

  const user = await User.findById(p.user).select('+password').populate('school', 'name');
  if (!user || user.active === false) return { ok: false, status: 410, estado: 'vencido', error: 'Esta cuenta ya no está activa.' };

  const anterior = normalizar(user.email);
  let cambioCorreo = false;
  if (p.cambiaCorreo && p.destino !== anterior) {
    const otro = await User.findOne({ email: p.destino, _id: { $ne: user._id } }).select('_id').lean();
    if (otro) return { ok: false, status: 409, error: 'Ese correo ya lo usa otra cuenta. Pedí un enlace nuevo con otro correo.' };
    user.setEmail(p.destino);
    cambioCorreo = true;
  }
  // Abrir el enlace prueba que el correo es de la persona (R3): queda verificado.
  if (normalizar(user.email) === p.destino) {
    user.emailVerifiedAt = new Date();
    user.emailVerifiedVia = 'enlace';
  }
  user.password = c;
  user.sesionesDesde = new Date();   // R5
  await user.save();
  invalidateUser(user._id);
  // Cualquier otro enlace vivo de esta persona deja de servir.
  await PasswordReset.updateMany({ user: user._id, usadoEn: null }, { $set: { usadoEn: new Date() } });

  const nombre = primerNombre(user.name);
  const escuela = user.school?.name || '';
  // R6: a la dirección anterior si cambió; si no, a la misma (confirma el cambio de contraseña).
  await avisar(anterior || user.email, { nombre, cuando: 'hecho', nuevo: cambioCorreo ? user.email : null, escuela });

  return { ok: true, email: user.email, cambioCorreo, correoAnterior: anterior, usuario: { _id: user._id, name: user.name, school: user.school?._id || null } };
}

module.exports = {
  disponible, buscar, pedir, mirar, completar, tapar, primerNombre,
  MINUTOS_DE_ENLACE, LARGO_MINIMO, PEDIDOS_POR_HORA, CORREO_PROTEGIDO,
};
