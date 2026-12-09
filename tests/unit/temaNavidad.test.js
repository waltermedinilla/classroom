// Tema Navidad: gorrito en cada perfil y guirnalda bajo el nombre (specs/navidad-gorritos-guirnalda.spec.md).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const THEMES = require('../../config/themes');
const RAIZ = path.join(__dirname, '../..');

test('NV-01 · el tema Navidad trae gorritos y guirnalda (y ya no las luces de emojis ni el nombre pintado)', () => {
  const f = THEMES.navidad.features;
  assert.ok(f.gorritos && f.guirnalda);
  assert.ok(!f.lights && !f.navColors);
  assert.ok(f.confetti, 'los copos de nieve siguen como opción');
});

test('NV-02 · el encabezado dibuja el gorrito y la guirnalda solo con el tema activo y cada opción por separado', () => {
  const h = fs.readFileSync(path.join(RAIZ, 'views/partials/header.ejs'), 'utf8');
  assert.match(h, /_slug === 'navidad' && _cfg\.gorritos\?\.enabled !== false/);
  assert.match(h, /_slug === 'navidad' && _cfg\.guirnalda\?\.enabled !== false/);
  assert.match(h, /body\.theme-active \.avatar::after/);
  assert.match(h, /pointer-events: none; z-index: 101/, 'la guirnalda no recibe clics');
  assert.match(h, /@media print \{[^}]*\.avatar::after/, 'no se imprime');
  assert.doesNotMatch(h, /🎄🎅🤶/, 'la tira de emojis vieja ya no está');
});

test('NV-03 · los dibujos existen y son livianos', () => {
  const g = fs.statSync(path.join(RAIZ, 'public/img/temas/navidad-gorro.webp'));
  const s = fs.readFileSync(path.join(RAIZ, 'public/img/temas/navidad-guirnalda.svg'), 'utf8');
  assert.ok(g.size < 20000, 'gorrito < 20 KB');
  assert.match(s, /^<svg [^>]*viewBox="0 0 400 44"/);
  assert.doesNotMatch(s, /<script|href=/i, 'SVG sin scripts ni enlaces');
});
