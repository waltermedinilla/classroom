// Libro de temas digital (specs/libro-de-temas.spec.md).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../../services/libroTemas');
const { PRESET_4118 } = require('../../services/recursos/horario');
const raiz = path.join(__dirname, '..', '..');
const leer = (...p) => fs.readFileSync(path.join(raiz, ...p), 'utf8');

const GRILLA = PRESET_4118();
// Martes 2 módulos y jueves 1 (como Lenguajes de Programación).
const HORARIO = [{ dia: 2, turno: 'manana', orden: 1 }, { dia: 2, turno: 'manana', orden: 2 }, { dia: 4, turno: 'manana', orden: 3 }];

test('LT-01 · una fila por módulo: martes con 2 módulos = 2 filas, ordenadas', () => {
  const f = L.filasEsperadas({ horarioClases: HORARIO, grilla: GRILLA, desde: '2026-11-02', hasta: '2026-11-08' });
  assert.deepStrictEqual(f.map(x => `${x.fecha} ${x.orden} n${x.n}`), ['2026-11-03 1 n1', '2026-11-03 2 n2', '2026-11-05 3 n1']);
});

test('LT-02 · calendario: feriado = 0 filas; Zonda con virtualidad = filas Virtual; evento con nota', () => {
  const calendario = [{ fecha: '2026-11-03', tipo: 'feriado' }, { fecha: '2026-11-05', tipo: 'virtual', nombre: 'Zonda' },
    { fecha: '2026-11-12', tipo: 'evento', nombre: 'Escuela Abierta' }];
  const f = L.filasEsperadas({ horarioClases: HORARIO, grilla: GRILLA, calendario, desde: '2026-11-02', hasta: '2026-11-13' });
  assert.ok(!f.some(x => x.fecha === '2026-11-03'));
  assert.strictEqual(f.find(x => x.fecha === '2026-11-05').tipoSugerido, 'virtual');
  assert.strictEqual(f.find(x => x.fecha === '2026-11-12').especial.nombre, 'Escuela Abierta');
});

test('LT-03 · sin horario o sin grilla no se inventan filas', () => {
  assert.deepStrictEqual(L.filasEsperadas({ horarioClases: [], grilla: GRILLA, desde: '2026-11-02', hasta: '2026-11-30' }), []);
  assert.deepStrictEqual(L.filasEsperadas({ horarioClases: HORARIO, grilla: null, desde: '2026-11-02', hasta: '2026-11-30' }), []);
});

test('LT-04 · reglas: objetivo un infinitivo, límites de caracteres, tipos sin texto', () => {
  assert.strictEqual(L.avisoObjetivo('Identificar'), '');
  assert.strictEqual(L.avisoObjetivo('Conocerse'), '');
  assert.match(L.avisoObjetivo('Que aprendan'), /un solo verbo/);
  assert.match(L.avisoObjetivo('Programación'), /infinitivo/);
  assert.strictEqual(L.validarFila({ tipo: 'clase', objetivo: 'identificar', contenido: 'a', actividades: 'b' }).fila.objetivo, 'Identificar');
  assert.match(L.validarFila({ tipo: 'clase', contenido: 'x'.repeat(L.LIMITES.contenido + 1) }).error, /supera/);
  const aus = L.validarFila({ tipo: 'ausente', objetivo: 'Programar', contenido: 'Licencia' }).fila;
  assert.deepStrictEqual(aus, { tipo: 'ausente', objetivo: '', contenido: 'Licencia', actividades: '' });
  assert.strictEqual(L.validarFila({ tipo: 'inventado' }).fila.tipo, 'clase');
  assert.ok(L.completa({ tipo: 'ausente' }));
  assert.ok(!L.completa({ tipo: 'clase', objetivo: 'Programar', contenido: 'x' }));
});

