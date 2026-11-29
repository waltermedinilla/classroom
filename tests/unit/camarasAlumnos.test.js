// Cámaras de los alumnos, fase 1 "Solo yo las veo" — specs/camaras-alumnos.spec.md.
//
// Lo importante es la privacidad: la cámara de un alumno la ve SOLO el docente que transmite.
// Eso se prueba en tres capas: quién recibe el permiso (Express), qué se le cuenta a cada uno
// (sfu.describirProductores) y qué acepta el proceso de medios (levantándolo de verdad).

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawn } = require('node:child_process');
const jwt = require('jsonwebtoken');
const WebSocket = require('ws');
const tx = require('../../services/transmision');
const { alumnosEnVideollamadas } = require('../../config/modulos');
const { MOSAICO_MBPS, MOSAICO_KBPS_MAX, FUENTE_MOSAICO } = require('../../config/transmision');

const leer = (f) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
const ses = (t = {}) => ({ transmision: { activa: true, camaras: 'docente', camarasApagadas: [], manos: [], ...t }, mutedStudents: [] });
const alumno = (extra = {}, userId = 'A1') => ({ esAlumno: true, esGestor: false, userId, alumnos: alumnosEnVideollamadas(null), ...extra });

test('CA-01 · quién puede prender la cámara', () => {
  assert.strictEqual(tx.puedeCamaraAlumno(ses(), alumno()), true);
  assert.strictEqual(tx.puedeCamaraAlumno(ses({ camaras: 'apagadas' }), alumno()), false, 'modo apagadas');
  assert.strictEqual(tx.puedeCamaraAlumno(ses({ camaras: undefined }), alumno()), false, 'sin el campo = apagadas');
  assert.strictEqual(tx.puedeCamaraAlumno(ses({ activa: false }), alumno()), false, 'sin transmisión');
  assert.strictEqual(tx.puedeCamaraAlumno(ses({ soloVoz: true }), alumno()), false, 'Hablar (solo voz)');
  assert.strictEqual(tx.puedeCamaraAlumno(ses({ camarasApagadas: ['A1'] }), alumno()), false, 'el profe se la apagó');
  assert.strictEqual(tx.puedeCamaraAlumno(ses({ camarasApagadas: ['A1'] }), alumno({}, 'A2')), true, 'a otro no');
  assert.strictEqual(tx.puedeCamaraAlumno(ses(), alumno({ alumnos: { ...alumnosEnVideollamadas(null), camara: false } })), false, 'escuela sin cámaras');
  assert.strictEqual(tx.puedeCamaraAlumno(ses(), alumno({ alumnos: { ...alumnosEnVideollamadas(null), bloqueados: ['A1'] } })), false, 'alumno bloqueado');
  assert.strictEqual(tx.puedeCamaraAlumno(ses(), { esGestor: true, userId: 'D1' }), false, 'un docente no es alumno');
});

test('CA-02 · quién puede cambiar el modo, y lo que ve cada uno en el estado', () => {
  const doc = { esGestor: true, userId: 'D1', puedeEmitir: true };
  const s = ses({ camaras: 'apagadas' });
  assert.strictEqual(tx.puedeCambiarCamaras(s, { ...alumno() }), false);
  assert.strictEqual(tx.puedeCambiarCamaras(ses({ soloVoz: true }), doc), false);
  const e = tx.estadoParaCliente(ses({ camarasApagadas: ['A1'] }), alumno());
  assert.deepStrictEqual(Object.keys(e.camaras).sort(), ['meLaApagaron', 'modo', 'puedoCambiar', 'puedoPrender']);
  assert.strictEqual(e.camaras.modo, 'docente');
  assert.strictEqual(e.camaras.puedoPrender, false);
  assert.strictEqual(e.camaras.meLaApagaron, true);
  assert.strictEqual(tx.estadoParaCliente(ses(), alumno()).camaras.puedoPrender, true);
  // Al abrir una transmisión nueva, todo arranca apagado.
  const svc = leer('services/transmision.js');
  assert.match(svc, /'transmision\.camaras':\s+'apagadas'/, 'abrir resetea el modo');
  assert.match(svc, /'transmision\.camarasApagadas':\s+\[\]/, 'abrir resetea la lista');
});

