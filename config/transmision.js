// Constantes de la transmisión en vivo, TODAS acá y con su fundamento al lado.
//
// Mismo criterio que services/liveRoom.js: si algún día hay que aflojar el techo de calidad o
// cambiar el rango de puertos, se toca este archivo y nada más.
//
// ⚠️ Este archivo lo leen DOS procesos distintos: los workers de Express y el proceso de medios
// (media/servidor.js). No puede requerir mongoose ni ningún modelo — el proceso de medios no
// tiene conexión a la base y no debe tenerla (ver D4 de specs/transmision-en-vivo.spec.md).

// ── Presupuesto de ancho de banda ────────────────────────────────────────────

// Subida reservada a la transmisión, en Mbit/s.
//
// El VPS de Contabo tiene un puerto de entre 200 Mbit/s y 1 Gbit/s según el plan; 160 es el
// 80 % del PEOR caso, y el 20 % restante queda para el resto de la plataforma: las páginas, las
// entregas (15 GB en disco) y los backups.
//
// ⚠️ Es el número más importante del archivo y todavía NO está medido — sale de la hoja de
// datos de Contabo, no del cable. La Fase 0 de la spec existe para confirmarlo. Si el puerto
// resulta ser de 1 Gbit/s, acá se pone 800 y todo lo demás se acomoda solo.
const PRESUPUESTO_MBPS = 160;

// Consumo por espectador de cada capa, en Mbit/s, ya con el audio adentro.
//
// Los números de video son las capas estándar de simulcast (125 / 400 kbps a 180p / 360p) y el
// audio es Opus mono con DTX (~32 kbps). Se guardan SUMADOS y no por separado a propósito: la
// pregunta que se hace todo el tiempo es "cuánto me cuesta un alumno más", y esa pregunta no
// tiene sentido partida en dos.
const CAPAS = [
  { id: '360p',  mbps: 0.432, umbral: 0.60, etiqueta: 'Calidad media',  alto: 360 },
  { id: '180p',  mbps: 0.157, umbral: 0.80, etiqueta: 'Calidad baja',   alto: 180 },
  { id: 'audio', mbps: 0.032, umbral: 0.95, etiqueta: 'Solo audio',     alto: 0   },
];

// 720p NO está en la lista, y no es un olvido: un aula de 30 alumnos en 720p son 76 Mbit/s, el
// 47 % del presupuesto entero. Tres clases saturan el puerto y lo que se cae no es el video,
// es la plataforma para todos. Agregarlo acá sería deshacer la feature.
const CAPA_MAXIMA_EMISOR = '360p';

// La cámara chica de "pantalla grande, cámara chica" (C3 de specs/transmision-camara-primero).
// Mientras el docente comparte pantalla, cada alumno recibe ADEMÁS su cámara en la capa baja del
// simulcast (125 kbps, ~180p): en una esquina de un cuarto del ancho no se distingue de la
// media, y cuesta un tercio. Solo se manda cuando la sala está en la mejor capa; con el
// gobernador en 180p o en solo audio la esquina queda vacía y se ve solo la pantalla.
const CAMARA_CHICA_MBPS = 0.125;

// Cámaras de los alumnos (specs/camaras-alumnos.spec.md). Cada alumno sube una miniatura de
// 240x135 a 15 cuadros, ~110 kbps. En "Solo yo las veo" la recibe solo el docente: cuesta eso
// por cámara prendida. Máximo de cámaras por clase: las de una clase grande.
const MOSAICO_MBPS = 0.11;
const MOSAICO_KBPS_MAX = 110;
const MOSAICO_MAX_POR_CLASE = 40;
const FUENTE_MOSAICO = 'alumno-mosaico';

// Red de seguridad, NO el gobernador. El gobernador raciona ancho de banda (ver media/aforo.js);
// esto solo ataja un desborde raro —un bucle que abre salas, un script suelto— antes de que se
// coma el puerto. Con la escuela entera transmitiendo no se llega ni cerca.
const MAX_CLASES = 20;

// ── Cupo automático (specs/transmision-cupo-automatico.spec.md) ─────────────
//
// Apagado con TX_CUPO=0 en el .env: vuelve el comportamiento anterior (una capa para toda la
// escuela y sin lista de espera) sin necesidad de un deploy.
const CUPO_ACTIVO = process.env.TX_CUPO !== '0';

