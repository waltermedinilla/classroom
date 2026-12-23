// specs/encuesta-etapa1.spec.md — horario de cada clase, «La abrió» y plantillas por escuela.
const { test } = require('node:test');
const assert = require('node:assert');
const HM = require('../../services/horarioMateria');

const grilla = {
  dias: [1, 2, 3, 4, 5],
  turnos: [{
    id: 'm', label: 'Mañana', desde: '08:00', hasta: '12:40',
    franjas: [
      { tipo: 'clase', orden: 1, label: '1ª', desde: '08:00', hasta: '08:40' },
      { tipo: 'clase', orden: 2, label: '2ª', desde: '08:40', hasta: '09:20' },
      { tipo: 'recreo', orden: null, label: 'Recreo', desde: '09:20', hasta: '09:40' },
      { tipo: 'clase', orden: 3, label: '3ª', desde: '09:40', hasta: '10:20' },
      { tipo: 'clase', orden: 4, label: '4ª', desde: '10:20', hasta: '11:00' },
    ],
  }],
};

test('HM-01 · une módulos seguidos del mismo día; con recreo en medio quedan separados', () => {
  const t = HM.tramosDeMateria([{ dia: 1, turno: 'm', orden: 2 }, { dia: 1, turno: 'm', orden: 1 }], grilla);
  assert.deepStrictEqual(t, [{ dia: 1, desde: '08:00', hasta: '09:20' }]);
  const s = HM.tramosDeMateria([{ dia: 1, turno: 'm', orden: 2 }, { dia: 1, turno: 'm', orden: 3 }], grilla);
  assert.deepStrictEqual(s, [{ dia: 1, desde: '08:40', hasta: '09:20' }, { dia: 1, desde: '09:40', hasta: '10:20' }]);
});

test('HM-02 · el texto ordena por día y abrevia los días', () => {
  const t = HM.tramosDeMateria([{ dia: 3, turno: 'm', orden: 3 }, { dia: 3, turno: 'm', orden: 4 }, { dia: 1, turno: 'm', orden: 1 }, { dia: 1, turno: 'm', orden: 2 }], grilla);
  assert.strictEqual(HM.textoHorario(t), 'Lun 08:00–09:20 · Mié 09:40–11:00');
});

test('HM-03 · una entrada cuya franja ya no existe se ignora', () => {
  assert.deepStrictEqual(HM.tramosDeMateria([{ dia: 2, turno: 'm', orden: 9 }, { dia: 2, turno: 'x', orden: 1 }], grilla), []);
});

test('HM-04 · clases de hoy: solo el día, ordenadas, y la que está en curso dice «ahora»', () => {
  const materias = [
    { id: 'b', name: 'Matemática', division: '3° 1°', docente: 'SOSA', horarioClases: [{ dia: 2, turno: 'm', orden: 3 }] },
    { id: 'a', name: 'Programación', division: '3° 1°', docente: 'GÓMEZ', horarioClases: [{ dia: 2, turno: 'm', orden: 1 }, { dia: 2, turno: 'm', orden: 2 }, { dia: 4, turno: 'm', orden: 1 }] },
    { id: 'c', name: 'Inglés', division: '3° 1°', docente: 'BENÍTEZ', horarioClases: [{ dia: 5, turno: 'm', orden: 1 }] },
  ];
  const hoy = HM.clasesDeHoy({ materias, grilla, dia: 2, ahoraMin: 8 * 60 + 30 });
  assert.deepStrictEqual(hoy.map(c => [c.id, c.desde, c.hasta, c.ahora]), [['a', '08:00', '09:20', true], ['b', '09:40', '10:20', false]]);
  assert.strictEqual(hoy[0].name, 'Programación');
  assert.strictEqual(HM.clasesDeHoy({ materias, grilla, dia: 2, ahoraMin: 9 * 60 + 20 })[0].ahora, false, 'a las 09:20 ya terminó');
});

test('HM-05 · sin grilla o sin horario no hay nada que mostrar', () => {
  assert.deepStrictEqual(HM.tramosDeMateria([{ dia: 1, turno: 'm', orden: 1 }], null), []);
  assert.deepStrictEqual(HM.tramosDeMateria([], grilla), []);
  assert.strictEqual(HM.textoHorario([]), '');
  assert.deepStrictEqual(HM.clasesDeHoy({ materias: [{ id: 'a', horarioClases: [] }], grilla, dia: 1, ahoraMin: 0 }), []);
  assert.deepStrictEqual(HM.clasesDeHoy({ materias: [{ id: 'a', horarioClases: [{ dia: 1, turno: 'm', orden: 1 }] }], grilla: null, dia: 1, ahoraMin: 0 }), []);
});

test('AB-01 · «La abrió»: primera vez y cantidad de veces; sin registro no la abrió', () => {
  const AB = require('../../services/actividadAbierta');
  const vistas = [{ activity: 'x', firstViewedAt: new Date('2026-12-22T13:14:00Z'), viewCount: 3 }];
  const m = AB.mapaDeAperturas(vistas);
  assert.deepStrictEqual(AB.aperturaDe(m, 'x'), { abrio: true, primera: new Date('2026-12-22T13:14:00Z'), veces: 3 });
  assert.deepStrictEqual(AB.aperturaDe(m, 'y'), { abrio: false, primera: null, veces: 0 });
  const sinFecha = AB.mapaDeAperturas([{ activity: 'z', firstViewedAt: null, viewCount: 0 }]);
  assert.strictEqual(AB.aperturaDe(sinFecha, 'z').abrio, false, 'un registro sin fecha ni visitas no cuenta');
});

test('PD-01 · plantillas para docentes: módulo por escuela o variable de entorno', () => {
  const { plantillasParaDocentes } = require('../../services/actividadAbierta');
  const esc = (on) => ({ modules: { plantillas_docente: { enabled: on } } });
  assert.strictEqual(plantillasParaDocentes(esc(true), {}), true);
  assert.strictEqual(plantillasParaDocentes(esc(false), {}), false);
  assert.strictEqual(plantillasParaDocentes(null, {}), false);
  assert.strictEqual(plantillasParaDocentes(esc(false), { TASK_TEMPLATES_TEACHER_ENABLED: 'true' }), true);
});
