// Tema activo por fecha y gorrito en el logo del ingreso (specs/navidad-gorritos-guirnalda.spec.md).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const T = require('../../services/temaActivo');

test('TM-01 · período que cruza el año y fecha de Mendoza', () => {
  assert.ok(T.enRango('12-18', '01-06', '12-31')); assert.ok(T.enRango('12-18', '01-06', '01-02'));
  assert.ok(!T.enRango('12-18', '01-06', '12-09')); assert.ok(T.enRango('06-18', '06-20', '06-20'));
  assert.ok(!T.enRango('', '01-06', '01-01'));
  assert.strictEqual(T.mmddHoy(new Date('2026-12-10T01:30:00Z')), '12-09', 'a las 22:30 de Mendoza sigue siendo el 9');
});

test('TM-02 · solo un tema aceptado y en fecha', () => {
  const s = { themes: [{ slug: 'navidad', status: 'offered', startDate: '12-01', endDate: '01-06' }, { slug: 'halloween', status: 'accepted', startDate: '10-24', endDate: '10-31' }] };
  assert.strictEqual(T.activo(s, new Date('2026-12-09T15:00:00Z')), null);
  s.themes[0].status = 'accepted';
  assert.strictEqual(T.activo(s, new Date('2026-12-09T15:00:00Z')).slug, 'navidad');
});

test('TM-03 · el logo del ingreso lleva el gorrito solo con el tema activo', () => {
  const v = fs.readFileSync(path.join(__dirname, '../../views/login.ejs'), 'utf8');
  assert.match(v, /<% if \(typeof gorrito !== 'undefined' && gorrito\) \{ %>[\s\S]*navidad-gorro\.webp/);
  assert.match(fs.readFileSync(path.join(__dirname, '../../routes/auth.js'), 'utf8'), /navidadEnLogin\(\)/);
});
