// Que ningún archivo del servidor tenga un error de sintaxis. Un solo archivo roto alcanza para que la
// plataforma no arranque (pasó el 2026-12-05 con routes/superadminArmador.js: 502 hasta el arreglo),
// y las demás pruebas no lo ven si no cargan ese archivo.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const RAIZ = path.join(__dirname, '..', '..');
function js(dir, out = []) {
  for (const n of fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true })) {
    const r = path.join(dir, n.name);
    if (n.isDirectory()) js(r, out); else if (n.name.endsWith('.js')) out.push(r);
  }
  return out;
}

test('SX-01 todos los .js del servidor y del navegador compilan', () => {
  const archivos = ['server.js', ...['routes', 'services', 'models', 'middleware', 'config', 'public/js'].filter(d => fs.existsSync(path.join(RAIZ, d))).flatMap(d => js(d))];
  const rotos = [];
  for (const a of archivos) {
    try { execFileSync(process.execPath, ['--check', path.join(RAIZ, a)], { stdio: 'pipe' }); }
    catch (e) { rotos.push(a + ': ' + String(e.stderr).split('\n').find(l => /Error/.test(l))); }
  }
  assert.deepStrictEqual(rotos, [], 'archivos con error de sintaxis');
  assert.ok(archivos.length > 100);
});
