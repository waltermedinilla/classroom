// specs/encuesta-etapa2.spec.md — la asistencia de cada clase en vivo, para preceptoría.
const { test } = require('node:test');
const assert = require('node:assert');
const AC = require('../../services/asistenciaClases');

const T = (h, m) => new Date(Date.UTC(2026, 11, 22, h + 3, m));   // hora de Mendoza
const apertura = T(8, 0), cierre = T(9, 20);

test('AC-01 · sin presencia: «No entró»', () => {
  const e = AC.estadoEnClase({ presencia: null, apertura, cierre });
  assert.strictEqual(e.estado, 'no');
  assert.strictEqual(e.texto, 'No entró');
  assert.strictEqual(e.minutos, 0);
});

test('AC-02 · tarde si entró más de 10 minutos después de abierta la sala', () => {
  const tarde = AC.estadoEnClase({ presencia: { firstSeenAt: T(8, 25), lastPingAt: T(9, 19), msPresente: 54 * 60000 }, apertura, cierre });
  assert.strictEqual(tarde.estado, 'tarde');
  assert.strictEqual(tarde.texto, 'Entró 08:25');
  assert.strictEqual(tarde.minutos, 54);
  const ok = AC.estadoEnClase({ presencia: { firstSeenAt: T(8, 5), lastPingAt: T(9, 18), msPresente: 70 * 60000 }, apertura, cierre });
  assert.strictEqual(ok.estado, 'toda');
  assert.strictEqual(ok.texto, 'Toda la clase');
});

test('AC-03 · salió con la materia abierta: «Salió a hacer la actividad»', () => {
  const e = AC.estadoEnClase({ presencia: { firstSeenAt: T(8, 2), lastPingAt: T(8, 40), enMateriaAt: T(9, 15), msPresente: 38 * 60000 }, apertura, cierre });
  assert.strictEqual(e.estado, 'actividad');
  assert.strictEqual(e.texto, 'Salió a hacer la actividad');
});

test('AC-04 · se fue antes; en una clase abierta se mide contra ahora', () => {
  const e = AC.estadoEnClase({ presencia: { firstSeenAt: T(8, 1), lastPingAt: T(9, 0), msPresente: 59 * 60000 }, apertura, cierre });
  assert.strictEqual(e.estado, 'se_fue');
  assert.strictEqual(e.texto, 'Se fue 09:00');
  const abierta = AC.estadoEnClase({ presencia: { firstSeenAt: T(8, 1), lastPingAt: T(8, 29), msPresente: 28 * 60000 }, apertura, cierre: null, ahora: T(8, 30) });
  assert.strictEqual(abierta.estado, 'toda', 'sigue conectado en una clase en curso');
});

test('AC-05 · el resumen: solo alumnos de la materia, sin personal, por apellido', () => {
  const alumnos = [{ _id: 'b', name: 'BRAVO, Tomás' }, { _id: 'a', name: 'ACOSTA, Valentina' }, { _id: 'c', name: 'CASTRO, Julieta' }];
  const presencias = [
    { user: 'a', userRole: 'student', firstSeenAt: T(8, 1), lastPingAt: T(9, 19), msPresente: 78 * 60000 },
    { user: 'b', userRole: 'student', firstSeenAt: T(8, 30), lastPingAt: T(9, 19), msPresente: 49 * 60000 },
    { user: 'doc', userRole: 'teacher', firstSeenAt: T(8, 0), lastPingAt: T(9, 20), msPresente: 80 * 60000 },
    { user: 'otro', userRole: 'student', firstSeenAt: T(8, 0), lastPingAt: T(9, 20), msPresente: 80 * 60000 },
  ];
  const r = AC.resumenClase({ sesion: { openedAt: apertura, closedAt: cierre }, presencias, alumnos });
  assert.deepStrictEqual(r.filas.map(f => [f.nombre, f.estado]), [['ACOSTA, Valentina', 'toda'], ['BRAVO, Tomás', 'tarde'], ['CASTRO, Julieta', 'no']]);
  assert.strictEqual(r.estuvieron, 2);
  assert.strictEqual(r.total, 3);
});

test('AC-06 · «Estuvieron N de M» y su color', () => {
  assert.strictEqual(AC.colorDeAsistencia(16, 18), 'ok');
  assert.strictEqual(AC.colorDeAsistencia(12, 18), 'am');
  assert.strictEqual(AC.colorDeAsistencia(0, 0), 'gr');
});
