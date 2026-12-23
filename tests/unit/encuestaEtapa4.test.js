// specs/encuesta-etapa4.spec.md — Material de la materia y Cuentas sin activar.
const { test } = require('node:test');
const assert = require('node:assert');
const CU = require('../../services/cuentasSinActivar');
const MA = require('../../services/materialMateria');

const AHORA = new Date('2026-12-23T15:00:00Z');
const hace = (d) => new Date(AHORA - d * 86400000);

test('CU-01 · deshabilitada, nunca, antes de julio, hace N días, ok', () => {
  assert.strictEqual(CU.estadoCuenta({ active: false, lastSeen: hace(1) }, AHORA).estado, 'deshabilitada');
  assert.strictEqual(CU.estadoCuenta({ active: true, lastSeen: null }, AHORA).estado, 'nunca');
  assert.strictEqual(CU.estadoCuenta({ active: true, lastSeen: null, huellas: true }, AHORA).estado, 'antes');
  const h = CU.estadoCuenta({ active: true, lastSeen: hace(20) }, AHORA);
  assert.strictEqual(h.estado, 'hace');
  assert.strictEqual(h.texto, 'No entra hace 20 días');
  assert.strictEqual(CU.estadoCuenta({ active: true, lastSeen: hace(14) }, AHORA).estado, 'ok');
});

test('CU-02 · resumen: solo pendientes, ordenados, y conteo por curso', () => {
  const r = CU.resumenCuentas({ ahora: AHORA, huellas: new Set(['c']), alumnos: [
    { _id: 'a', name: 'ZAPATA, Lautaro', active: true, lastSeen: null, cursos: ['3° 1°'] },
    { _id: 'b', name: 'ACOSTA, Valentina', active: true, lastSeen: hace(2), cursos: ['3° 1°'] },
    { _id: 'c', name: 'BRAVO, Tomás', active: true, lastSeen: null, cursos: ['3° 2°'] },
    { _id: 'd', name: 'GARCÍA, Benjamín', active: true, lastSeen: null, cursos: ['3° 1°'] },
    { _id: 'e', name: 'VEGA, Catalina', active: false, lastSeen: null, cursos: ['2° 2°'] },
  ] });
  assert.deepStrictEqual(r.filas.map(f => f.nombre), ['GARCÍA, Benjamín', 'ZAPATA, Lautaro', 'VEGA, Catalina', 'BRAVO, Tomás']);
  assert.deepStrictEqual(r.porCurso.map(c => [c.curso, c.nunca, c.sinEntrar, c.total]), [['2° 2°', 1, 0, 1], ['3° 1°', 2, 0, 3], ['3° 2°', 0, 1, 1]]);
  assert.deepStrictEqual(r.totales, { alumnos: 5, nunca: 2, deshabilitadas: 1, sinEntrar: 1 });
});

test('CU-03 · el mensaje para las familias no lleva datos de alumnos', () => {
  const m = CU.mensajeFamilias({ escuela: 'Escuela San José', url: 'https://sanjose.escuela.site' });
  assert.match(m, /https:\/\/sanjose\.escuela\.site/);
  assert.match(m, /Olvidé mi contraseña/);
});

test('MA-01 · valida archivos de la carpeta de la materia y vínculos http(s)', () => {
  const ctx = { schoolId: 'e1', courseId: 'c1' };
  assert.ok(MA.validarMaterial({ type: 'file', url: '/archivos/e1/actividades/c1/x.pdf', name: 'Apunte.pdf', unidad: '  Unidad 1  ' }, ctx).ok);
  assert.strictEqual(MA.validarMaterial({ type: 'file', url: '/archivos/e1/actividades/c1/x.pdf', unidad: '  Unidad   1 ' }, ctx).item.unidad, 'Unidad 1');
  assert.strictEqual(MA.validarMaterial({ type: 'file', url: '/archivos/e1/actividades/OTRA/x.pdf' }, ctx).ok, false);
  assert.strictEqual(MA.validarMaterial({ type: 'file', url: '/archivos/e1/actividades/c1/../x' }, ctx).ok, false);
  assert.strictEqual(MA.validarMaterial({ type: 'link', url: 'javascript:alert(1)' }, ctx).ok, false);
  assert.strictEqual(MA.validarMaterial({ type: 'link', url: 'https://youtu.be/x' }, ctx).item.name, 'https://youtu.be/x');
  assert.strictEqual(MA.validarMaterial({ type: 'exe', url: 'x' }, ctx).ok, false);
});

test('MA-02 · agrupa por unidad, «Sin unidad» al final, con vistas para el docente', () => {
  const t = (d) => new Date(Date.UTC(2026, 11, d));
  const items = [
    { _id: 'm3', type: 'file', name: 'for.pdf', unidad: 'Unidad 4', createdAt: t(18) },
    { _id: 'm1', type: 'file', name: 'variables.pdf', unidad: 'Unidad 1', createdAt: t(3) },
    { _id: 'm4', type: 'link', name: 'Video', unidad: '', createdAt: t(19) },
    { _id: 'm2', type: 'file', name: 'tipos.pptx', unidad: 'Unidad 1', createdAt: t(5) },
  ];
  const g = MA.agruparPorUnidad(items, { vistas: new Map([['m1', 14]]), totalAlumnos: 18 });
  assert.deepStrictEqual(g.map(x => x.unidad), ['Unidad 1', 'Unidad 4', 'Sin unidad']);
  assert.deepStrictEqual(g[0].archivos.map(a => a.name), ['variables.pdf', 'tipos.pptx']);
  assert.strictEqual(g[0].archivos[0].vieron, 14);
  assert.strictEqual(g[0].archivos[1].vieron, 0);
  const alumno = MA.agruparPorUnidad(items);
  assert.strictEqual(alumno[0].archivos[0].vieron, undefined);
  assert.deepStrictEqual(MA.unidadesDe(items), ['Unidad 4', 'Unidad 1']);
});
