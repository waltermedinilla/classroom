// Inglés con IA, V1 (specs/ingles-ia-voz.spec.md, Ampliación V): quién lo ve, el camino, los ejercicios,
// la corrección, XP / racha / vidas / insignias / ranking y la limpieza de las miniaturas.
const { test } = require('node:test');
const assert = require('node:assert');
const ING = require('../../services/ingles');
const EJ = require('../../services/ingles/ejercicios');
const PR = require('../../services/ingles/progreso');
const MI = require('../../services/ingles/miniaturas');

const id = (n) => ('0000000000000000000000' + n.toString(16)).slice(-24);
const palabras = (n, conImg = true, conFrase = true) => Array.from({ length: n }, (_, i) => {
  const en = ['apple', 'bread', 'cheese', 'water', 'pizza', 'salad', 'juice', 'milk', 'egg', 'rice', 'soup'][i] || 'word' + i;
  return { _id: id(100 + i), en, es: 'es-' + en, imagen: conImg ? `/archivos/s/ingles/${en}.svg` : '', frase: conFrase ? `I like the ${en} very much.` : '', fraseEs: conFrase ? `Me gusta mucho el ${en}.` : '' };
});
const unidad = (n, extra = {}) => ({ _id: id(1), titulo: 'Food', nivel: 'A1', palabras: palabras(n), ...extra });

test('IN-01 · materia de Inglés por el nombre, salvo corrección del administrador', () => {
  assert.ok(ING.esIngles({ name: 'Inglés Técnico' }));
  assert.ok(ING.esIngles({ name: 'ENGLISH' }));
  assert.ok(ING.esIngles({ name: 'Ingles' }));
  assert.ok(!ING.esIngles({ name: 'Matemática' }));
  assert.ok(!ING.esIngles({ name: 'Inglés', ingles: false }));
  assert.ok(ING.esIngles({ name: 'Lengua extranjera', ingles: true }));
});

test('IN-02 · la solapa: docente habilitada sí; alumno solo si su docente está habilitada; módulo apagado nadie', () => {
  const doc = { _id: id(7) }, otra = { _id: id(8) }, alu = { _id: id(9) }, ajeno = { _id: id(10) };
  const course = { _id: id(3), name: 'Inglés', owner: doc._id, coTeachers: [], students: [alu._id] };
  const school = (en, personas, alcance = 'lista') => ({ modules: { ingles: { enabled: en, alcance, personas } } });
  assert.strictEqual(ING.vista(school(true, [doc._id]), course, doc), 'docente');
  assert.strictEqual(ING.vista(school(true, [doc._id]), course, alu), 'alumno');
  assert.strictEqual(ING.vista(school(true, [otra._id]), course, alu), null, 'su docente no está habilitada');
  assert.strictEqual(ING.vista(school(true, [otra._id]), course, doc), null);
  assert.strictEqual(ING.vista(school(true, [], 'todos'), course, alu), 'alumno');
  assert.strictEqual(ING.vista(school(false, [doc._id]), course, doc), null, 'fail-closed');
  assert.strictEqual(ING.vista(school(true, [doc._id]), course, ajeno), null);
  assert.strictEqual(ING.vista(school(true, [doc._id]), { ...course, name: 'Física' }, doc), null);
});

test('IN-03 · el camino: lecciones de 4, repaso cada dos, cofre al final; se avanza en orden', () => {
  const u = unidad(10);
  const nodos = EJ.nodosUnidad(u);
  assert.deepStrictEqual(nodos.map(n => n.tipo), ['leccion', 'leccion', 'repaso', 'leccion', 'cofre']);
  assert.deepStrictEqual(nodos.map(n => n.palabras.length), [4, 4, 8, 2, 10]);
  assert.deepStrictEqual(EJ.grupos([1, 2, 3, 4, 5, 6, 7, 8, 9]).map(g => g.length), [4, 5], 'un resto de 1 se suma al anterior');
  assert.deepStrictEqual(EJ.nodosUnidad(unidad(3)), [], 'con menos de 4 palabras no hay camino');
  const c = EJ.camino([u, { ...unidad(4), _id: id(2) }], [`${id(1)}:0`]);
  assert.deepStrictEqual(c[0].nodos.map(n => n.estado), ['hecho', 'actual', 'bloqueado', 'bloqueado', 'bloqueado']);
  assert.ok(c[1].nodos.every(n => n.estado === 'bloqueado'));
});

