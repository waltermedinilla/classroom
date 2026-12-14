// Reloj de control de personal (specs/control-personal-zkteco.spec.md): las reglas PURAS.
// Leer las fichadas del protocolo "Push/ADMS", validarlas, calcular entrada y salida del día y la
// hora corrida del reloj. Sin base de datos: se prueba en tests/unit/reloj.test.js.

const crypto = require('crypto');

const TZ = process.env.SCHOOL_TZ || 'America/Argentina/Buenos_Aires';
const DOBLE_TOQUE_MIN = 10;       // dos fichadas a menos de 10 min son una sola (no hay salida)
const DIAS_ATRAS_MAX = 60;        // mínimo hacia atrás (cubre diciembre cuando arranca enero)
const FUTURO_MAX_MIN = 10;        // y las del futuro (con margen para un reloj un poco adelantado)
const DESFASE_AVISO_SEG = 5 * 60; // hora corrida más de 5 minutos → aviso
const SIN_CONTACTO_MIN = 60;      // en horario escolar, 1 h sin contacto → aviso

const F_LOCAL = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
// "YYYY-MM-DD HH:MM:SS" en la hora de la escuela.
const ahoraLocal = (d = new Date()) => F_LOCAL.format(d).replace('T', ' ');

const RE_FH = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;
// Segundos "de reloj" de una fecha y hora local (para restar dos horas locales entre sí).
function segundos(fh) {
  const m = RE_FH.exec(fh);
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1000;
}

// El número de serie que manda el reloj, limpio.
const serieLimpia = (sn) => String(sn || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 40);
// El número de la persona en el reloj: sin espacios ni ceros adelante ("00012345" = "12345").
const pinLimpio = (pin) => String(pin || '').trim().replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 24);

// Las fichadas de un POST ?table=ATTLOG. Un renglón por fichada:
//   PIN \t AAAA-MM-DD HH:MM:SS \t estado \t verificación \t código \t …
// Algunos firmwares separan con espacios: se acepta igual. Lo que no se entiende se descarta.
function leerAttlog(texto) {
  const out = [];
  for (const linea of String(texto || '').split(/\r?\n/)) {
    const l = linea.trim();
    if (!l) continue;
    let pin, fh, estado, verif;
    const t = l.split('\t');
    if (t.length >= 2 && RE_FH.test(t[1].trim())) {
      [pin, fh, estado, verif] = [t[0], t[1].trim(), t[2], t[3]];
    } else {
      const m = /^(\S+)\s+(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})(?:\s+(\d+))?(?:\s+(\d+))?/.exec(l);
      if (!m) continue;
      [, pin, fh, estado, verif] = m;
    }
    const p = pinLimpio(pin);
    if (!p || !RE_FH.test(fh)) continue;
    out.push({ pin: p, fechaHora: fh, estado: Number(estado) || 0, verificacion: Number(verif) || 0 });
  }
  return out;
}

// ¿Se acepta esta fecha y hora? No del futuro. Hacia atrás: todo el año en curso (pedido de Walter,
// 14/12/2026: que suba todo lo que guarda el reloj del año), y como mínimo los últimos 60 días, para
// que en enero todavía entre lo de diciembre.
function fechaAceptable(fh, ahora = ahoraLocal()) {
  const s = segundos(fh), a = segundos(ahora);
  if (Number.isNaN(s) || Number.isNaN(a)) return false;
  if (s > a + FUTURO_MAX_MIN * 60) return false;
  const inicioAnio = segundos(String(ahora).slice(0, 4) + '-01-01 00:00:00');
  return s >= Math.min(inicioAnio, a - DIAS_ATRAS_MAX * 86400);
}

