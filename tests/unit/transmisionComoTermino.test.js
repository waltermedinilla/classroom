// Cómo terminó cada transmisión — specs/transmision-como-termino.spec.md.

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const tx = require('../../services/transmision');
const { resumenComoTermino, filaDeTransmision } = require('../../services/transmisionResumen');
const Transmision = require('../../models/Transmision');

const leer = (f) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
const hace = (seg) => new Date(Date.now() - seg * 1000);

test('CT-01 · el modelo acepta "error", con el tipo de falla y el equipo', () => {
  assert.ok(Transmision.schema.path('cerradaPor').enumValues.includes('error'));
  assert.ok(Transmision.schema.path('error.nombre'));
  assert.ok(Transmision.schema.path('equipo.tipo'));
  assert.ok(Transmision.schema.path('equipo.navegador'));
});

test('CT-02 · motivoDeCierre: una falla al arrancar queda como "error" con su tipo', () => {
  const r = tx.motivoDeCierre({ motivo: 'error', error: { nombre: 'NotAllowedError', mensaje: 'Permission denied' } }, { iniciadaAt: hace(5) });
  assert.deepStrictEqual(r, { cerradaPor: 'error', error: { nombre: 'NotAllowedError', mensaje: 'Permission denied' } });
  assert.deepStrictEqual(tx.motivoDeCierre({}, { iniciadaAt: hace(5) }), { cerradaPor: 'docente' });
  assert.deepStrictEqual(tx.motivoDeCierre(undefined, { iniciadaAt: hace(5) }), { cerradaPor: 'docente' });
});

test('CT-03 · RN-1: pasados 2 minutos, "error" no se cree: queda como cerrada por el docente', () => {
  assert.deepStrictEqual(tx.motivoDeCierre({ motivo: 'error', error: { nombre: 'NotAllowedError' } }, { iniciadaAt: hace(150) }), { cerradaPor: 'docente' });
  assert.deepStrictEqual(tx.motivoDeCierre({ motivo: 'error' }, { iniciadaAt: null }), { cerradaPor: 'docente' });
});

test('CT-04 · RN-2: nombres fuera de la lista quedan "otro" y el mensaje se recorta a 200', () => {
  const r = tx.motivoDeCierre({ motivo: 'error', error: { nombre: '<script>', mensaje: 'x'.repeat(500) } }, { iniciadaAt: hace(5) });
  assert.strictEqual(r.error.nombre, 'otro');
  assert.strictEqual(r.error.mensaje.length, 200);
});

test('CT-05 · equipoDe distingue celular/computadora y el navegador', () => {
  const android = 'Mozilla/5.0 (Linux; Android 13; SM-A135M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';
  const samsung = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0 Mobile Safari/537.36';
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
  const edge = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36 Edg/120.0';
  const chrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
  const firefox = 'Mozilla/5.0 (Windows NT 10.0; rv:121.0) Gecko/20100101 Firefox/121.0';
  assert.deepStrictEqual(tx.equipoDe(android), { tipo: 'celular', navegador: 'Chrome' });
  assert.deepStrictEqual(tx.equipoDe(samsung), { tipo: 'celular', navegador: 'Samsung' });
  assert.deepStrictEqual(tx.equipoDe(iphone), { tipo: 'celular', navegador: 'Safari' });
  assert.deepStrictEqual(tx.equipoDe(edge), { tipo: 'computadora', navegador: 'Edge' });
  assert.deepStrictEqual(tx.equipoDe(chrome), { tipo: 'computadora', navegador: 'Chrome' });
  assert.deepStrictEqual(tx.equipoDe(firefox), { tipo: 'computadora', navegador: 'Firefox' });
  assert.deepStrictEqual(tx.equipoDe(''), { tipo: 'computadora', navegador: 'otro' });
});

test('CT-06 · resumen de 7 días: cuenta cortas, motivos, fallas y equipo; las viejas sin equipo aparte', () => {
  const t0 = new Date('2026-11-27T14:00:00Z');
  const mas = (s) => new Date(t0.getTime() + s * 1000);
  const lista = [
    { iniciadaAt: t0, terminadaAt: mas(8), cerradaPor: 'error', error: { nombre: 'NotAllowedError' }, equipo: { tipo: 'celular', navegador: 'Chrome' } },
    { iniciadaAt: t0, terminadaAt: mas(12), cerradaPor: 'docente', equipo: { tipo: 'celular', navegador: 'Chrome' } },
    { iniciadaAt: t0, terminadaAt: mas(2400), cerradaPor: 'cierre-sala', equipo: { tipo: 'computadora', navegador: 'Edge' } },
    { iniciadaAt: t0, terminadaAt: mas(600), cerradaPor: 'docente' },
    { iniciadaAt: t0, terminadaAt: null, cerradaPor: '' },
  ];
  const r = resumenComoTermino(lista);
  assert.strictEqual(r.total, 5);
  assert.strictEqual(r.enCurso, 1);
  assert.strictEqual(r.cortas, 2);
  assert.strictEqual(r.porMotivo.error, 1);
  assert.strictEqual(r.porMotivo.docente, 2);
  assert.strictEqual(r.porMotivo['cierre-sala'], 1);
  assert.deepStrictEqual(r.errores, { NotAllowedError: 1 });
  assert.deepStrictEqual(r.porEquipo.celular, { total: 2, cortas: 2, error: 1 });
  assert.strictEqual(r.porEquipo[''].total, 1);
  const f = filaDeTransmision({ ...lista[0], docenteNombre: 'PÉREZ, Ana', course: { name: 'Física', division: { name: '3° A' } } });
  assert.strictEqual(f.materia, 'Física · 3° A');
  assert.strictEqual(f.falla, true);
  assert.match(f.como, /permiso/);
  assert.strictEqual(f.equipo, 'celular (Chrome)');
});

test('CT-07 · la sala avisa la falla al servidor y las rutas la guardan', () => {
  const sala = leer('views/partials/live-room.ejs');
  assert.ok(sala.includes("motivo: 'error'"), 'el navegador manda motivo error');
  assert.ok(/catch \(e\) \{\s*await fallaAlArrancar\(e, \{ voz: true \}\)/.test(sala), 'Hablar usa el mensaje claro');
  assert.ok(/catch \(e\) \{\s*await fallaAlArrancar\(e\);/.test(sala), 'Transmitir usa el mensaje claro');
  const rooms = leer('routes/rooms.js');
  assert.ok(rooms.includes('tx.motivoDeCierre(req.body'), '/cerrar decide el motivo con la regla');
  assert.ok(rooms.includes("tx.equipoDe(req.get('user-agent'))"), '/abrir guarda el equipo');
  assert.ok(leer('routes/superadmin.js').includes("'/monitor/transmisiones/semana'"));
  assert.ok(leer('public/js/transmision.js').includes("e.name !== 'OverconstrainedError'"), 'reintento con la cámara');
  assert.strictEqual(tx.comoTermino({ cerradaPor: 'caida' }), 'se cortó: se reinició el servidor de video');
});