test('CA-03 · el ticket lleva `camara` solo con el permiso, y las rutas del docente', () => {
  const r = leer('routes/rooms.js');
  assert.ok(r.includes('...(tx.puedeCamaraAlumno(session, ctx) ? { camara: true } : {})'), 'ticket');
  for (const ruta of ["'/:id/sala/transmision/camaras'", "'/:id/sala/transmision/camaras/apagar/:uid'"]) {
    const i = r.indexOf('router.post(' + ruta);
    assert.ok(i > 0, ruta);
    const cuerpo = r.slice(i, r.indexOf('router.', i + 20));
    assert.ok(cuerpo.includes('tx.puedeCambiarCamaras(session'), ruta + ' exige poder cambiar');
    assert.ok(cuerpo.includes('logAudit('), ruta + ' auditada');
    assert.ok(cuerpo.includes('medios.camaras('), ruta + ' avisa al proceso de medios');
  }
  const audit = leer('config/audit-actions.js');
  assert.ok(audit.includes("'tx.camaras'") && audit.includes("'tx.camara_apagada'"));
});

test('CA-04 · el cupo cuenta las cámaras de los alumnos', () => {
  const { costoDeClase } = require('../../media/cupo');
  const base = costoDeClase({ id: 'x', espectadores: 10 }, '360p');
  const con = costoDeClase({ id: 'x', espectadores: 10, mosaicos: 12 }, '360p');
  assert.ok(Math.abs(con - base - 12 * MOSAICO_MBPS) < 1e-9);
  assert.ok(MOSAICO_KBPS_MAX <= 120, 'cada cámara chica no pasa ~110 kbps');
});

test('CA-05 · a los alumnos no se les cuenta que existen las cámaras de sus compañeros', () => {
  const sfu = require('../../media/sfu');
  const prod = (id, kind, fuente, extra = {}) => [id, { id, kind, closed: false, appData: { fuente, ...extra } }];
  const sala = { productores: new Map([
    prod('p1', 'audio', 'micro'), prod('p2', 'video', 'camara'),
    prod('m1', 'video', FUENTE_MOSAICO, { uid: 'A1', nom: 'GOMEZ, Ana' }),
    prod('m2', 'video', FUENTE_MOSAICO, { uid: 'A2', nom: 'PEREZ, Juan' }),
  ]) };
  const paraAlumno = sfu.describirProductores(sala);
  assert.deepStrictEqual(paraAlumno.map(p => p.id), ['p1', 'p2']);
  const paraDocente = sfu.describirProductores(sala, { paraEmisor: true });
  assert.deepStrictEqual(paraDocente.map(p => p.id), ['p1', 'p2', 'm1', 'm2']);
  assert.strictEqual(paraDocente[2].nom, 'GOMEZ, Ana');
  assert.strictEqual(sfu.mosaicosEn(sala), 2);
});

test('CA-06 · consumir una cámara de alumno: solo el emisor (código)', () => {
  const s = leer('media/servidor.js');
  assert.ok(s.includes('prod.appData?.fuente === FUENTE_MOSAICO && cx.sala.emisor !== ws'), 'consumir rechaza a quien no es el emisor');
  assert.ok(s.includes("if (cx.sala.emisor) enviar(cx.sala.emisor, 'productorNuevo', { id: p.id, kind: 'video', fuente: FUENTE_MOSAICO"), 'el aviso va solo al emisor');
  assert.ok(s.includes('describirProductores(cx.sala, { paraEmisor: cx.esEmisor })'), 'la bienvenida filtra');
});

