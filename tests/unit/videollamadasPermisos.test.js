// Permisos de videollamadas por escuela — specs/videollamadas-permisos.spec.md.

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { alumnosEnVideollamadas } = require('../../config/modulos');
const tx = require('../../services/transmision');

const leer = (f) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
const ses = (t = {}) => ({ transmision: { activa: true, vozAbierta: true, manos: [], ...t }, mutedStudents: [] });
const alumno = (alumnos, userId = 'A1') => ({ esAlumno: true, esGestor: false, userId, alumnos });

test('VP-01 · defaults sin el campo, y lo guardado cuando está', () => {
  assert.deepStrictEqual(alumnosEnVideollamadas(null), { hablar: true, camara: true, grilla: false, bloqueados: [] });
  assert.deepStrictEqual(alumnosEnVideollamadas({ modules: { transmision: { enabled: true } } }), { hablar: true, camara: true, grilla: false, bloqueados: [] });
  const s = { modules: { transmision: { alumnos: { hablar: false, camara: false, grilla: true, bloqueados: ['B1'] } } } };
  assert.deepStrictEqual(alumnosEnVideollamadas(s), { hablar: false, camara: false, grilla: true, bloqueados: ['B1'] });
});

test('VP-02 · hablar apagado o alumno bloqueado: no levanta la mano, no habla, no emite; mirar sí', () => {
  const libre = alumnosEnVideollamadas(null);
  const sinVoz = { ...libre, hablar: false };
  const conBloq = { ...libre, bloqueados: ['A1'] };
  const s = ses({ palabra: 'A1' });
  assert.strictEqual(tx.puedeLevantarMano(s, alumno(libre)), true);
  assert.strictEqual(tx.puedeHablar(s, alumno(libre)), true);
  assert.strictEqual(tx.puedeEmitir(s, alumno(libre)), true);
  for (const p of [sinVoz, conBloq]) {
    assert.strictEqual(tx.puedeLevantarMano(s, alumno(p)), false);
    assert.strictEqual(tx.puedeHablar(s, alumno(p)), false);
    assert.strictEqual(tx.puedeEmitir(s, alumno(p)), false);
    assert.deepStrictEqual(tx.datosDelTicket(s, alumno(p)), { emitir: false, video: false });
    assert.strictEqual(tx.puedeVer(s, alumno(p)), true);
  }
  // Otro alumno no bloqueado sigue pudiendo.
  assert.strictEqual(tx.puedeLevantarMano(s, alumno(conBloq, 'A2')), true);
  // Sin ctx.alumnos (otros llamadores), lo de antes.
  assert.strictEqual(tx.puedeLevantarMano(s, { esAlumno: true, userId: 'A1' }), true);
});

test('VP-03 · cámara apagada: el ticket del alumno con la palabra no lleva video', () => {
  const s = ses({ palabra: 'A1', palabraCamara: true });
  assert.deepStrictEqual(tx.datosDelTicket(s, alumno(alumnosEnVideollamadas(null))), { emitir: true, video: true });
  assert.deepStrictEqual(tx.datosDelTicket(s, alumno({ ...alumnosEnVideollamadas(null), camara: false })), { emitir: true, video: false });
  const r = leer('routes/rooms.js');
  assert.ok(r.includes('const camara = req.body?.camara === true && permisos.camara;'));
  assert.ok(r.includes("permisos.bloqueados.includes(String(alumno._id))"));
  assert.ok(r.includes('alumnos:    alumnosEnVideollamadas(req.res.locals.school)'), 'ctxTx lleva los permisos');
});

test('VP-04 · rutas del superadmin: bloqueados validados contra la escuela y grilla en false', () => {
  const s = leer('routes/superadmin.js');
  for (const r of ["'/videollamadas/escuelas'", "'/videollamadas/escuelas/:id'", "'/videollamadas/escuelas/:id/buscar-alumnos'"]) assert.ok(s.includes('router.get(' + r), r);
  const i = s.indexOf("router.post('/videollamadas/escuelas/:id/alumnos'");
  const cuerpo = s.slice(i, s.indexOf('router.', i + 20));
  assert.ok(cuerpo.includes("school: req.params.id, role: 'student'"), 'RN-2');
  assert.ok(cuerpo.includes("'modules.transmision.alumnos.grilla': false"), 'RN-3');
  assert.ok(cuerpo.includes('invalidateSchool(req.params.id)') && cuerpo.includes('logAudit('), 'RN-5');
  const School = require('../../models/School');
  assert.ok(School.schema.path('modules.transmision.alumnos.bloqueados'));
});

test('VP-05 · la sección está en la página y guarda los docentes por la ruta de siempre', () => {
  const v = leer('views/superadmin/videollamadas.ejs');
  assert.ok(v.includes('id="vlPermisos"'));
  assert.ok(v.includes("'/superadmin/schools/' + id + '/edit', { modules: { transmision: video.valor(), hablar: voz.valor() } }"));
  assert.ok(v.includes("'/superadmin/videollamadas/escuelas/' + id + '/alumnos'"));
  assert.ok(!/innerHTML/.test(v));
});