// D2. La SUBIDA real del VPS, medida con medir-capacidad.sh (Mbit/s). Mientras no esté medida
// (null), el presupuesto sigue siendo PRESUPUESTO_MBPS. Con el dato, el video usa el 70 % y el
// resto queda para las páginas, las entregas y todo lo demás.
//
// Medida el 2026-11-28 (medir-capacidad.sh, speedtest desde el VPS): subida 195,6 Mbit/s,
// bajada 262 Mbit/s, ping 62 ms; 4 núcleos Broadwell y 5,9 GB de RAM. Se toma 195. El 70 % para
// el video da un tope de ~137 Mbit/s: MÁS BAJO que los 160 que se usaban sin medir, que eran
// el 82 % de la subida real y no dejaban margen para el resto de la plataforma.
// TX_CAPACIDAD_MBPS en el .env la reemplaza sin deploy (por ejemplo, tras una nueva medición).
const CAPACIDAD_MEDIDA_MBPS = 195;
const CAPACIDAD_MBPS = Number(process.env.TX_CAPACIDAD_MBPS) > 0 ? Number(process.env.TX_CAPACIDAD_MBPS) : CAPACIDAD_MEDIDA_MBPS;
const PARTE_VIDEO = 0.70;
const presupuestoConfigurado = () => (CAPACIDAD_MBPS ? CAPACIDAD_MBPS * PARTE_VIDEO : PRESUPUESTO_MBPS);

const CUPO = {
  // D3. Entra una clase nueva si, con ella en calidad media, el consumo queda por debajo de
  // esto (el mismo umbral que hoy tiene la calidad media) …
  UMBRAL_ADMISION: 0.60,
  // … el procesador del proceso de medios está por debajo de esto (%) …
  CPU_MAX: 70,
  // … y la pérdida de paquetes promedio de los que miran, por debajo de esto (0..1).
  PERDIDA_MAX: 0.03,
  // … y la salida REAL del puerto, con la clase nueva, no pasa este porcentaje de la capacidad.
  PUERTO_MAX: 0.85,
  // D5. Las clases se mezclan (unas en media, otras en baja) hasta este porcentaje del
  // presupuesto; si ni así entra, se baja a solo audio hasta el umbral de audio.
  LIMITE_MEZCLA: 0.75,
  // D5. Para VOLVER a subir de calidad hay que quedar 10 puntos por debajo (histéresis).
  HISTERESIS: 0.10,
  // D4. Reserva del primero de la lista cuando se libera lugar.
  RESERVA_MS: 3 * 60 * 1000,
  // Un pedido de la lista que no se renueva (el docente cerró la pestaña) se cae a los 30 s.
  ESPERA_TTL_MS: 30 * 1000,
  // Una clase admitida que todavía no conectó su cámara cuenta como "al aire" este rato: sin
  // esto, dos docentes que tocan a la vez entrarían los dos en el último lugar.
  ADMITIDA_TTL_MS: 90 * 1000,
  // D1. Cada cuánto mide el proceso de medios.
  MEDICION_MS: 5000,
  // D2. Pérdida sostenida que achica el presupuesto: más de 5 % durante 30 s seguidos.
  PERDIDA_ACHIQUE: 0.05,
  ACHIQUE_SOSTENIDO_MS: 30 * 1000,
  // D6. Cuántos eventos guarda el registro del Monitor.
  REGISTRO_MAX: 200,
  // RN-4. Ventana del "uso" de un docente.
  USO_DIAS: 30,
};

// ── Ticket de acceso al proceso de medios ────────────────────────────────────

// Vida del ticket JWT que Express le firma al navegador (D4). 60 segundos alcanza de sobra para
// abrir el WebSocket y es lo que hace que revocarle la transmisión a alguien surta efecto
// enseguida: el ticket no se renueva desde el proceso de medios, hay que volver a Express.
const TICKET_TTL_S = 60;

// ── La palabra del alumno ────────────────────────────────────────────────────

