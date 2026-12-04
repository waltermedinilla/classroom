// Ideas con IA (specs/ideas-con-ia.spec.md).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const I = require('../../services/ideas');
const leer = (...p) => fs.readFileSync(path.join(__dirname, '..', '..', ...p), 'utf8');

const PROGRAMA = { ficha: { ejes: [
  { nombre: 'Variables y tipos de datos', contenidos: ['Variables', 'Tipos de datos'] },
  { nombre: 'Diccionarios', contenidos: ['Claves y valores', 'Recorrer diccionarios'] }] },
  secciones: [{ titulo: 'Eje 2: Diccionarios', texto: 'Claves y valores. Recorrer diccionarios con for.', tokens: 12 }, { titulo: 'Eje 1', texto: 'Variables', tokens: 3 }] };

test('ID-01 · perfil: lo dado y lo que falta salen del programa y de los títulos', () => {
  const p = I.armarPerfil({ programa: PROGRAMA, actividades: [{ title: 'TP 1: variables y tipos de datos en Python', type: 'tp', createdAt: new Date() }] });
  assert.deepStrictEqual(p.ejes.map(e => e.dado), [true, false]);
  assert.strictEqual(p.avance, 50);
  assert.deepStrictEqual(p.faltan, ['Diccionarios']);
  assert.deepStrictEqual(p.porTipo, { tp: 1 });
  assert.strictEqual(I.armarPerfil({ programa: null, actividades: [] }).avance, null);
});

test('ID-02 · a la IA va la ficha + la sección relevante + títulos, nunca datos de alumnos', () => {
  const v = I.validarPedido({ tipo: 'tp', tema: 'Diccionarios', modulos: 4, modalidad: 'De a 2' });
  const m = I.mensajes({ materia: 'LP', curso: '3° 1°', programa: PROGRAMA, dados: [{ titulo: 'TP 1' }], pedido: v.pedido });
  const todo = JSON.stringify(m);
  assert.match(todo, /Eje 2: Diccionarios/);
  assert.ok(!/Eje 1:/.test(m[1].content.split('Del programa')[1] || ''), 'solo la sección relevante');
  assert.ok(!/student|alumno[s]?\b.*@|grades|entregas/i.test(todo));
  const r = leer('services', 'ideas.js');
  assert.ok(!/Submission|students|grades/.test(r.replace(/\/\/.*$/gm, '')), 'el servicio no lee nada de alumnos');
});

test('ID-03 · validar el pedido y la respuesta; la descripción del borrador NO lleva la clave', () => {
  assert.match(I.validarPedido({ tema: 'x' }).error, /tema/);
  const p = I.validarPedido({ tipo: 'raro', tema: 'Bucles', modulos: 99, modalidad: 'Nada' }).pedido;
  assert.deepStrictEqual([p.tipo, p.modulos, p.modalidad], ['tp', 12, 'Individual']);
  const r = I.normalizarRespuesta({ titulo: 'TP', consignas: ['a', 'b'], rubrica: [{ criterio: 'c', puntos: '5' }], clave: 'SECRETO' });
  const d = I.descripcionActividad(r);
  assert.match(d, /1\. a/);
  assert.ok(!/SECRETO/.test(d));
});

test('ID-04 · rutas: módulo de dos ejes, solo quien dicta, topes y borrador oculto', () => {
  const r = leer('routes', 'ideas.js');
  assert.match(r, /router\.use\(requireAuth, requireModuloPara\('ideas'\)\)/);
  assert.match(r, /course\.dicta\(res\.locals\.user\)/);
  assert.match(r, /pedidosHoy\(res\.locals\.user\._id\)\) >= t\.diario/);
  assert.match(r, /puedeGastar\(course\.school\)/);
  assert.match(r, /visibleOverride: false/);
  assert.match(r, /IdeaPedido\.findOne\(\{ _id: req\.params\.id, user: res\.locals\.user\._id \}\)/, 'solo sus pedidos');
  const s = leer('routes', 'superadminIdeas.js');
  assert.match(s, /router\.use\(requireAuth, requireSuperAdmin\)/);
  assert.ok(require('../../config/modulos').MODULOS_BY_ID.ideas.alcance === 'escuela+persona');
  assert.deepStrictEqual(I.topes({ modules: { ideas: { topeDiario: 5, topeMensualUsd: 0 } } }), { diario: 5, mensualUsd: 0, ocrUsd: 2 });
});