test('LT-05 · armarLibro: pendientes, atraso, visado y lo guardado fuera de horario no se pierde', () => {
  const esperadas = L.filasEsperadas({ horarioClases: HORARIO, grilla: GRILLA, desde: '2026-11-02', hasta: '2026-11-12' });
  const guardadas = [
    { fecha: '2026-11-03', turno: 'manana', orden: 1, tipo: 'clase', objetivo: 'Programar', contenido: 'a', actividades: 'b' },
    { fecha: '2026-11-03', turno: 'manana', orden: 2, tipo: 'ausente' },
    { fecha: '2026-11-04', turno: 'manana', orden: 5, tipo: 'clase', objetivo: 'Leer', contenido: 'a', actividades: 'b' },
    { fecha: '2026-03-01', turno: 'manana', orden: 1, tipo: 'clase', objetivo: 'Leer', contenido: 'a', actividades: 'b' },
  ];
  const { filas, resumen } = L.armarLibro({ esperadas, guardadas, visadoHasta: '2026-11-03', hoy: '2026-11-11', desde: '2026-11-02', hasta: '2026-11-12' });
  assert.strictEqual(filas.find(f => f.fecha === '2026-11-04').fueraDeHorario, true);
  assert.ok(!filas.some(f => f.fecha === '2026-03-01'), 'fuera del ciclo no se muestra');
  assert.ok(filas.filter(f => f.fecha === '2026-11-03').every(f => f.visada && f.completa));
  assert.strictEqual(filas.find(f => f.fecha === '2026-11-12').futura, true);
  assert.strictEqual(resumen.pendientes, 3);     // jue 05 y mar 10 (2)
  assert.strictEqual(resumen.sinLlenarDesde, '2026-11-05');
  assert.strictEqual(L.anteriorDe(filas, filas.find(f => f.fecha === '2026-11-05').clave).objetivo, 'Leer');
});

test('LT-06 · claves y calendario se validan', () => {
  assert.deepStrictEqual(L.parsearClave('2026-11-03|manana|2'), { fecha: '2026-11-03', turno: 'manana', orden: 2 });
  assert.strictEqual(L.parsearClave('2026-02-30|manana|2'), null);
  assert.strictEqual(L.parsearClave('2026-11-03|$where|2'), null);
  assert.strictEqual(L.validarDiaCalendario({ desde: '2026-12-07', hasta: '2026-12-08', tipo: 'feriado' }).fechas.length, 2);
  assert.match(L.validarDiaCalendario({ desde: '2026-01-01', hasta: '2026-03-01', tipo: 'feriado' }).error, /31 días/);
  assert.match(L.validarDiaCalendario({ desde: '2026-12-07', tipo: 'otro' }).error, /Tipo/);
});

test('LT-07 · sugerencias: TP y evaluación sin duplicar el prefijo; sala en vivo', () => {
  const s = L.sugerenciasDelDia({ actividades: [{ title: 'TP Componentes AMD', type: 'tp' }, { title: 'Repaso', type: 'tarea' }], salas: [{ title: 'Bucles' }] });
  assert.strictEqual(s[0].fila.tipo, 'evaluacion');
  assert.strictEqual(s[0].fila.actividades, 'TP Componentes AMD');
  assert.strictEqual(s[1].fila.actividades, 'Actividad en la plataforma: Repaso');
  assert.strictEqual(s[2].origen, 'sala');
});

test('LT-08 · rutas: módulo libro fail-closed, permisos y visado', () => {
  const r = leer('routes', 'libro.js');
  assert.match(r, /router\.use\(requireAuth, requireModulo\('libro'\)/);
  assert.match(r, /const editar = course\.isTeacher\(user\._id\)/);
  assert.match(r, /ROLES_REABREN = \['directivo', 'admin'\]/);
  assert.match(r, /f\.visada\) return res\.status\(409\)/);
  assert.match(r, /opcionActiva\(res\.locals\.school, 'libro', 'ia'\)/);
  const s = leer('routes', 'secretaria.js');
  assert.match(s, /router\.get\('\/libro', requireModulo\('libro'\)/);
  const m = require('../../config/modulos');
  assert.ok(m.MODULOS_BY_ID.libro);
  assert.strictEqual(m.opcionActiva({ modules: { libro: { enabled: false, ia: true } } }, 'libro', 'ia'), false);
  assert.strictEqual(m.opcionActiva({ modules: { libro: { enabled: true, ia: true } } }, 'libro', 'ia'), true);
  assert.strictEqual(m.opcionActiva({ modules: { libro: { enabled: true, ia: true } } }, 'libro', 'otra'), false);
});

test('LT-09 · IA: normaliza la propuesta a las reglas del libro y no manda datos de alumnos', async () => {
  const IA = require('../../services/libroIA');
  const n = IA.normalizar({ objetivo: 'programar diccionarios', contenido: 'x'.repeat(200), actividades: 'y\n z' });
  assert.strictEqual(n.objetivo, 'Programar');
  assert.strictEqual(n.contenido.length, L.LIMITES.contenido);
  assert.strictEqual(n.actividades, 'y z');
  const p = JSON.stringify(IA.prompt({ texto: 'vimos bucles', materia: 'LP', tipo: 'clase' }));
  assert.ok(!/alumno[s]?:/i.test(p));
});
