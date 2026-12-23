// specs/encuesta-etapa3.spec.md — editar y duplicar actividades, preguntas del docente.
const { test } = require('node:test');
const assert = require('node:assert');
const ED = require('../../services/edicionActividad');
const PR = require('../../services/preguntasDocente');

const S = 'esc1', C = 'cur1';
const actuales = [
  { type: 'file', name: 'ciclos.pdf', url: `/archivos/${S}/actividades/${C}/a-ciclos.pdf`, mime: 'application/pdf' },
  { type: 'link', name: 'Video', url: 'https://youtu.be/x', mime: '' },
];

test('ED-01 · conserva los que quedan, suma nuevos y avisa los quitados', () => {
  const r = ED.adjuntosEditados({ actuales, schoolId: S, courseId: C, pedidos: [
    { type: 'link', name: 'Video', url: 'https://youtu.be/x' },
    { type: 'file', name: 'ej6.py', url: `/archivos/${S}/actividades/${C}/b-ej6.py`, mime: 'text/x-python' },
  ] });
  assert.ok(r.ok);
  assert.deepStrictEqual(r.adjuntos.map(a => a.name), ['Video', 'ej6.py']);
  assert.deepStrictEqual(r.quitados.map(a => a.name), ['ciclos.pdf']);
});

test('ED-02 · un archivo que ya estaba conserva su nombre aunque el cliente mande otro', () => {
  const r = ED.adjuntosEditados({ actuales, schoolId: S, courseId: C, pedidos: [{ type: 'file', name: 'otro', url: actuales[0].url }] });
  assert.strictEqual(r.adjuntos[0].name, 'ciclos.pdf');
});

test('ED-03 · un archivo nuevo de otra materia o con .. corta la edición', () => {
  for (const url of [`/archivos/${S}/actividades/OTRA/x.pdf`, `/archivos/${S}/actividades/${C}/../x.pdf`, 'javascript:alert(1)']) {
    const r = ED.adjuntosEditados({ actuales, schoolId: S, courseId: C, pedidos: [{ type: 'file', name: 'x', url }] });
    assert.strictEqual(r.ok, false, url);
  }
});

test('ED-04 · un vínculo que no es http(s) corta la edición', () => {
  const r = ED.adjuntosEditados({ actuales, schoolId: S, courseId: C, pedidos: [{ type: 'link', name: 'x', url: 'javascript:alert(1)' }] });
  assert.strictEqual(r.ok, false);
});

test('ED-05 · detecta cambio de consigna y entrega previa al cambio', () => {
  assert.strictEqual(ED.consignaCambio({ description: 'a', attachments: actuales }, { description: 'a ', attachments: [...actuales].reverse() }), false);
  assert.strictEqual(ED.consignaCambio({ description: 'a', attachments: actuales }, { description: 'b', attachments: actuales }), true);
  assert.strictEqual(ED.consignaCambio({ description: 'a', attachments: actuales }, { description: 'a', attachments: [actuales[1]] }), true);
  assert.strictEqual(ED.entregoAntesDelCambio(new Date('2026-12-20T12:00Z'), new Date('2026-12-20T11:00Z')), true);
  assert.strictEqual(ED.entregoAntesDelCambio(new Date('2026-12-20T12:00Z'), new Date('2026-12-20T13:00Z')), false);
  assert.strictEqual(ED.entregoAntesDelCambio(null, new Date()), false);
});

test('DU-01 · la copia nace oculta, sin fecha, y con los archivos en la carpeta nueva', () => {
  const act = { title: 'Ciclos', description: 'Resolvé', type: 'tp', points: 10, allowResubmission: false, dueDate: new Date(),
    grades: [{ student: 'x', points: 8 }], attachments: actuales, visibleOverride: true };
  const c = ED.copiaParaDuplicar(act, { courseId: 'cur2', autorId: 'doc', nuevaUrl: u => u.replace(C, 'cur2') });
  assert.strictEqual(c.visibleOverride, false);
  assert.strictEqual(c.dueDate, null);
  assert.strictEqual(c.grades, undefined);
  assert.strictEqual(c.allowResubmission, false);
  assert.strictEqual(c.attachments[0].url, `/archivos/${S}/actividades/cur2/a-ciclos.pdf`);
  assert.strictEqual(c.attachments[1].url, 'https://youtu.be/x');
});

