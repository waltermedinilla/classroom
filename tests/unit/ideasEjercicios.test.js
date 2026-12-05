// Ideas con IA — tipos, diseños y ejercicios (specs/ideas-con-ia.spec.md, "Ampliación").
const { test } = require('node:test');
const assert = require('node:assert');
const X = require('../../services/ideasEjercicios');
const I = require('../../services/ideas');
const total = (l) => l.reduce((a, e) => a + e.cantidad * e.puntos, 0);

test('EJ-01 · la mezcla sugerida depende de la materia y suma 10', () => {
  const hw = X.sugerirMezcla({ materia: 'Arquitectura y Componentes del Hardware', tipo: 'evaluacion' });
  assert.ok(hw.some(e => e.tipo === 'esquema'));
  const lp = X.sugerirMezcla({ materia: 'Lenguajes de Programación', tipo: 'examen' });
  assert.ok(lp.some(e => e.tipo === 'codigo'));
  const ing = X.sugerirMezcla({ materia: 'Inglés', tipo: 'tarea' });
  assert.ok(ing[0].tipo === 'completar');
  for (const l of [hw, lp, ing, X.sugerirMezcla({ materia: 'Historia', tipo: 'evaluacion' })]) assert.strictEqual(total(l), 10);
  assert.deepStrictEqual(X.sugerirMezcla({ materia: 'Historia', tipo: 'tp' }), [], 'TP: consignas, sin ejercicios cerrados');
});

test('EJ-02 · validar ejercicios: tipos del catálogo, sin repetir, con topes', () => {
  const v = X.validarEjercicios([{ tipo: 'vf', cantidad: 50, puntos: 0.5 }, { tipo: 'vf', cantidad: 2 }, { tipo: 'hack', cantidad: 3 }, { tipo: 'esquema', cantidad: 1, puntos: 99 }]);
  assert.deepStrictEqual(v, [{ tipo: 'vf', cantidad: 12, puntos: 0.5 }, { tipo: 'esquema', cantidad: 1, puntos: 2 }]);
  assert.deepStrictEqual(X.validarEjercicios('basura'), []);
});

test('EJ-03 · normalizar lo que devuelve la IA: cantidad pedida, puntos, sin HTML suelto', () => {
  const pedidos = [{ tipo: 'vf', cantidad: 2, puntos: 1 }, { tipo: 'multiple', cantidad: 1, puntos: 2 }, { tipo: 'esquema', cantidad: 1, puntos: 2 }];
  const s = X.normalizarSecciones([
    { tipo: 'vf', items: [{ afirmacion: 'a', respuesta: true }, { afirmacion: 'b', respuesta: 'F' }, { afirmacion: 'c', respuesta: true }] },
    { tipo: 'multiple', items: [{ pregunta: '¿x?', opciones: ['1', '2', '3'], correcta: 2 }] },
    { tipo: 'esquema', items: [{ dibujo: 'nave-espacial' }] }], pedidos);
  assert.strictEqual(s[0].items.length, 2);
  assert.strictEqual(s[0].items[1].respuesta, false);
  assert.strictEqual(s[0].puntos, 2);
  assert.strictEqual(s[2].items[0].dibujo, 'placa', 'dibujo desconocido → placa');
  assert.strictEqual(s.reduce((a, x) => a + x.puntos, 0), 6);
});

test('EJ-04 · a la IA se le pide la forma de cada ejercicio, el período y el tema', () => {
  const v = I.validarPedido({ tipo: 'evaluacion', tema: 'BIOS', periodo: '2', temaHoja: '1', diseno: 'misiones', ejercicios: [{ tipo: 'vf', cantidad: 6, puntos: 0.5 }] });
  assert.strictEqual(v.pedido.diseno, 'misiones');
  const m = I.mensajes({ materia: 'Arquitectura', pedido: v.pedido, temasPeriodo: ['Placa madre', 'BIOS'] });
  assert.match(m[0].content, /Verdadero o falso \(6 ítems/);
  assert.match(m[1].content, /2\.º período \(Tema 1\)/);
  assert.match(m[1].content, /Temas dados en el 2\.º período: Placa madre · BIOS/);
  assert.strictEqual(X.mezclar(['a', 'b', 'c']).join('') !== 'abc', true, 'la hoja no muestra el orden correcto');
});
