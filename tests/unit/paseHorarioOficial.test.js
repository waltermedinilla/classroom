// Pasar el horario oficial a las materias (specs/libro-de-temas.spec.md, sección 7 / D6).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const O = require('../../services/secretariaHorarioOficial');
const raiz = path.join(__dirname, '..', '..');
const leer = (...p) => fs.readFileSync(path.join(raiz, ...p), 'utf8');

const GRILLA = {
  dias: [1, 2, 3, 4, 5],
  turnos: [{ id: 'manana', label: 'Mañana', desde: '07:45', hasta: '11:20', franjas: [
    { tipo: 'clase', orden: 1, label: '1ª', desde: '07:45', hasta: '08:25' },
    { tipo: 'clase', orden: 2, label: '2ª', desde: '08:25', hasta: '09:05' },
    { tipo: 'recreo', orden: null, label: 'Recreo', desde: '09:05', hasta: '09:10' },
    { tipo: 'clase', orden: 3, label: '3ª', desde: '09:10', hasta: '09:50' },
  ] }],
};
const OFICIAL = { entradas: [
  { dia: 1, desde: '07:45', hasta: '09:05', materia: 'Matemática', docente: 'GOMEZ ROSA' },
  { dia: 4, desde: '09:10', hasta: '09:50', materia: 'Matemática', docente: 'GOMEZ ROSA' },
  { dia: 2, desde: '07:45', hasta: '08:25', materia: 'Lengua', docente: 'TORRES JUAN CARLOS' },
  { dia: 3, desde: '07:45', hasta: '08:25', materia: 'Historia', docente: 'LOPEZ EVA' },
  { dia: 3, desde: '08:25', hasta: '09:05', materia: 'Geografía', docente: 'PAZ ANA' },
  { dia: 5, desde: '07:45', hasta: '08:25', materia: 'Física', docente: '' },
  { dia: 2, desde: '13:00', hasta: '14:00', materia: 'Química', docente: 'X' },
  { dia: 2, desde: '08:25', hasta: '09:05', materia: '', docente: '', nota: 'libre' },
] };
const MATERIAS = [
  { id: 'm1', name: 'Matemática', horarioClases: [], docentes: [{ id: 'u1', name: 'Gomez Rosa' }] },
  { id: 'm2', name: 'Lengua', horarioClases: [], docentes: [{ id: 'u2', name: 'TORRES JUAN' }] },
  { id: 'm3', name: 'Historia', horarioClases: [{ dia: 1, turno: 'manana', orden: 3 }], docentes: [{ id: 'u3', name: 'LOPEZ EVA' }] },
  { id: 'm5', name: 'Física', horarioClases: [], docentes: [] },
  { id: 'm6', name: 'Física', horarioClases: [], docentes: [] },
];
const plan = () => O.planDePase({ oficial: OFICIAL, grilla: GRILLA, materias: MATERIAS });
const grupo = (p, nombre) => p.grupos.find(g => g.materiaOficial === nombre);

test('PH-01 · agrupa por materia y junta todos sus módulos', () => {
  const g = grupo(plan(), 'Matemática');
  assert.strictEqual(g.estado, 'segura');
  assert.strictEqual(g.elegida, 'm1');
  assert.deepStrictEqual(g.entradas, [
    { dia: 1, turno: 'manana', orden: 1 }, { dia: 1, turno: 'manana', orden: 2 }, { dia: 4, turno: 'manana', orden: 3 }]);
  assert.strictEqual(O.textoModulos(g.entradas, GRILLA), 'Lun 1ª y 2ª · Jue 3ª');
});

test('PH-02 · docente parecido, varias materias iguales y materia inexistente son dudosas o sin materia', () => {
  const p = plan();
  assert.strictEqual(grupo(p, 'Lengua').estado, 'dudosa');
  assert.match(grupo(p, 'Lengua').motivo, /parecido/);
  assert.strictEqual(grupo(p, 'Física').estado, 'dudosa');
  assert.match(grupo(p, 'Física').motivo, /más de una/);
  assert.strictEqual(grupo(p, 'Geografía').estado, 'sinMateria');
  assert.strictEqual(p.fuera, 2, 'Química fuera de la grilla y el renglón sin materia');
});

test('PH-03 · una materia con horario NO se pisa', () => {
  const g = grupo(plan(), 'Historia');
  assert.strictEqual(g.estado, 'yaTiene');
  const r = O.aplicarPase(plan(), [{ clave: g.clave, courseId: 'm3' }]);
  assert.deepStrictEqual(r.cambios, []);
  assert.deepStrictEqual(r.rechazados, [g.clave]);
});

test('PH-04 · solo aplica candidatos del plan; ignora ids inventados y repetidos', () => {
  const p = plan();
  const mat = grupo(p, 'Matemática'), fis = grupo(p, 'Física');
  const r = O.aplicarPase(p, [
    { clave: mat.clave, courseId: 'm1' },
    { clave: mat.clave, courseId: 'm1' },
    { clave: fis.clave, courseId: 'm6' },
    { clave: fis.clave, courseId: 'otroCurso' },
    { clave: 'inventada', courseId: 'm2' },
  ]);
  assert.deepStrictEqual(r.cambios.map(c => c.id), ['m1', 'm6']);
  assert.strictEqual(r.cambios[0].horarioClases.length, 3);
  assert.strictEqual(r.rechazados.length, 3);
  assert.deepStrictEqual(O.aplicarPase(p, 'basura'), { cambios: [], rechazados: [] });
});

test('PH-05 · sin grilla no hay nada para pasar', () => {
  const p = O.planDePase({ oficial: OFICIAL, grilla: null, materias: MATERIAS });
  assert.ok(p.grupos.every(g => g.entradas.length === 0) || p.grupos.length === 0);
});

test('PH-06 · la ruta re-arma el plan en el servidor, no pisa y se puede deshacer', () => {
  const r = leer('routes', 'secretaria.js');
  assert.match(r, /router\.post\('\/oficial\/pasar\/:divisionId'/);
  assert.match(r, /O\.aplicarPase\(c\.plan/);
  assert.match(r, /horarioClases: \{ \$size: 0 \}/, 'el update exige que siga vacío');
  assert.match(r, /'\/oficial\/pasar\/:divisionId\/deshacer'/);
  assert.match(r, /puedeCargarHorario\(res\.locals\.user\)[\s\S]{0,200}inScope\(req, req\.params\.divisionId\)/);
  assert.match(r, /logAudit\(req, 'secretaria\.horario_pasar'/);
});