test('CA-08 · el botón "Ver a mis alumnos" va adentro del cuadro, solo para el docente', () => {
  const ejs = require('ejs');
  const parcial = path.join(__dirname, '../..', 'views', 'partials', 'transmision.ejs');
  const render = (esGestor) => ejs.render(fs.readFileSync(parcial, 'utf8'),
    { course: { _id: 'abc' }, sala: null, esGestor, esAlumno: !esGestor }, { filename: parcial });
  const html = render(true);
  const desde = html.indexOf('id="txCuadro"'), hasta = html.indexOf('id="txSinVideo"');
  for (const id of ['txVerAlumnos', 'txMosaicoCuadro', 'txPantallaChico']) {
    const i = html.indexOf('id="' + id + '"');
    assert.ok(i > desde && i < hasta, id + ' adentro del cuadro');
  }
  const alumnoHtml = render(false);
  assert.ok(!alumnoHtml.includes('id="txVerAlumnos"') && !alumnoHtml.includes('id="txMosaicoCuadro"'), 'el alumno no lo tiene');
});

// ── CA-07: el proceso de medios de verdad ────────────────────────────────────────────────
const PUERTO = 4189;
const SECRETO = 'secreto-de-prueba-camaras';
const SESSION = '507f1f77bcf86cd799439088';
let proc;
const ticket = (extra = {}) => jwt.sign({ sid: SESSION, cid: 'c1', uid: 'A1', nom: 'GOMEZ, Ana', rol: 'student', emitir: false, video: false, ...extra }, SECRETO, { expiresIn: 60 });
function hablar(mensajes, hasta) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PUERTO}/rtc`);
    const rs = [];
    const reloj = setTimeout(() => { ws.close(); reject(new Error('timeout; llegaron ' + rs.map(r => r.t).join(','))); }, 6000);
    ws.on('open', () => mensajes.forEach(m => ws.send(JSON.stringify(m))));
    ws.on('message', (d) => { const m = JSON.parse(d); rs.push(m); if (hasta.includes(m.t)) { clearTimeout(reloj); ws.close(); resolve(rs); } });
    ws.on('error', (e) => { clearTimeout(reloj); reject(e); });
  });
}
before(async () => {
  proc = spawn(process.execPath, [path.join(__dirname, '..', '..', 'media', 'servidor.js')], {
    env: { ...process.env, JWT_SECRET: SECRETO, MEDIA_PORT: String(PUERTO), MEDIA_WORKERS: '1', RTC_MIN_PORT: '41150', RTC_MAX_PORT: '41199' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`http://127.0.0.1:${PUERTO}/health`)).ok) return; } catch (e) { /* levantando */ }
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error('el proceso de medios no levantó');
});
after(() => { if (proc) proc.kill(); });

test('CA-07 · ⭐ el proceso de medios: sin `camara` en el ticket no hay cámara de alumno', async () => {
  const pedir = (extra, kind = 'video') => hablar([
    { t: 'hola', ticket: ticket(extra) },
    { t: 'producir', fuente: FUENTE_MOSAICO, kind, transportId: 'x', rtpParameters: {} },
  ], ['error']);
  // Sin el permiso: rechazado, diga lo que diga el navegador.
  let e = (await pedir({})).find(r => r.t === 'error');
  assert.match(e.error, /no activó las cámaras/);
  // Un docente tampoco usa esta puerta (rol no alumno).
  e = (await pedir({ rol: 'teacher', camara: true })).find(r => r.t === 'error');
  assert.match(e.error, /no activó las cámaras/);
  // Con el permiso, el audio no: solo la cámara.
  e = (await pedir({ camara: true }, 'audio')).find(r => r.t === 'error');
  assert.match(e.error, /solo la cámara/);
  // Con el permiso y video, pasa los controles (falla recién en el transporte inexistente).
  e = (await pedir({ camara: true })).find(r => r.t === 'error');
  assert.match(e.error, /transporte desconocido/);
  // El permiso del alumno nunca le da `producir` común.
  e = (await hablar([{ t: 'hola', ticket: ticket({ camara: true }) }, { t: 'producir', kind: 'video', transportId: 'x', rtpParameters: {} }], ['error'])).find(r => r.t === 'error');
  assert.match(e.error, /no tenés permiso/);
});
