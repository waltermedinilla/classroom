// Presentismo del personal (specs/presentismo.spec.md).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const P = require('../../services/presentismo');
const permisos = require('../../services/cursoPermisos');
const { PRESET_4118 } = require('../../services/recursos/horario');
const raiz = path.join(__dirname, '..', '..');
const leer = (...p) => fs.readFileSync(path.join(raiz, ...p), 'utf8');
const GRILLA = PRESET_4118();
const HOR = { inicio: '08:00', fin: '12:40' };

test('PR-01 · horario del día: materias o horario laboral (que pisa)', () => {
  const materias = [{ horarioClases: [{ dia: 2, turno: 'manana', orden: 1 }, { dia: 2, turno: 'manana', orden: 3 }] }];
  assert.deepStrictEqual(P.horarioDelDia({ fecha: '2026-11-03', grilla: GRILLA, materias }), { inicio: '08:00', fin: '10:10' });
  assert.strictEqual(P.horarioDelDia({ fecha: '2026-11-04', grilla: GRILLA, materias }), null);
  const hl = { dias: [{ dia: 3, entrada: '07:00', salida: '13:00' }] };
  assert.deepStrictEqual(P.horarioDelDia({ fecha: '2026-11-04', grilla: GRILLA, materias, horarioLaboral: hl }), { inicio: '07:00', fin: '13:00' });
  assert.strictEqual(P.horarioDelDia({ fecha: '2026-11-03', grilla: GRILLA, materias, horarioLaboral: hl }), null);
});

test('PR-02 · un día común, la plataforma desde casa NO es presente virtual; un día virtual, sí', () => {
  const ingreso = { primeraVez: new Date('2026-11-03T11:05:00Z'), ultimaVez: new Date('2026-11-03T15:00:00Z') };
  assert.strictEqual(P.estadoDelDia({ fecha: '2026-11-03', hoy: '2026-11-05', horario: HOR, ingreso }).estado, 'sinRegistro');
  const v = P.estadoDelDia({ fecha: '2026-11-03', hoy: '2026-11-05', horario: HOR, ingreso, diaVirtual: true });
  assert.strictEqual(v.estado, 'virtual');
  assert.strictEqual(v.entrada, '08:05');
});

test('PR-03 · tolerancia 10 min: 08:11 tarde 11; 08:09 a horario; sin marca nunca "ausente"', () => {
  const t = P.estadoDelDia({ fecha: '2026-11-03', hoy: '2026-11-03', ahoraHHMM: '09:00', horario: HOR, marca: { entrada: '08:11' } });
  assert.strictEqual(t.estado, 'establecimiento'); assert.strictEqual(t.tardeMin, 11);
  assert.strictEqual(P.estadoDelDia({ fecha: '2026-11-03', hoy: '2026-11-03', horario: HOR, marca: { entrada: '08:09' } }).tardeMin, 0);
  assert.strictEqual(P.estadoDelDia({ fecha: '2026-11-03', hoy: '2026-11-03', ahoraHHMM: '09:00', horario: HOR }).estado, 'sinRegistro');
  assert.strictEqual(P.estadoDelDia({ fecha: '2026-11-03', hoy: '2026-11-03', ahoraHHMM: '07:30', horario: HOR }).estado, 'todavia');
  assert.strictEqual(P.estadoDelDia({ fecha: '2026-11-03', hoy: '2026-11-04', horario: HOR, marca: { ausente: true } }).estado, 'ausente');
});

test('PR-04 · licencia gana; feriado o sin horario: no le corresponde', () => {
  const lic = P.licenciaDelDia([{ desde: '2026-11-02', hasta: '2026-11-06', tipo: 'enfermedad' }], '2026-11-03');
  assert.strictEqual(P.estadoDelDia({ fecha: '2026-11-03', hoy: '2026-11-04', horario: HOR, licencia: lic, marca: { entrada: '08:00' } }).estado, 'licencia');
  assert.strictEqual(P.licenciaDelDia([{ desde: '2026-11-02', hasta: '2026-11-06', anulada: true }], '2026-11-03'), null);
  assert.strictEqual(P.estadoDelDia({ fecha: '2026-11-03', hoy: '2026-11-04', horario: HOR, sinClases: true }).estado, 'noCorresponde');
  assert.strictEqual(P.estadoDelDia({ fecha: '2026-11-03', hoy: '2026-11-04', horario: null }).estado, 'noCorresponde');
});