test('IN-04 · los ejercicios: 8 por lección, variados, sin la respuesta en lo que ve el navegador', () => {
  const u = unidad(10);
  const nodo = EJ.nodosUnidad(u)[0];
  const ps = nodo.palabras.map(x => u.palabras.find(w => w._id === x));
  const lista = EJ.armar({ unidad: u, palabras: ps, pool: u.palabras, semilla: 42 });
  assert.strictEqual(lista.length, 8);
  assert.ok(new Set(lista.map(e => e.tipo)).size >= 3, 'mezcla tipos');
  assert.ok(lista.some(e => e.tipo === 'pares'));
  for (const e of lista) {
    const pub = EJ.publico(e);
    assert.ok(!('respuesta' in pub) && !('palabras' in pub));
    if (e.opciones) assert.strictEqual(new Set(e.opciones.map(o => o.texto || o.imagen)).size, 4, 'cuatro opciones distintas');
  }
  // Sin imágenes ni frases igual se arma, con los tipos que se pueden.
  const u2 = { ...u, palabras: palabras(8, false, false) };
  const l2 = EJ.armar({ unidad: u2, palabras: u2.palabras.slice(0, 4), pool: u2.palabras, semilla: 7 });
  assert.ok(l2.length >= 6);
  assert.ok(l2.every(e => !['imagen', 'ordenar', 'completar'].includes(e.tipo)));
});

test('IN-05 · la corrección es del servidor, para cada tipo', () => {
  const u = unidad(8);
  const ctxPal = u.palabras.slice(0, 4);
  const todos = [];
  for (let s = 1; s < 40 && new Set(todos.map(e => e.tipo)).size < 6; s++) todos.push(...EJ.armar({ unidad: u, palabras: ctxPal, pool: u.palabras, semilla: s }));
  const tipos = new Set(todos.map(e => e.tipo));
  for (const t of ['imagen', 'escuchar', 'significado', 'completar', 'ordenar', 'pares']) assert.ok(tipos.has(t), 'falta ' + t);
  for (const e of todos) {
    if (e.tipo === 'ordenar') {
      const bien = e.respuesta.split(' ').map(w => e.fichas.find(f => f.texto === w).id);
      assert.ok(EJ.corregir(e, bien).ok);
      assert.ok(!EJ.corregir(e, bien.slice().reverse()).ok);
    } else if (e.tipo === 'pares') {
      assert.ok(EJ.corregir(e, e.respuesta).ok);
      const mal = { ...e.respuesta }; const k = Object.keys(mal); [mal[k[0]], mal[k[1]]] = [mal[k[1]], mal[k[0]]];
      assert.ok(!EJ.corregir(e, mal).ok);
    } else {
      assert.ok(EJ.corregir(e, e.respuesta).ok);
      assert.ok(!EJ.corregir(e, (e.respuesta + 1) % 4).ok);
      assert.ok(!EJ.corregir(e, 'cualquier cosa').ok);
    }
  }
  assert.deepStrictEqual(EJ.hueco('I eat an apple.', 'apple'), ['I eat an ', '.']);
  assert.strictEqual(EJ.hueco('Pineapple juice', 'apple'), null, 'palabra entera, no un pedazo');
});

test('IN-06 · XP con tope diario, mitad al repetir', () => {
  assert.strictEqual(PR.xpDe('leccion', 8, 8), 23);
  assert.strictEqual(PR.xpDe('leccion', 6, 8), 16);
  assert.strictEqual(PR.xpDe('leccion', 8, 8, true), 11);
  assert.strictEqual(PR.xpDe('cofre', 10, 10), 30);
  assert.strictEqual(PR.xpDe('vidas', 5, 5), 0);
  assert.strictEqual(PR.conTope({ '2026-12-08': 140 }, '2026-12-08', 23), 10);
  assert.strictEqual(PR.conTope(new Map([['2026-12-08', 150]]), '2026-12-08', 23), 0);
  const dias = { '2026-12-06': 50, '2026-12-07': 20, '2026-12-08': 30, '2025-12-30': 99 };
  assert.strictEqual(PR.lunes('2026-12-08'), '2026-12-07');
  assert.strictEqual(PR.xpSemana(dias, '2026-12-08'), 50);
  assert.strictEqual(PR.xpAnio(dias, '2026-12-08'), 100);
});

