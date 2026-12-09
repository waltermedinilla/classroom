// Aspecto 2027: color e icono de cada materia (services/temaMateria.js).
const { test } = require('node:test');
const assert = require('node:assert');
const T = require('../../services/temaMateria');

test('TM-01 · cada materia cae en su tema', () => {
  const c = (n) => T.temaDe(n).clave;
  assert.strictEqual(c('Lenguajes de Programación'), 'programacion');
  assert.strictEqual(c('Arquitectura y Componentes del Hardware'), 'hardware', 'no cae en diseño por "Arquitectura"');
  assert.strictEqual(c('Matemática'), 'matematica');
  assert.strictEqual(c('Física'), 'ciencias');
  assert.strictEqual(c('Educación Física'), 'deporte', 'no cae en ciencias por "Física"');
  assert.strictEqual(c('Inglés Técnico'), 'ingles');
  assert.strictEqual(c('Lengua y Literatura'), 'lengua');
  assert.strictEqual(c('Diseño Sismorresistente'), 'diseno');
  assert.strictEqual(c('Taller de Mecánica'), 'taller');
  const otra = T.temaDe('Formación Ética');
  assert.strictEqual(otra.clave, 'otra');
  assert.deepStrictEqual(T.temaDe('Formación Ética'), otra, 'el color de una materia sin tema es siempre el mismo');
});

test('TM-02 · lo que eligió la o el docente manda', () => {
  assert.strictEqual(T.temaPintado({ name: 'Física' }).personalizado, false);
  const uno = T.temaPintado({ name: 'Física', header: { color: '#123456' } });
  assert.deepStrictEqual([uno.c1, uno.personalizado, uno.oscurecer], ['#123456', true, true]);
  const dos = T.temaPintado({ name: 'Física', header: { color: '#123456', color2: '#abcdef' } });
  assert.deepStrictEqual([dos.c1, dos.c2, dos.oscurecer], ['#123456', '#abcdef', false]);
  assert.strictEqual(T.temaPintado({ name: 'Física', header: { image: '/x.jpg' } }).personalizado, true);
  assert.strictEqual(T.temaPintado({ name: 'Física', header: { color: 'red;x' } }).c1, T.temaDe('Física').c1, 'un color raro no entra al estilo');
  assert.strictEqual(T.temaPintado(null).clave, 'otra');
});

test('TM-03 · nombre de pila para el saludo', () => {
  assert.strictEqual(T.nombrePila('GÓMEZ, Ana María'), 'Ana');
  assert.strictEqual(T.nombrePila('Pablo Medina'), 'Pablo');
  assert.strictEqual(T.nombrePila('PÉREZ, ÁNGEL'), 'Ángel');
  assert.strictEqual(T.nombrePila(''), '');
});