// Entrada y salida de un día a partir de sus fichadas ('HH:MM:SS' o 'HH:MM', en cualquier orden).
// Entrada = la primera; salida = la última, si está a más de 10 min de la primera (si no, fue un
// doble toque). Devuelve horas 'HH:MM'.
function entradaSalida(horas) {
  const hs = (horas || []).map(h => String(h).slice(0, 8)).filter(h => /^\d{2}:\d{2}/.test(h)).sort();
  if (!hs.length) return { entrada: null, salida: null };
  const min = (h) => (+h.slice(0, 2)) * 60 + (+h.slice(3, 5));
  const entrada = hs[0].slice(0, 5);
  const ultima = hs[hs.length - 1];
  const salida = min(ultima) - min(hs[0]) > DOBLE_TOQUE_MIN ? ultima.slice(0, 5) : null;
  return { entrada, salida };
}

// Hora corrida: cuánto adelanta (+) o atrasa (−) el reloj, en segundos. Solo tiene sentido con una
// fichada que llega en el momento: si la diferencia pasa de 2 h, es una fichada vieja guardada en
// el reloj (sin internet) y no dice nada de la hora: null.
function desfase(fh, ahora = ahoraLocal()) {
  const d = segundos(fh) - segundos(ahora);
  if (Number.isNaN(d) || Math.abs(d) > 2 * 3600) return null;
  return Math.round(d);
}
const desfaseTexto = (seg) => {
  if (seg == null || Math.abs(seg) < DESFASE_AVISO_SEG) return '';
  const m = Math.round(Math.abs(seg) / 60);
  return `El reloj ${seg < 0 ? 'atrasa' : 'adelanta'} ${m} minuto${m === 1 ? '' : 's'}`;
};

// Lo que se le contesta al reloj en el saludo (GET /iclock/cdata). Le pide SOLO las fichadas
// (TransFlag), al momento (Realtime) y sin cifrar el contenido. No le manda ninguna orden.
function respuestaSaludo(serie) {
  return [
    `GET OPTION FROM: ${serie}`,
    'ATTLOGStamp=None',
    'OPERLOGStamp=9999',
    'ATTPHOTOStamp=9999',
    'ErrorDelay=60',
    'Delay=30',
    'TransTimes=00:00;14:05',
    'TransInterval=1',
    'TransFlag=TransData AttLog',
    'TimeZone=-3',
    'Realtime=1',
    'Encrypt=None',
  ].join('\n');
}

// Clave de la Vía B: se muestra una sola vez; se guarda solo su hash.
const generarClave = () => 'rlj_' + crypto.randomBytes(24).toString('base64url');
const hashClave = (clave) => crypto.createHash('sha256').update(String(clave || '')).digest('hex');
function claveValida(clave, hash) {
  if (!clave || !hash) return false;
  const a = Buffer.from(hashClave(clave), 'hex'), b = Buffer.from(String(hash), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const VERIFICACION = { 0: 'clave', 1: 'huella', 2: 'tarjeta', 3: 'clave', 4: 'tarjeta', 15: 'rostro', 25: 'palma' };
const verificacionTexto = (v) => VERIFICACION[v] || 'otro';

// ¿Hace demasiado que no habla? Solo en días hábiles y en horario escolar (7 a 19).
function sinContacto(ultimo, ahora = new Date()) {
  if (!ultimo) return true;
  const local = ahoraLocal(ahora);
  const dia = new Date(local.slice(0, 10) + 'T12:00:00Z').getUTCDay();
  const hora = +local.slice(11, 13);
  if (dia === 0 || dia === 6 || hora < 7 || hora >= 19) return false;
  return (ahora - new Date(ultimo)) > SIN_CONTACTO_MIN * 60e3;
}

module.exports = {
  TZ, DOBLE_TOQUE_MIN, DESFASE_AVISO_SEG, ahoraLocal, segundos, serieLimpia, pinLimpio, leerAttlog,
  fechaAceptable, entradaSalida, desfase, desfaseTexto, respuestaSaludo, generarClave, hashClave,
  claveValida, verificacionTexto, sinContacto,
};
