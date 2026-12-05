// Base de conocimiento (specs/base-conocimiento.spec.md): partir con página, vectores Int8, citas, alcance.
const { test } = require('node:test');
const assert = require('node:assert');
const I = require('../../services/base/indice');
const B = require('../../services/base/buscar');

test('BC-01 fragmentos de ~600 tokens, con la página donde empiezan y el último título como sección', () => {
  const par = (n) => `Párrafo ${n}. ` + 'El calibre tiene una regla principal y un nonio que mejora la apreciación. '.repeat(12);
  const paginas = [`UNIDAD 1 MEDICIÓN\n\n${par(1)}\n\n${par(2)}`, `${par(3)}\n\n12\n\n${par(4)}`, `UNIDAD 2 TOLERANCIAS\n\n${par(5)}`];
  const f = I.fragmentar(paginas);
  assert.ok(f.length >= 3);
  assert.ok(f.every(x => x.tokens <= 650), 'ninguno se pasa mucho de 600');
  assert.strictEqual(f[0].pagina, 1); assert.strictEqual(f[0].seccion, 'UNIDAD 1 MEDICIÓN');
  const ultimo = f[f.length - 1];
  assert.strictEqual(ultimo.pagina, 3); assert.strictEqual(ultimo.seccion, 'UNIDAD 2 TOLERANCIAS');
  assert.ok(!f.some(x => /^12$/m.test(x.texto)), 'los números de página sueltos se van');
  assert.deepStrictEqual(I.fragmentar(['', '   ']), [], 'páginas vacías no dan fragmentos');
});

test('BC-02 un párrafo gigante (sin cortes) se parte por oraciones', () => {
  const f = I.fragmentar(['Esta es una oración de prueba sobre tolerancias dimensionales. '.repeat(200)]);
  assert.ok(f.length >= 3 && f.every(x => x.tokens <= 650));
});

test('BC-03 vectores Int8 normalizados: el producto aproxima el coseno', () => {
  const a = I.deBuffer(I.aInt8([3, 4, 0, 0])), b = I.deBuffer(I.aInt8([3, 4, 0, 0])), c = I.deBuffer(I.aInt8([0, 0, 5, 0]));
  assert.ok(Math.abs(I.producto(a, b) - 1) < 0.02);
  assert.ok(Math.abs(I.producto(a, c)) < 0.02);
  assert.strictEqual(I.deBuffer(I.aInt8(new Array(1024).fill(0.1), 512)).length, 512, 'se recorta a las dimensiones pedidas');
});

test('BC-04 la cita es el pedazo con más palabras buscadas, con «…»', () => {
  const t = 'Introducción general. '.repeat(30) + 'La apreciación del calibre se calcula dividiendo. ' + 'Relleno final. '.repeat(30);
  const c = B.cita(t, '¿cómo se calcula la apreciación del calibre?');
  assert.match(c, /apreciación del calibre/);
  assert.match(c, /^… /);
  assert.ok(c.length < 340);
});

test('BC-05 alcance: provincia + su escuela + sus archivos; nunca los de otro docente (BC-R1, B4)', () => {
  const school = 'a'.repeat(24), user = 'b'.repeat(24);
  const todo = B.alcance({ school, user });
  assert.strictEqual(todo.$or.length, 3);
  assert.deepStrictEqual(todo.$or[0], { ambito: 'provincia' });
  assert.strictEqual(String(todo.$or[1].escuelas), school);
  assert.strictEqual(String(todo.$or[2].owner), user);
  assert.strictEqual(todo.$or[2].ambito, 'docente');
  assert.strictEqual(String(B.alcance({ school, user, filtro: 'mios' }).owner), user);
  assert.deepStrictEqual(B.alcance({ school, user, filtro: 'provincia' }), { ambito: 'provincia' });
});

test('BC-06 cuadernillo → texto por capítulo (títulos, recuadros, tablas, conceptos)', () => {
  const p = I.textoCuadernillo({ capitulos: [{ titulo: 'El calibre', intro: 'Para medir.', bloques: [
    { tipo: 'definicion', termino: 'Nonio', texto: 'Escala auxiliar' }, { tipo: 'tabla', filas: [['a', 'b'], ['1', '2']] }, { tipo: 'conceptos', items: [{ termino: 'Apreciación', texto: 'menor medida' }] }] }] });
  assert.strictEqual(p.length, 1);
  assert.match(p[0], /CAPÍTULO 1 El calibre/); assert.match(p[0], /Nonio: Escala auxiliar/); assert.match(p[0], /1 \| 2/); assert.match(p[0], /Apreciación: menor medida/);
});
