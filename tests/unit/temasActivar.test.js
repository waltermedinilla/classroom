// Temas: el superadmin puede activarlos sin esperar a la escuela, y configurar uno aceptado no lo «desacepta».
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const RAIZ = path.join(__dirname, '../..');

test('TA-01 · existe «Activar ya» y deja el tema aceptado (con auditoría)', () => {
  const r = fs.readFileSync(path.join(RAIZ, 'routes/superadmin.js'), 'utf8');
  const i = r.indexOf("router.post('/themes/activate'");
  assert.ok(i > 0);
  const cuerpo = r.slice(i, r.indexOf('router.post(', i + 10));
  assert.match(cuerpo, /status: 'accepted'/); assert.match(cuerpo, /t\.status = 'accepted'/); assert.match(cuerpo, /logAudit\(req, 'theme\.activate'/);
  assert.ok(require('../../config/audit-actions')['theme.activate'] || /'theme\.activate'/.test(fs.readFileSync(path.join(RAIZ, 'config/audit-actions.js'), 'utf8')));
  assert.match(fs.readFileSync(path.join(RAIZ, 'views/superadmin/themes.ejs'), 'utf8'), /activateTheme\(/);
});

test('TA-02 · «Configurar» un tema que ya está en la escuela no lo vuelve a «Ofrecido»', () => {
  const v = fs.readFileSync(path.join(RAIZ, 'views/superadmin/themes.ejs'), 'utf8');
  assert.match(v, /fetch\(_ya \? '\/superadmin\/themes\/config' : '\/superadmin\/themes\/offer'/);
  const r = fs.readFileSync(path.join(RAIZ, 'routes/superadmin.js'), 'utf8');
  const i = r.indexOf("router.post('/themes/config'");
  assert.doesNotMatch(r.slice(i, r.indexOf('router.post(', i + 10)), /\.status\s*=/);
});
