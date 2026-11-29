// Una persona, varios roles — specs/roles-multiples.spec.md.

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const R = require('../../services/roles');

const leer = (f) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');

test('RM-01 · con un solo rol, todo como antes (sin `roles`, o vacío)', () => {
  assert.deepStrictEqual(R.rolesDe({ role: 'teacher' }), ['teacher']);
  assert.deepStrictEqual(R.rolesDe({ role: 'teacher', roles: [] }), ['teacher']);
  assert.strictEqual(R.tieneVariosRoles({ role: 'teacher' }), false);
  assert.strictEqual(R.paraEncabezado({ role: 'student' }).varios, false);
  // El activo siempre está, aunque la lista no lo traiga.
  assert.deepStrictEqual(R.rolesDe({ role: 'directivo', roles: ['teacher'] }), ['directivo', 'teacher']);
  assert.deepStrictEqual(R.rolesDe(null), []);
});

test('RM-02 · varios roles: orden de más alcance, catálogo con color e ícono', () => {
  const u = { role: 'teacher', roles: ['teacher', 'secretaria', 'directivo'] };
  assert.deepStrictEqual(R.rolesDe(u), ['directivo', 'secretaria', 'teacher']);
  const h = R.paraEncabezado(u);
  assert.strictEqual(h.varios, true);
  assert.strictEqual(h.activo.id, 'teacher');
  assert.strictEqual(h.activo.nombre, 'Docente');
  assert.ok(h.roles.every(r => r.color && r.icono && r.nombre && r.ve));
});

test('RM-04 · validar: el alumno no se combina; superadmin no; roles inventados no', () => {
  assert.deepStrictEqual(R.validarRoles(['teacher', 'directivo']), { ok: true, roles: ['directivo', 'teacher'] });
  assert.strictEqual(R.validarRoles(['student', 'teacher']).ok, false);
  assert.strictEqual(R.validarRoles(['student']).ok, true);
  assert.strictEqual(R.validarRoles(['superadmin']).ok, false);
  assert.strictEqual(R.validarRoles(['teacher', 'hacker']).ok, false);
  assert.strictEqual(R.validarRoles([]).ok, false);
  assert.strictEqual(R.validarRoles('teacher').ok, true, 'un string suelto se acepta como lista de uno');
});

test('RM-05 · al sacar el rol activo queda en el de más alcance; con uno, `roles` vuelve a vacío', () => {
  assert.deepStrictEqual(R.cambiosAlAsignar({ role: 'directivo' }, ['secretaria', 'teacher']), { role: 'secretaria', roles: ['secretaria', 'teacher'] });
  assert.deepStrictEqual(R.cambiosAlAsignar({ role: 'teacher' }, ['directivo', 'teacher']), { role: 'teacher', roles: ['directivo', 'teacher'] });
  assert.deepStrictEqual(R.cambiosAlAsignar({ role: 'teacher' }, ['teacher']), { role: 'teacher', roles: [] });
});

test('RM-07 · ROLES_MULTIPLES=0 vuelve a lo de antes', () => {
  const antes = process.env.ROLES_MULTIPLES;
  process.env.ROLES_MULTIPLES = '0';
  try {
    assert.deepStrictEqual(R.rolesDe({ role: 'teacher', roles: ['teacher', 'directivo'] }), ['teacher']);
    assert.deepStrictEqual(R.conRol('teacher'), { role: 'teacher' });
    assert.strictEqual(R.paraEncabezado({ role: 'teacher', roles: ['teacher', 'directivo'] }).varios, false);
  } finally { if (antes === undefined) delete process.env.ROLES_MULTIPLES; else process.env.ROLES_MULTIPLES = antes; }
  assert.deepStrictEqual(R.conRol('teacher'), { $or: [{ role: 'teacher' }, { roles: 'teacher' }] });
});

test('RM-03 · el cambio de rol: solo uno propio, no suplantando, token con el rol, auditado', () => {
  const a = leer('routes/auth.js');
  const i = a.indexOf("router.post('/cambiar-rol'"); const r = a.slice(i, a.indexOf('\n});', i));
  assert.ok(r.includes("if (req.cookies.adminToken) return res.status(403)"), 'no suplantando');
  assert.ok(r.includes("if (!rolesSvc.rolesDe(yo).includes(rol) || rol === 'superadmin') return res.status(403)"), 'solo propio');
  assert.ok(r.includes('createToken(yo._id, rol)'), 'token con el rol');
  assert.ok(r.includes("logAudit(req, 'user.role_switch'"), 'auditado');
  const m = leer('middleware/auth.js');
  assert.ok(m.includes('res.locals.user.role !== decoded.rol'), 'checkUser relee si el rol del token no coincide');
});

test('RM-06 · las listas de docentes cuentan a quien está parado en otro rol', () => {
  for (const f of ['routes/admin.js', 'routes/directivo.js', 'routes/courses.js']) {
    assert.ok(leer(f).includes("conRol('teacher')"), f);
  }
  const s = leer('routes/superadmin.js');
  assert.ok((s.match(/conRol\('teacher'\)/g) || []).length >= 2);
  // Las escrituras de UN rol vacían la lista, así no quedan roles colgados.
  assert.ok(leer('routes/admin.js').includes('{ role: req.body.role, roles: [] }'));
  assert.ok(s.includes('{ role, roles: [] }'));
});

test('RM-02b · el encabezado se pinta con uno y con varios roles (y suplantando, sin menú)', () => {
  const ejs = require('ejs');
  const live = require('../../services/liveRoom');
  const file = path.join(__dirname, '../../views/partials/header.ejs');
  const pintar = (user, impersonating = null) => {
    const rolesUi = R.paraEncabezado(user);
    if (impersonating) rolesUi.varios = false;
    return ejs.render(fs.readFileSync(file, 'utf8'), {
      user: { name: 'X', email: 'x@x', ...user }, roleNames: {}, impersonating, _activeTheme: null, fmt: live.fmt,
      puede: () => true, can: () => true, unreadInboxCount: 0, school: { name: 'Escuela <b>4118</b>' }, activePage: '', rolesUi,
    }, { filename: file });
  };
  const uno = pintar({ role: 'teacher' });
  assert.ok(uno.includes('id="rolChip"') && !uno.includes('id="rolMenu"') && uno.includes('disabled'));
  assert.ok(uno.includes('class="rol-franja" style="background:#1a73e8"'));
  assert.ok(uno.includes('Escuela &lt;b&gt;4118&lt;/b&gt;'), 'el nombre de la escuela va escapado');
  const varios = pintar({ role: 'directivo', roles: ['teacher', 'directivo'] });
  assert.ok(varios.includes('id="rolMenu"') && varios.includes('data-rol="teacher"') && varios.includes('data-rol="directivo"'));
  const supl = pintar({ role: 'directivo', roles: ['teacher', 'directivo'] }, { name: 'Super' });
  assert.ok(supl.includes('id="rolChip"') && !supl.includes('id="rolMenu"'));
});
