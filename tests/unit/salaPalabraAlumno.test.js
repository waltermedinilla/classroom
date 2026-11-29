// El alumno con la palabra habla — specs/sala-palabra-alumno.spec.md.

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { ubicarPistas } = require('../../public/js/transmision-pistas');

const leer = (f) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
const M = leer('media/servidor.js');

test('PA-01 · un alumno con emitir:true no es el emisor, pero puede publicar', () => {
  assert.ok(M.includes("cx.esEmisor   = dat.emitir === true && dat.rol !== 'student';"), 'RN-1');
  assert.ok(M.includes("cx.conPalabra = dat.emitir === true && dat.rol === 'student';"));
  assert.ok(M.includes('if (!cx.esEmisor && !cx.emiteAudio && !cx.conPalabra)'));
  assert.ok(M.includes('if (cx.conPalabra && !conPalabra) cortarPalabra(cx);'), 'RN-3: renovar sin la palabra corta');
});

test('PA-02 · POST /palabra corta a los demás y les avisa', () => {
  assert.ok(M.includes("req.url === '/palabra'"));
  const i = M.indexOf('function cambioDePalabra'); const f = M.slice(i, M.indexOf('\n}\n', i));
  assert.ok(f.includes('if (uid && String(cx.ticket?.uid) === String(uid)) continue;'));
  assert.ok(M.includes("enviar(cx.ws, 'palabraQuitada', {})"));
  assert.ok(leer('public/js/transmision.js').includes("if (m.t === 'palabraQuitada') { soltarLaPalabra(); return undefined; }"));
});

test('PA-03 · las rutas avisan al proceso de video al dar, quitar, bajar la mano y silenciar', () => {
  const r = leer('routes/rooms.js');
  assert.strictEqual((r.match(/await medios\.palabra\(session\._id, null\)/g) || []).length, 3, 'quitar, bajar la mano, silenciar');
  assert.ok(r.includes('await medios.palabra(session._id, alumno._id);'), 'dar');
  assert.ok(leer('services/mediaClient.js').includes("pedir('/palabra'"));
});

test('PA-04 · el cuadro chico muestra la cámara del alumno', () => {
  const P = (f) => ({ fuente: f });
  assert.deepStrictEqual(ubicarPistas([P('pantalla'), P('camara'), P('alumno-camara')]), { grande: P('pantalla'), chica: P('alumno-camara') });
  assert.deepStrictEqual(ubicarPistas([P('camara'), P('alumno-camara')]), { grande: P('camara'), chica: P('alumno-camara') });
  assert.deepStrictEqual(ubicarPistas([P('alumno-camara')]), { grande: P('alumno-camara'), chica: null });
  // Lo de antes, igual.
  assert.deepStrictEqual(ubicarPistas([P('pantalla'), P('camara')]), { grande: P('pantalla'), chica: P('camara') });
  assert.deepStrictEqual(ubicarPistas([P('')]), { grande: P(''), chica: null });
});

test('PA-05 · la sala toma y suelta la palabra; "Con cámara" solo si corresponde', () => {
  const s = leer('views/partials/live-room.ejs');
  assert.ok(s.includes('if (mia && !T.tengoLaPalabra() && !palabraFallo)'), 'toma, sin reintentar si falló (RN-2)');
  assert.ok(s.includes('if (!mia) { palabraFallo = false; if (T.tengoLaPalabra()) T.soltarLaPalabra(); }'));
  assert.ok(s.includes('(tx.alumnosCamara && !tx.soloVoz)') && s.includes('data-camara="1"'));
  assert.ok(s.includes("{ camara: b.dataset.camara === '1' }"));
  const c = leer('public/js/transmision.js');
  assert.ok(c.includes("appData: { fuente: 'alumno-voz' }") && c.includes("appData: { fuente: 'alumno-camara' }"));
  assert.ok(c.includes('encodings: [{ maxBitrate: 150000 }]'), 'cámara del alumno liviana');
});