test('DU-02 · copia las preguntas como objeto aparte', () => {
  const qs = [{ _id: 'q1', type: 'tf', prompt: 'P', points: 1, tf: { correctAnswer: true } }];
  const c = ED.copiaParaDuplicar({ title: 'T', templateSnapshot: { questions: qs } }, { courseId: 'c', autorId: 'd', nuevaUrl: u => u });
  c.templateSnapshot.questions[0].prompt = 'cambiada';
  assert.strictEqual(qs[0].prompt, 'P');
  assert.strictEqual(c.templateSnapshot.templateId, undefined);
});

test('PR-01 · acepta los cinco tipos y suma los puntos', () => {
  const r = PR.validarPreguntas([
    { _id: 'tmp-1', type: 'mc', prompt: '¿Qué imprime?', points: 2, mc: { options: [{ _id: 'tmp-a', text: '0 1 2', isCorrect: true }, { _id: 'tmp-b', text: '1 2 3' }] } },
    { type: 'tf', prompt: 'while repite', points: 1, tf: { correctAnswer: true } },
    { type: 'fill', prompt: 'Completá', fill: { template: 'Se usa {{blank}}', acceptedAnswers: ['for', ' '] } },
    { type: 'common', prompt: 'Explicá', points: 3, common: { instructions: 'Con tus palabras' } },
  ]);
  assert.ok(r.ok, r.error);
  assert.strictEqual(r.questions.length, 4);
  assert.deepStrictEqual(r.questions[2].fill.acceptedAnswers, ['for']);
  assert.strictEqual(PR.puntosTotales(r.questions), 7);
  assert.ok(!String(r.questions[0]._id).startsWith('tmp-'));
});

test('PR-02 · limpia campos que no son de su tipo', () => {
  const r = PR.validarPreguntas([{ type: 'tf', prompt: 'x', tf: { correctAnswer: false }, mc: { options: [] }, evil: '<script>' }]);
  assert.ok(r.ok);
  assert.deepStrictEqual(Object.keys(r.questions[0]).sort(), ['_id', 'points', 'prompt', 'tf', 'type']);
});

test('PR-03 · opción múltiple sin correcta o con una sola opción da error', () => {
  assert.match(PR.validarPreguntas([{ type: 'mc', prompt: 'x', mc: { options: [{ text: 'a' }, { text: 'b' }] } }]).error, /correcta/);
  assert.match(PR.validarPreguntas([{ type: 'mc', prompt: 'x', mc: { options: [{ text: 'a', isCorrect: true }] } }]).error, /2 opciones/);
});

test('PR-04 · completar sin {{blank}}, sin enunciado o tipo raro da error', () => {
  assert.match(PR.validarPreguntas([{ type: 'fill', prompt: 'x', fill: { template: 'sin hueco', acceptedAnswers: ['a'] } }]).error, /blank/);
  assert.match(PR.validarPreguntas([{ type: 'tf', prompt: '  ' }]).error, /enunciado/);
  assert.strictEqual(PR.validarPreguntas([{ type: 'exec', prompt: 'x' }]).ok, false);
  assert.strictEqual(PR.validarPreguntas([]).ok, false);
});

test('PR-05 · unir traduce los ids temporales de los pares', () => {
  const r = PR.validarPreguntas([{ type: 'match', prompt: 'Uní', match: {
    leftItems: [{ _id: 'tmp-l1', text: 'for' }, { _id: 'tmp-l2', text: 'while' }],
    rightItems: [{ _id: 'tmp-r1', text: 'recorre' }, { _id: 'tmp-r2', text: 'mientras' }],
    correctPairs: [{ leftId: 'tmp-l1', rightId: 'tmp-r1' }, { leftId: 'tmp-l2', rightId: 'tmp-r2' }],
  } }]);
  assert.ok(r.ok, r.error);
  const m = r.questions[0].match;
  assert.strictEqual(String(m.correctPairs[0].leftId), String(m.leftItems[0]._id));
  assert.strictEqual(String(m.correctPairs[1].rightId), String(m.rightItems[1]._id));
});