// Sin audio durante este rato, la palabra se corta sola. Evita el micrófono abierto y olvidado
// en la casa de un chico, que es lo peor que puede pasar en una sala de menores.
const PALABRA_INACTIVA_MS = 5 * 60 * 1000;

// ── Hablar (specs/sala-hablar.spec.md) ───────────────────────────────────────

// Cuántas voces suenan A LA VEZ en una sala: el docente más dos alumnos (H4, decidido por el
// usuario el 2026-09-23). Es lo que hace que el costo NO dependa de cuántos aprieten: cada
// oyente recibe como mucho 3 voces, siempre. Sin tope, con 30 micrófonos abiertos, son
// 35 Mbit/s por aula y la plataforma entera se cae con 15 aulas.
const MAX_VOCES = 3;

// Ninguna pulsación del alumno dura más que esto. Es la defensa contra el `touchend` que se
// pierde en un celular: sin ella, el micrófono de un chico quedaría abierto sin que lo sepa.
// Se controla en el navegador Y en el proceso de medios. Se puede pisar por entorno solo para
// los tests, que no pueden esperar un minuto.
const MAX_PULSACION_MS = Number(process.env.MAX_PULSACION_MS || 60 * 1000);

// Opus afinado para voz (H5). Más de 24 kbps no se oye distinto en el parlante de un celular.
const VOZ_MAX_BITRATE = 24000;

// 60 ms por paquete y no los 20 de siempre. MEDIDO el 2026-09-23 con getStats() en Chromium, con
// un tono continuo (el peor caso: no hay silencios para el DTX):
//
//   ptime 20 → 51 paquetes/s → 24 kbps de audio + ~27 de cabeceras = ~51 kbps en la red
//   ptime 60 → 17 paquetes/s → 24 kbps de audio +  ~9 de cabeceras = ~33 kbps en la red
//
// Las cabeceras (RTP con sus extensiones, SRTP, UDP, IP) son ~67 bytes POR PAQUETE sin importar
// cuánto audio lleve: con paquetes de 20 ms pesaban más que la voz. El costo son 40 ms más de
// retraso, que en una clase no se notan. El que lo aplica es public/js/transmision.js
// (`opusPtime`); un navegador que lo ignore manda a 20 ms y sigue andando, solo más caro.
const VOZ_PTIME = 60;

// DOS números a propósito, que no hay que unificar:
//   · VOZ_KBPS_POR_VOZ: una voz sonando, en el PEOR navegador (el que ignore el ptime de 60 y
//     mande a 20: ~51 kbps medidos). El gobernador cuenta el peor caso por oyente — MAX_VOCES
//     voces a la vez —: 0,15 Mbit/s.
//   · VOZ_KBPS_TIPICO: lo que se le MUESTRA al alumno antes de tocar "Escuchar" — una voz a
//     ~33 kbps (ptime 60) que habla el 60 % del tiempo, redondeado para arriba. Mostrarle el
//     peor caso (68 MB/h) lo asustaría con un número que no va a gastar; el típico da 11 MB/h.
const VOZ_KBPS_POR_VOZ = 50;
const VOZ_KBPS_TIPICO  = 24;

// ── Red ──────────────────────────────────────────────────────────────────────

// Puerto local del proceso de medios. Solo escucha en 127.0.0.1: quien entra de afuera pasa
// por Caddy, que además es quien termina el TLS.
const MEDIA_PORT = Number(process.env.MEDIA_PORT || 4100);

// Ruta del WebSocket de señalización, tal como la publica Caddy.
const WS_PATH = '/rtc';

// Rango de puertos UDP por donde viaja el media. Son 200: cada transporte de WebRTC toma uno,
// así que alcanza para 200 conexiones simultáneas por worker de mediasoup.
//
// ⚠️ Hay que abrirlos en ufw, que hoy permite 22, 80 y 443 y nada más. Sin esto la señalización
// anda perfecto, el estado dice "transmitiendo" y NO HAY AUDIO — el síntoma más difícil de
// diagnosticar de todos, porque parece un problema de WebRTC y es el firewall.
const RTC_MIN_PORT = Number(process.env.RTC_MIN_PORT || 40000);
const RTC_MAX_PORT = Number(process.env.RTC_MAX_PORT || 40199);

