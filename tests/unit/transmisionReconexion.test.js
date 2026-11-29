// Transmisión fantasma: 2 minutos para reconectarse — specs/transmision-reconexion.spec.md.

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { decidir } = require('../../services/transmisionFantasma');
const tx = require('../../services/transmision');
const { GRACIA_MS } = require('../../config/transmision');

const leer = (f) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
const AHORA = new Date('2026-11-30T14:00:00Z');
const antes = (ms) => new Date(AHORA.getTime() - ms);
const ses = (t) => ({ _id: 'S1', transmision: { activa: true, iniciadaAt: antes(60 * 60 * 1000), ...t } });
const video = (salas, extra = {}) => ({ arriba: true, salas, arrancoAt: antes(24 * 60 * 60 * 1000).getTime(), ...extra });

test('RC-01 · decidir: marcar, desmarcar, esperar y cerrar', () => {
  assert.strictEqual(GRACIA_MS, 2 * 60 * 1000);
  assert.deepStrictEqual(decidir(ses({}), video({}), AHORA), { accion: 'marcar' });
  assert.deepStrictEqual(decidir(ses({}), video({ S1: { emisor: false, espectadores: 12 } }), AHORA), { accion: 'marcar' });
  assert.deepStrictEqual(decidir(ses({}), video({ S1: { emisor: true } }), AHORA), { accion: 'nada' });
  assert.deepStrictEqual(decidir(ses({ sinEmisorDesde: antes(30000) }), video({ S1: { emisor: true } }), AHORA), { accion: 'desmarcar' });
  assert.deepStrictEqual(decidir(ses({ sinEmisorDesde: antes(60000) }), video({}), AHORA), { accion: 'nada' });
  assert.deepStrictEqual(decidir(ses({ sinEmisorDesde: antes(GRACIA_MS) }), video({}), AHORA), { accion: 'cerrar', cerradaPor: 'desconexion' });
  assert.deepStrictEqual(decidir({ _id: 'S1', transmision: { activa: false } }, video({}), AHORA), { accion: 'nada' });
});

test('RC-02 · RN-5: si el proceso de video no contesta, no se toca nada', () => {
  assert.deepStrictEqual(decidir(ses({ sinEmisorDesde: antes(10 * 60 * 1000) }), null, AHORA), { accion: 'nada' });
  assert.deepStrictEqual(decidir(ses({}), { arriba: false, salas: {} }, AHORA), { accion: 'nada' });
});

test('RC-03 · caida si se reinició el proceso de video después de empezar; si no, desconexion', () => {
  const s = ses({ sinEmisorDesde: antes(3 * 60 * 1000) });
  assert.strictEqual(decidir(s, video({}, { arrancoAt: antes(5 * 60 * 1000).getTime() }), AHORA).cerradaPor, 'caida');
  assert.strictEqual(decidir(s, video({}), AHORA).cerradaPor, 'desconexion');
  assert.strictEqual(tx.comoTermino({ cerradaPor: 'desconexion' }), 'se cortó: el docente perdió la conexión');
});

test('RC-04 · el cierre es condicional, usa tx.cerrar, avisa en el chat; la transmisión guarda dueño', () => {
  const f = leer('services/transmisionFantasma.js');
  assert.ok(f.includes("'transmision.sinEmisorDesde': s.transmision.sinEmisorDesde"), 'cierre condicional (RN-4)');
  assert.ok(f.includes('tx.cerrar(sigue, { cerradaPor: d.cerradaPor'));
  assert.ok(f.includes('el docente perdió la conexión'));
  const Transmision = require('../../models/Transmision');
  assert.ok(Transmision.schema.path('cerradaPor').enumValues.includes('desconexion'));
  const RoomSession = require('../../models/RoomSession');
  assert.ok(RoomSession.schema.path('transmision.sinEmisorDesde'));
  assert.ok(RoomSession.schema.path('transmision.docente'));
  const t = leer('services/transmision.js');
  assert.ok(t.includes("'transmision.docente':      docente._id"));
  assert.ok(/'transmision.activa':        false,\s*'transmision.sinEmisorDesde': null/.test(t), 'cerrar limpia la marca');
  assert.ok(leer('server.js').includes("require('./services/transmisionFantasma')"), 'el barrido arranca');
});

test('RC-05 · proceso de video: la caída del emisor guarda el lugar; /cerrar lo libera', () => {
  const m = leer('media/servidor.js');
  assert.ok(m.includes("enGracia.set(cx.sala.id"), 'gracia al caerse');
  assert.ok(m.includes("enviar(e, 'emisorPausa'"), 'avisa a los alumnos');
  assert.ok(m.includes("enviar(e, 'emisorVolvio'"), 'avisa cuando vuelve');
  assert.ok(/function liberarCupo\(sessionId\) \{\s*admitidas.delete\(sessionId\);\s*enGracia.delete\(sessionId\);/.test(m));
  assert.ok(m.includes('reconectando: true'), 'cuenta para el cupo');
  assert.ok(m.includes('enGracia.has(sessionId)) return { entra: true'), 'no se le vuelve a decidir el cupo');
  assert.ok(m.includes('arrancoAt, enGracia: gracia'), '/estado informa arranque y gracia');
});

test('RC-06 · /retomar: solo el dueño, solo si sigue activa', () => {
  const r = leer('routes/rooms.js');
  const i = r.indexOf("router.post('/:id/sala/transmision/retomar'");
  assert.ok(i > 0);
  const cuerpo = r.slice(i, r.indexOf('router.post', i + 10));
  assert.ok(cuerpo.includes('status(409)'));
  assert.ok(cuerpo.includes('status(403)'));
  assert.ok(cuerpo.includes('String(t.docente) !== String(req.userId)'));
  assert.ok(!cuerpo.includes('pedirLugar'), 'no pide cupo (RN-3)');
  const e = tx.estadoParaCliente({ transmision: { activa: true, docente: 'U1' } }, { userId: 'U1' });
  assert.strictEqual(e.esMia, true);
  assert.strictEqual(tx.estadoParaCliente({ transmision: { activa: true, docente: 'U1' } }, { userId: 'U2' }).esMia, false);
});

test('RC-07 · el navegador del docente insiste hasta completar la gracia', () => {
  const c = leer('public/js/transmision.js');
  assert.ok(c.includes('ahora - S.perdidaAt >= S.graciaMs'));
  assert.ok(c.includes('Se cortó tu conexión. Reconectando…'));
  assert.ok(leer('views/partials/live-room.ejs').includes("post(BASE + '/transmision/retomar')"));
});

test('RC-08 · "Terminar" avisa antes de cortar: no hay gracia (RN-1)', () => {
  const c = leer('public/js/transmision.js');
  assert.ok(c.includes("S.ws.send(JSON.stringify({ t: 'chau' }))"));
  const m = leer('media/servidor.js');
  assert.ok(m.includes("if (m.t === 'chau') { cx.seFue = true;"));
  assert.ok(m.includes('if (cx.sala.emisor === ws && cx.seFue) cx.sala.emisor = null;'));
});