test('IN-07 · racha: fines de semana y feriados no la cortan; un día hábil sin practicar sí', () => {
  const libre = PR.libreCon(['2026-12-08']);   // feriado (martes)
  let r = PR.racha(null, '2026-12-04', libre);  // viernes
  assert.strictEqual(r.n, 1);
  r = PR.racha(r, '2026-12-04', libre); assert.strictEqual(r.n, 1, 'el mismo día no suma');
  r = PR.racha(r, '2026-12-07', libre); assert.strictEqual(r.n, 2, 'sábado y domingo no cortan');
  r = PR.racha(r, '2026-12-09', libre); assert.strictEqual(r.n, 3, 'el feriado no corta');
  assert.strictEqual(PR.rachaVigente(r, '2026-12-10', libre), 3);
  assert.strictEqual(PR.rachaVigente(r, '2026-12-11', libre), 0, 'faltó el jueves');
  r = PR.racha(r, '2026-12-11', libre); assert.strictEqual(r.n, 1); assert.strictEqual(r.mejor, 3);
  assert.strictEqual(PR.dia(new Date('2026-12-08T02:00:00Z')), '2026-12-07', 'hora argentina');
});

test('IN-08 · vidas: vuelven al otro día; insignias una sola vez', () => {
  assert.strictEqual(PR.vidasHoy(null, '2026-12-08'), 5);
  assert.strictEqual(PR.vidasHoy({ n: 2, dia: '2026-12-08' }, '2026-12-08'), 2);
  assert.strictEqual(PR.vidasHoy({ n: 0, dia: '2026-12-07' }, '2026-12-08'), 5);
  assert.deepStrictEqual(PR.insigniasNuevas([], { lecciones: 1, perfecta: true, racha: 3 }), ['primera', 'perfecta', 'racha3']);
  assert.deepStrictEqual(PR.insigniasNuevas([{ id: 'primera' }, { id: 'perfecta' }, { id: 'racha3' }], { lecciones: 2, perfecta: true, racha: 3 }), []);
  assert.strictEqual(PR.dominadas({ a: { a: 3, e: 1 }, b: { a: 2, e: 0 } }), 1);
});

test('IN-09 · ranking: 10 primeros y el propio; nunca la lista de los últimos', () => {
  const filas = Array.from({ length: 14 }, (_, i) => ({ user: 'u' + i, nombre: 'A' + i, xp: 100 - i }));
  filas.push({ user: 'cero', nombre: 'Z', xp: 0 });
  const r = PR.ranking(filas, 'u12');
  assert.strictEqual(r.top.length, 10);
  assert.strictEqual(r.top[0].user, 'u0');
  assert.strictEqual(r.propio.puesto, 13);
  assert.strictEqual(PR.ranking(filas, 'cero').propio, null, 'con 0 XP no aparece');
});

test('IN-10 · miniaturas: el SVG de la IA se reconstruye solo con figuras', () => {
  const sucio = '<svg viewBox="0 0 120 120" onload="alert(1)"><script>alert(1)</script><a href="javascript:x"><circle cx="60" cy="60" r="30" fill="#f00" onclick="x()"/></a>'
    + '<rect x="1" y="1" width="5" height="5" style="fill:url(#x)" fill="url(#g)"/><text x="1">hola</text><foreignObject><div>x</div></foreignObject>'
    + '<image href="http://x/y.png"/><path d="M1 1 L5 5" stroke="#000" stroke-width="2"/></svg>';
  const limpio = MI.limpiarSvg(sucio);
  assert.ok(limpio.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">'));
  for (const malo of ['script', 'onload', 'onclick', 'javascript', 'href', 'url(', 'style', 'text', 'foreignObject', 'image', 'hola', '<a']) assert.ok(!limpio.includes(malo), malo);
  assert.ok(limpio.includes('<circle cx="60" cy="60" r="30" fill="#f00"/>'));
  assert.ok(limpio.includes('<path d="M1 1 L5 5" stroke="#000" stroke-width="2"/>'));
  assert.strictEqual(MI.limpiarSvg('<svg><script>x</script></svg>'), '', 'sin figuras no sirve');
  assert.strictEqual(MI.limpiarSvg('no es svg'), '');
  assert.match(MI.limpiarSvg('<svg><circle r="1"/></svg>'), /viewBox="0 0 120 120"/);
  assert.strictEqual(MI.normalizar('The Apple'), 'apple');
  assert.strictEqual(MI.normalizar('to eat'), 'eat');
  const fr = MI.frasesValidas({ frases: [{ en: 'apple', frase: 'I eat an apple.', fraseEs: 'Como una manzana.' }, { en: 'bread', frase: 'I like cake.', fraseEs: 'x', es: 'pan' }] },
    [{ en: 'apple', es: 'manzana' }, { en: 'bread', es: '' }], EJ.hueco);
  assert.strictEqual(fr[0].frase, 'I eat an apple.');
  assert.strictEqual(fr[1].frase, '', 'una frase sin la palabra no sirve');
  assert.strictEqual(fr[1].es, 'pan');
});