// IP pública que el SFU anuncia en sus candidatos ICE.
//
// ⭐⭐ ACÁ ESTÁ EL ERROR QUE MÁS CARO SALE DE TODA LA FEATURE, Y NO DA NINGÚN SÍNTOMA ÚTIL.
//
// Escuchar en `0.0.0.0` es lo natural y es lo que estaba escrito acá al principio. El problema
// es que mediasoup entonces ANUNCIA `0.0.0.0` como dirección del candidato ICE — y ninguna
// máquina del mundo puede conectarse a 0.0.0.0.
//
// Lo brutal es cómo se ve: la señalización anda perfecto, el transporte se crea, el productor
// se crea, el simulcast reporta sus dos capas, la aplicación dice "transmitiendo"… y no viaja
// un solo byte. `packetsSent: 0`, para siempre, sin un error en ningún log. Se descubrió el
// 2026-08-31 probándolo en el navegador; ningún test de señalización lo habría visto, porque
// la señalización está bien.
//
// La regla de mediasoup es: si escuchás en 0.0.0.0, TENÉS que anunciar una IP alcanzable.
// Así que si nadie la fijó, se detecta sola — y si no se puede detectar, el proceso se niega
// a arrancar en vez de quedar transmitiendo al vacío (ver media/servidor.js).
//
// En el VPS de Contabo la IP pública está DIRECTAMENTE sobre eth0 (169.58.248.255/17, sin NAT),
// así que la detección encuentra la correcta sin configurar nada. En una máquina detrás de NAT
// —o si algún día hay un proveedor que sí NATea— hay que fijar `RTC_ANNOUNCED_IP` a mano con
// la IP pública, porque eso no se puede adivinar desde adentro.
const RTC_LISTEN_IP = process.env.RTC_LISTEN_IP || '0.0.0.0';

// La IPv4 más "anunciable" de la máquina.
//
// No alcanza con tomar la primera no interna: en la máquina de desarrollo la primera que
// aparece es la de **Tailscale** (rango 100.64.0.0/10), que no sirve para probar con dos
// navegadores en la red de casa. Así que se ordenan por preferencia:
//
//   1. Pública          → es lo que tiene el VPS de Contabo en eth0. La correcta en producción.
//   2. LAN privada      → 192.168.x, 10.x, 172.16-31.x. La correcta para probar en casa.
//   3. CGNAT / Tailscale→ 100.64-127.x. Último recurso: funciona, pero solo dentro de esa red.
//
// Se descartan del todo las link-local (169.254.x), que nunca sirven para esto.
function detectarIp() {
  const nets = require('os').networkInterfaces();
  const candidatas = [];

  for (const nombre of Object.keys(nets)) {
    for (const n of nets[nombre] || []) {
      const esV4 = n.family === 'IPv4' || n.family === 4;
      if (!esV4 || n.internal) continue;
      candidatas.push(n.address);
    }
  }

  const rango = (ip) => {
    const [a, b] = ip.split('.').map(Number);
    if (a === 169 && b === 254) return 9;                       // link-local: inservible
    if (a === 100 && b >= 64 && b <= 127) return 3;             // CGNAT / Tailscale
    if (a === 10) return 2;
    if (a === 192 && b === 168) return 2;
    if (a === 172 && b >= 16 && b <= 31) return 2;
    return 1;                                                    // pública
  };

  const ordenadas = candidatas.filter(ip => rango(ip) < 9).sort((x, y) => rango(x) - rango(y));
  return ordenadas[0] || null;
}

// Las otras que había, para poder escribirlas en el log del arranque.
//
// ⚠️ En el VPS no hay ambigüedad: hay una sola interfaz y su IP es pública, así que gana por
// rango. En una máquina de desarrollo con Wi-Fi + VirtualBox + Tailscale hay tres candidatas
// del mismo rango y la elección es un empate resuelto por el orden en que las lista el sistema.
// Por eso el proceso las IMPRIME TODAS al arrancar: si eligió mal, se ve en el acto en vez de
// descubrirse como "no se escucha nada". Se arregla con RTC_ANNOUNCED_IP en el .env.
function ipsCandidatas() {
  const nets = require('os').networkInterfaces();
  const out = [];
  for (const nombre of Object.keys(nets)) {
    for (const n of nets[nombre] || []) {
      const esV4 = n.family === 'IPv4' || n.family === 4;
      if (esV4 && !n.internal) out.push(`${nombre}=${n.address}`);
    }
  }
  return out;
}

