// Encuesta al terminar la transmisión — specs/transmision-encuesta.spec.md.

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const E = require('../../services/transmisionEncuesta');
const V = require('../../services/videollamadas');

const leer = (f) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');

test('EN-01 · validar: estrellas 1-5 enteras, fallas de la lista, comentario de hasta 300', () => {
  for (const malo of [0, 6, 2.5, 'x', null, undefined]) assert.strictEqual(E.validar({ estrellas: malo }).ok, false, String(malo));
  const v = E.validar({ estrellas: '4', fallas: ['cortes', 'inventada', 'cortes', 'audio'], comentario: '  ' + 'x'.repeat(400) });
  assert.strictEqual(v.ok, true);
  assert.strictEqual(v.valoracion.estrellas, 4);
  assert.deepStrictEqual(v.valoracion.fallas, ['cortes', 'audio']);
  assert.strictEqual(v.valoracion.comentario.length, 300);
});

test('EN-02 · cuándo preguntar: 2 min o más, y una vez por día de Argentina', () => {
  const ahora = new Date('2026-11-30T15:00:00Z');   // 12:00 en Argentina
  assert.strictEqual(E.hayQuePreguntar({ segundos: 119, ultimaVez: null, ahora }), false);
  assert.strictEqual(E.hayQuePreguntar({ segundos: 120, ultimaVez: null, ahora }), true);
  assert.strictEqual(E.hayQuePreguntar({ segundos: 900, ultimaVez: new Date('2026-11-30T11:00:00Z'), ahora }), false);   // hoy a las 8
  assert.strictEqual(E.hayQuePreguntar({ segundos: 900, ultimaVez: new Date('2026-11-30T02:30:00Z'), ahora }), true);    // ayer 23:30 AR
});

test('EN-03 · la ruta: solo el docente que la dio, una sola vez; "Terminar" devuelve la encuesta', () => {
  const r = leer('routes/rooms.js');
  const i = r.indexOf("router.post('/:id/sala/transmision/valorar'");
  const cuerpo = r.slice(i, r.indexOf('router.post', i + 10));
  assert.ok(cuerpo.includes('status(403)') && cuerpo.includes('String(t.docente) !== String(req.userId)'));
  assert.ok(cuerpo.includes("'valoracion.estrellas': null") && cuerpo.includes('status(409)'), 'una sola vez, condicional');
  assert.ok(r.includes("cerradaPor !== 'docente'"), 'solo al terminar a propósito');
  assert.ok(r.includes('$set: { encuestaTxAt: new Date() }'), 'cuenta al mostrarla (RN-3)');
  assert.ok(leer('services/transmision.js').includes('{ sort: { iniciadaAt: -1 }, new: true }'), 'cerrar devuelve el registro');
  const Transmision = require('../../models/Transmision');
  assert.ok(Transmision.schema.path('valoracion.estrellas'));
});

test('EN-04 · resumen: promedio, respuestas de preguntables, distribución, fallas, comentarios bajos primero', () => {
  const T0 = new Date('2026-11-27T13:00:00Z');
  const t = (seg, val, extra = {}) => ({ iniciadaAt: T0, terminadaAt: new Date(+T0 + seg * 1000), docenteNombre: 'X', valoracion: val, ...extra });
  const lista = [
    t(600, { estrellas: 5, fallas: [], comentario: 'Excelente', at: T0 }),
    t(900, { estrellas: 2, fallas: ['cortes', 'audio'], comentario: 'Se trababa', at: T0 }, { equipo: { tipo: 'celular' } }),
    t(300, { estrellas: 4, fallas: ['cortes'], comentario: '', at: T0 }),
    t(400, { estrellas: null }),
    t(30, { estrellas: null }),
  ];
  const r = E.resumenValoraciones(lista);
  assert.strictEqual(r.respuestas, 3);
  assert.strictEqual(r.preguntables, 4);
  assert.strictEqual(r.promedio, 3.7);
  assert.deepStrictEqual(r.distribucion, { 1: 0, 2: 1, 3: 0, 4: 1, 5: 1 });
  assert.deepStrictEqual(r.fallas.map(f => [f.id, f.n]), [['cortes', 2], ['audio', 1]]);
  assert.deepStrictEqual(r.comentarios.map(c => c.comentario), ['Se trababa', 'Excelente']);
  // El ranking de Videollamadas muestra el promedio de cada docente.
  assert.strictEqual(V.resumenPeriodo(lista).ranking[0].estrellas, 3.7);
});

test('EN-05 · la sala muestra la encuesta después de "Terminar" y "Ahora no" la cierra', () => {
  const s = leer('views/partials/live-room.ejs');
  assert.ok(s.includes('if (d && d.encuesta) mostrarEncuesta(d.encuesta)'));
  assert.ok(s.includes("mk('button', 'no', 'Ahora no')") && s.includes("no.addEventListener('click', cerrar)"));
  assert.ok(s.includes("post(BASE + '/transmision/valorar'"));
  const i = s.indexOf('function mostrarEncuesta'); const f = s.slice(i, s.indexOf('\n    }\n', i));
  assert.ok(!/innerHTML/.test(f), 'todo con textContent');
});
