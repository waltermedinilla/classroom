// Las solapas del panel del superadmin no se tienen que mover al cambiar de pantalla: toda vista que
// muestra el nav de superadmin va con .main-content-ancho (mismo ancho en todas). Walter, 2026-12-05:
// «cada vez que hago click en alguna de las pestañas se rearma todo con diferentes anchos».
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('SA-01 toda pantalla con el nav de superadmin usa el mismo ancho', () => {
  const dir = path.join(__dirname, '../../views/superadmin');
  const archivos = [];
  const recorrer = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach(e => { const p = path.join(d, e.name); if (e.isDirectory()) recorrer(p); else if (p.endsWith('.ejs')) archivos.push(p); });
  recorrer(dir);
  const mal = archivos.filter(f => { const s = fs.readFileSync(f, 'utf8'); return /partials\/superadmin-nav/.test(s) && !/main-content-ancho/.test(s); });
  assert.deepStrictEqual(mal.map(f => path.relative(dir, f)), []);
});