// `null` es un valor legítimo solo cuando se escucha en una IP concreta: ahí mediasoup anuncia
// esa misma, que ya es alcanzable.
const RTC_ANNOUNCED_IP = process.env.RTC_ANNOUNCED_IP
  || (RTC_LISTEN_IP === '0.0.0.0' || RTC_LISTEN_IP === '::' ? detectarIp() : null);

// Cuántos workers de mediasoup levantar. Cada uno es un proceso C++ que usa un núcleo; el VPS
// tiene 8 y la app se lleva 2. Con 4 sobra para toda la escuela: un SFU no transcodifica, solo
// reenvía paquetes.
const MEDIA_WORKERS = Number(process.env.MEDIA_WORKERS || 4);

// ── Códecs ───────────────────────────────────────────────────────────────────

// VP8 y no VP9/AV1: es el que TODOS los navegadores encodean por hardware, incluidas las
// netbooks del aula. VP9 comprime mejor y le cuesta la CPU al docente, que es justo la máquina
// más débil de la cadena.
const CODECS = [
  { kind: 'audio', mimeType: 'audio/opus', clockRate: 48000, channels: 2,
    parameters: { useinbandfec: 1, usedtx: 1 } },
  { kind: 'video', mimeType: 'video/VP8', clockRate: 90000,
    parameters: { 'x-google-start-bitrate': 400 } },
];

const CAPAS_BY_ID = Object.fromEntries(CAPAS.map(c => [c.id, c]));

// La voz (Hablar) NO está en CAPAS a propósito: CAPAS es la escalera de VIDEO que recorre
// capaPermitida(), y meterla ahí dejaría al gobernador "degradar" una clase con pantalla a solo
// voz, que es otro módulo. Se la conoce aparte, con su peor caso por oyente.
const MBPS_VOZ = MAX_VOCES * VOZ_KBPS_POR_VOZ / 1000;

// Cuánto consume un espectador en esta capa. Una capa desconocida devuelve 0 y NO revienta:
// esto se llama en el camino caliente y un dato viejo no puede tumbar la sala.
// Transmisión fantasma (specs/transmision-reconexion.spec.md). Cuánto se espera a que vuelva el
// docente que perdió la conexión antes de dar la transmisión por terminada, y cada cuánto la
// app compara lo que cree la base con lo que sabe el proceso de video.
const GRACIA_MS  = Math.max(30 * 1000, Number(process.env.TX_GRACIA_MS) || 2 * 60 * 1000);
const BARRIDO_MS = 30 * 1000;

const mbpsDeCapa = (capa) => (capa === 'voz' ? MBPS_VOZ : (CAPAS_BY_ID[capa]?.mbps || 0));

module.exports = {
  detectarIp, ipsCandidatas,
  PRESUPUESTO_MBPS, CAPAS, CAPAS_BY_ID, CAPA_MAXIMA_EMISOR, CAMARA_CHICA_MBPS, MAX_CLASES,
  MOSAICO_MBPS, MOSAICO_KBPS_MAX, MOSAICO_MAX_POR_CLASE, FUENTE_MOSAICO,
  CUPO_ACTIVO, CAPACIDAD_MBPS, PARTE_VIDEO, presupuestoConfigurado, CUPO,
  TICKET_TTL_S, PALABRA_INACTIVA_MS,
  MAX_VOCES, MAX_PULSACION_MS, VOZ_MAX_BITRATE, VOZ_PTIME, VOZ_KBPS_POR_VOZ, VOZ_KBPS_TIPICO,
  MEDIA_PORT, WS_PATH, RTC_MIN_PORT, RTC_MAX_PORT,
  RTC_LISTEN_IP, RTC_ANNOUNCED_IP, MEDIA_WORKERS, CODECS,
  mbpsDeCapa, GRACIA_MS, BARRIDO_MS,
};