test('PR-05 · validaciones: licencia (D3), horario laboral, suplencia', () => {
  assert.ok(P.validarLicencia({ desde: '2026-11-02', tipo: 'articulo', nota: 'art 40' }).ok);
  assert.match(P.validarLicencia({ desde: '2026-11-02', tipo: 'vacaciones' }).error, /tipo/);
  assert.match(P.validarLicencia({ desde: '2026-11-05', hasta: '2026-11-02', tipo: 'otra' }).error, /anterior/);
  assert.deepStrictEqual(P.validarHorarioLaboral([{ dia: 1, entrada: '07:00', salida: '13:00' }, { dia: 2, entrada: '', salida: '' }]).dias, [{ dia: 1, entrada: '07:00', salida: '13:00' }]);
  assert.match(P.validarHorarioLaboral([{ dia: 1, entrada: '13:00', salida: '07:00' }]).error, /después/);
  const s = P.validarSuplencia({}, { desde: '2026-11-02', hasta: '2026-11-06' });
  assert.deepStrictEqual([s.desde, s.hasta], ['2026-11-02', '2026-11-06']);
  assert.ok(P.suplenciaActiva({ desde: '2026-11-02', hasta: '2026-11-06' }, '2026-11-06'));
  assert.ok(!P.suplenciaActiva({ desde: '2026-11-02', hasta: '2026-11-06' }, '2026-11-07'));
  assert.ok(!P.suplenciaActiva({ desde: '2026-11-02', hasta: '2026-11-06', terminadaEl: new Date() }, '2026-11-03'));
});

test('PR-06 · el suplente gestiona SOLO las materias de su suplencia vigente', () => {
  const curso = { _id: 'c1', owner: 'titular', coTeachers: [], school: 's1' };
  assert.ok(permisos.puedeGestionar(curso, { _id: 'sup', role: 'teacher', school: 's1', _suplencia: ['c1'] }));
  assert.ok(!permisos.puedeGestionar(curso, { _id: 'sup', role: 'teacher', school: 's1', _suplencia: ['c2'] }));
  assert.ok(!permisos.puedeGestionar(curso, { _id: 'sup', role: 'teacher', school: 's1' }));
});

test('PR-07 · rutas y servidor: módulo fail-closed, celador encerrado, D1 y virtual', () => {
  const r = leer('routes', 'presentismo.js');
  assert.match(r, /mio\.use\(requireAuth, requireModulo\('presentismo'\)\)/);
  assert.match(r, /panel\.use\(requireAuth, requireSecretaria, requireModulo\('presentismo'\)/);
  assert.match(r, /ROLES_MARCAN = \['secretaria', 'directivo', 'admin'\]/);
  assert.match(r, /ROLES_VIRTUAL = \['directivo', 'admin'\]/);
  assert.match(r, /materias = pedidas\.filter\(id => delTitular\.includes\(id\)\)/, 'solo materias del titular');
  const s = leer('server.js');
  assert.match(s, /user\.role === 'celador' && !CELADOR_PERMITIDO\.test\(req\.path\)/);
  assert.match(s, /'celador'\) return res\.redirect\('\/presentismo'\)/);
  assert.ok(require('../../models/User').getRoles().includes('celador'));
  const csv = P.csvDelMes('PEREZ, Ana', [{ fecha: '2026-11-03', horario: HOR, entrada: '08:00', estado: 'establecimiento' }]);
  assert.match(csv, /"PEREZ, Ana";"2026-11-03";"08:00-12:40";"08:00"/);
  assert.ok(!/horas/i.test(csv), 'sin horas trabajadas (D4)');
});
