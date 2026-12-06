// Cuadernillos con IA (specs/cuadernillo-ia.spec.md): contrato, operaciones del editor, render y ayudas.
const { test } = require('node:test');
const assert = require('node:assert');
const S = require('../../services/cuadernillo');
const CI = require('../../services/cuadernilloIA');
const R = require('../../public/js/cuadernillo/render');
const B = require('../../public/js/cuadernillo/banco');
const { _: rutas } = require('../../routes/cuadernillos');

const muestra = () => S.normalizar({
  materia: 'Diseño Sismorresistente', curso: '6.°', sector: 'Construcciones Edilicias', titulo: 'Cuando la tierra se mueve',
  portada: { ilustracion: 'sismo.portada' },
  capitulos: [{ titulo: 'Sismos', intro: 'Intro', bloques: [
    { tipo: 'texto', texto: 'La **placa** de Nazca.' },
    { tipo: 'diagrama', id: 'sismo.placas', epigrafe: 'Corte' },
    { tipo: 'diagrama', id: 'no.existe' },
    { tipo: 'definicion', termino: 'Epicentro', texto: 'Punto de la superficie.' },
    { tipo: 'script', texto: '<script>alert(1)</script>' },
    { tipo: 'actividad', titulo: 'Actividad 1', ejercicios: [
      { tipo: 'vf', items: [{ afirmacion: 'Nazca se mete abajo.', respuesta: true }, { afirmacion: 'El epicentro está adentro.', respuesta: 'F' }] },
      { tipo: 'completar', items: [{ texto: 'Se llama ____.', respuesta: 'subducción' }] },
      { tipo: 'hackeo', items: [{ x: 1 }] },
      { tipo: 'esquema', items: [{ dibujo: 'edificio', consigna: 'Rotulá.' }] },
    ] },
  ] }, { titulo: 'Diseño', bloques: [{ tipo: 'texto', texto: 'Simetría.' }] }],
  cierre: { autoevaluacion: ['Puedo X'], glosario: [['Junta', 'Separación']], mapa: { centro: 'Estructura', ramas: [{ nombre: 'Sismo', hijos: ['Ondas'] }] } },
});

test('CU-01 · el contrato se normaliza: tipos desconocidos fuera, dibujos inexistentes vacíos, ids', () => {
  const C = muestra();
  const b = C.capitulos[0].bloques;
  assert.deepStrictEqual(b.map(x => x.tipo), ['texto', 'diagrama', 'diagrama', 'definicion', 'actividad']);
  assert.strictEqual(b[1].dibujo, 'sismo.placas');
  assert.strictEqual(b[2].dibujo, '', 'un dibujo que no existe queda «a elegir»');
  assert.match(b[0].id, /^b[0-9a-f]{10}$/);
  assert.deepStrictEqual(b[4].ejercicios.map(e => e.tipo), ['vf', 'completar', 'esquema']);
  assert.strictEqual(b[4].ejercicios[0].items[1].respuesta, false);
  assert.strictEqual(b[4].ejercicios[1].items[0].texto, 'Se llama ______.');
  // Idempotente: normalizar lo ya normalizado no cambia nada (ids incluidos).
  assert.strictEqual(JSON.stringify(S.normalizar(JSON.parse(JSON.stringify(C)))), JSON.stringify(C));
});

test('CU-02 · la versión del alumno no tiene respuestas ni bloques ocultos; la clave sí', () => {
  const C = muestra();
  S.ajustar(C, C.capitulos[1].bloques[0].id, { oculto: true });
  const alumno = R.piezasHTML(S.paraAlumno(C), { clave: false });
  assert.ok(!/class="rta"|subducción|cir ok/.test(alumno), 'sin respuestas');
  assert.ok(!alumno.includes('Simetría.'), 'sin el bloque oculto');
  const clave = R.piezasHTML(C, { clave: true });
  assert.ok(clave.includes('subducción') && clave.includes('class="rta"'));
  // Todo el texto va escapado: lo único que se interpreta es **negrita**.
  const C2 = S.normalizar({ titulo: 'x', capitulos: [{ titulo: '<img src=x onerror=alert(1)>', bloques: [{ tipo: 'texto', texto: '<b>hola</b> **ok**' }] }] });
  const h = R.piezasHTML(C2, {});
  assert.ok(!/<img|<b>hola/.test(h) && h.includes('&lt;b&gt;hola') && h.includes('<b>ok</b>'));
});

test('CU-03 · operaciones del editor: agregar, mover entre capítulos, duplicar, borrar, ajustar', () => {
  const C = muestra();
  const [c1, c2] = C.capitulos;
  const nuevo = S.agregar(C, { despuesDe: c1.bloques[0].id, bloque: { tipo: 'separador' } });
  assert.strictEqual(c1.bloques[1].id, nuevo.id);
  const ultimo = c1.bloques[c1.bloques.length - 1];
  assert.ok(S.mover(C, ultimo.id, 1));
  assert.strictEqual(c2.bloques[0].id, ultimo.id, 'en el borde pasa al capítulo siguiente');
  const act = c2.bloques[0];
  const e = S.agregar(C, { despuesDe: act.ejercicios[0].id, ejercicio: { tipo: 'desarrollo', items: [{ pregunta: '¿?', respuesta: 'r' }] } });
  assert.strictEqual(act.ejercicios[1].id, e.id);
  assert.throws(() => S.agregar(C, { despuesDe: c2.bloques[1].id, ejercicio: { tipo: 'vf', items: [{ afirmacion: 'a', respuesta: true }] } }), S.ErrorEditor);
  const d = S.duplicar(C, act.id);
  assert.notStrictEqual(d.ejercicios[0].id, act.ejercicios[0].id, 'los ejercicios duplicados tienen ids nuevos');
  S.borrar(C, d.id);
  assert.ok(!S.buscar(C, d.id));
  const b = S.ajustar(C, nuevo.id, { tamano: 'S', alinear: 'izq', color: 'violeta', hojaNueva: true });
  assert.deepStrictEqual([b.tamano, b.alinear, b.hojaNueva], ['S', 'izq', true]);
  assert.strictEqual(S.ajustar(C, nuevo.id, { tamano: 7 }).tamano, undefined, 'tamaño fuera de rango se descarta');
  const def = c1.bloques.find(x => x.tipo === 'definicion');
  assert.strictEqual(S.ajustar(C, def.id, { tipoRecuadro: 'cuidado' }).tipo, 'cuidado');
  assert.throws(() => S.reemplazar(C, def.id, { tipo: 'cuidado', texto: '' }), S.ErrorEditor, 'no deja un recuadro vacío');
});

test('CU-04 · imágenes: solo rutas propias del cuadernillo', () => {
  const ok = '/archivos/' + 'a'.repeat(24) + '/cuadernillos/' + 'b'.repeat(24) + '/x.webp';
  assert.ok(S.normalizarBloque({ tipo: 'imagen', url: ok }));
  assert.strictEqual(S.normalizarBloque({ tipo: 'imagen', url: 'https://evil.com/x.png' }), null);
  assert.strictEqual(S.normalizarBloque({ tipo: 'imagen', url: '/archivos/../../etc/passwd' }), null);
  assert.strictEqual(S.normalizarBloque({ tipo: 'imagen', url: ok }, { imagenOk: () => false }), null);
});

test('CU-05 · ayudas de IA: el pedido lleva solo la pieza y su contexto; la respuesta se valida', () => {
  const C = muestra();
  const act = C.capitulos[0].bloques.find(b => b.tipo === 'actividad');
  const vf = act.ejercicios[0];
  const a = CI.armarPedido(C, { accion: 'sumar', id: vf.id, cantidad: 2, materia: 'Diseño Sismorresistente' });
  assert.match(a.mensajes[1].content, /Agregá 2 ítem/);
  assert.ok(!a.mensajes[1].content.includes(vf.id), 'los ids internos no viajan');
  CI.aplicar(C, a, { items: [{ afirmacion: 'Nueva', respuesta: true }, { basura: 1 }] }, {});
  assert.strictEqual(vf.items.length, 3);
  assert.throws(() => CI.aplicar(C, a, { items: [] }, {}), S.ErrorEditor);
  const t = CI.armarPedido(C, { accion: 'tipo', id: vf.id, tipo: 'multiple' });
  const e = CI.aplicar(C, t, { ejercicio: { tipo: 'multiple', items: [{ pregunta: '¿?', opciones: ['a', 'b'], correcta: 1 }] } }, {});
  assert.strictEqual(e.tipo, 'multiple'); assert.strictEqual(e.id, vf.id);
  const txt = C.capitulos[0].bloques[0];
  S.ajustar(C, txt.id, { tamano: 'M' });
  const s = CI.armarPedido(C, { accion: 'simplificar', id: txt.id });
  const nb = CI.aplicar(C, s, { bloque: { tipo: 'imagen', url: 'x', texto: 'Más simple.' } }, {});
  assert.strictEqual(nb.tipo, 'texto', 'la IA no puede cambiar el tipo del bloque'); assert.strictEqual(nb.tamano, 'M', 'conserva las opciones');
  const l = CI.armarPedido(C, { accion: 'libre', id: txt.id, texto: 'una definición' });
  const p1 = CI.aplicar(C, l, { bloques: [{ tipo: 'definicion', termino: 'X', texto: 'Y' }, { tipo: 'imagen', url: 'z' }] }, {});
  assert.strictEqual(C.capitulos[0].bloques[1].id, p1.id);
  assert.ok(CI.armarPedido(C, { accion: 'epigrafe', id: txt.id }).error, 'el epígrafe es solo para imágenes y dibujos');
  assert.ok(CI.armarPedido(C, { accion: 'hackear', id: txt.id }).error);
});

test('CU-06 · biblioteca: a qué materias corresponde un cuadernillo', () => {
  assert.ok(rutas.corresponde('sismorresistente', 'Diseño Sismorresistente'));
  assert.ok(rutas.corresponde('hardware, arquitectura', 'Arquitectura y Componentes del Hardware'));
  assert.ok(!rutas.corresponde('sismorresistente', 'Lenguajes de Programación'));
  assert.ok(!rutas.corresponde('a, de', 'Diseño'), 'claves muy cortas no cuentan');
});

test('CU-08 · datos de los dibujos: lista, número u objeto chico; nada más', () => {
  const b = (datos) => S.normalizarBloque({ tipo: 'diagrama', id: 'mec.nonio', datos }).datos;
  assert.strictEqual(b(12.35), 12.35);
  assert.deepStrictEqual(b([2, 2, 1, 'oro']), [2, 2, 1, 'oro']);
  assert.deepStrictEqual(b({ eje: 'p6', x: { y: 1 } }), { eje: 'p6' });
  assert.deepStrictEqual(b([['1861', 'Mendoza', 'texto']]), [['1861', 'Mendoza', 'texto']]);
  assert.strictEqual(b('<script>'), undefined);
  assert.strictEqual(b(Infinity), undefined);
});

test('CU-07 · el banco de dibujos: todo lo del catálogo dibuja SVG', () => {
  for (const c of B.CATALOGO) assert.match(B.dibujar(c.id, c.id === 'linea_tiempo' ? [['1', 'a', 'b']] : undefined), /^<svg/, c.id);
  for (const k of B.ESQUEMAS) { const q = B.esquema(k); assert.ok(q.etiquetas.length >= 4 && q.etiquetas.length <= 8, k); assert.match(q.svg, /<svg/); }
  assert.strictEqual(B.dibujar('constructor'), '');
});

test('CU-09 edición del docente y del alumno: nota y «Solo para el docente» (Ampliación 2 §5)', () => {
  const S2 = require('../../services/cuadernillo'), R2 = require('../../public/js/cuadernillo/render');
  const C = S2.normalizar({ materia: 'M', titulo: 'T', capitulos: [{ titulo: 'C', bloques: [
    { tipo: 'texto', texto: 'Para todos' }, { tipo: 'nota', texto: 'Tiempo estimado: 40 minutos' }, { tipo: 'texto', texto: 'Secreto del docente', oculto: true }] }] });
  assert.ok(C.capitulos[0].bloques.some(b => b.tipo === 'nota'), 'la nota pasa el contrato');
  const alumno = S2.paraAlumno(C);
  assert.deepStrictEqual(alumno.capitulos[0].bloques.map(b => b.texto), ['Para todos']);
  const hA = R2.piezasHTML(C, { clave: false }), hD = R2.piezasHTML(C, { clave: true });
  assert.ok(!/Tiempo estimado|Secreto del docente/.test(hA), 'la edición del alumno no los muestra');
  assert.ok(/Nota para el docente/.test(hD) && /Tiempo estimado/.test(hD) && /Secreto del docente/.test(hD), 'la del docente sí');
});

test('CU-10 versiones: comparar y sumar novedades de la biblioteca sin tocar lo del docente (§4)', () => {
  const V = require('../../services/cuadernilloVersiones');
  const lib0 = { titulo: 'L', capitulos: [{ id: 'c1', titulo: 'Uno', bloques: [{ id: 'b1', tipo: 'texto', texto: 'a' }, { id: 'b2', tipo: 'texto', texto: 'b' }] }] };
  const copia = { piezas: JSON.parse(JSON.stringify(lib0)), baseIds: V.idsDe(lib0) };
  copia.piezas.capitulos[0].bloques[0].texto = 'a (cambiado por el docente)';
  copia.piezas.capitulos[0].bloques.splice(1, 1);   // el docente borró b2
  const lib1 = JSON.parse(JSON.stringify(lib0));
  lib1.capitulos[0].bloques.splice(1, 0, { id: 'b9', tipo: 'texto', texto: 'nuevo en la biblioteca' });
  lib1.capitulos.push({ id: 'c2', titulo: 'Dos', bloques: [{ id: 'b5', tipo: 'texto', texto: 'capítulo nuevo' }] });
  const d = V.comparar(lib0, lib1);
  assert.strictEqual(d.total, 2); assert.deepStrictEqual(d.ids.agregados.sort(), ['b5', 'b9']);
  const nuevos = V.nuevosDeBiblioteca(copia, { piezas: lib1 });
  assert.deepStrictEqual(nuevos.map(n => n.bloque.id).sort(), ['b5', 'b9'], 'no vuelve a traer b2 (lo borró el docente)');
  const n = V.sumarDeBiblioteca(copia.piezas, { piezas: lib1 }, nuevos);
  assert.strictEqual(n, 2);
  assert.deepStrictEqual(copia.piezas.capitulos[0].bloques.map(b => b.id), ['b1', 'b9'], 'después del bloque que lo precede');
  assert.strictEqual(copia.piezas.capitulos[0].bloques[0].texto, 'a (cambiado por el docente)', 'lo del docente no se toca');
  assert.strictEqual(copia.piezas.capitulos[1].titulo, 'Dos');
});

test('CU-11 columnas, línea de tiempo y lista para tildar: se normalizan, se dibujan y la IA las conoce', () => {
  const col = S.normalizarBloque({ tipo: 'columnas', titulo: 'Roles', items: [{ titulo: 'Armador', texto: 'cables' }, { titulo: 'Programador', texto: 'código' }, { titulo: 'Piloto' }, { titulo: 'De más' }] });
  assert.strictEqual(col.items.length, 3);
  assert.strictEqual(S.normalizarBloque({ tipo: 'columnas', items: [{ titulo: 'sola' }] }), null);   // una sola no es columnas
  const lin = S.normalizarBloque({ tipo: 'linea', modo: 'raro', hitos: [{ fecha: '9:30', titulo: 'Inicio' }, { fecha: '11:00', titulo: 'Cierre' }] });
  assert.strictEqual(lin.modo, 'horizontal');
  const chk = S.normalizarBloque({ tipo: 'checklist', items: ['GND común', '', { texto: 'La profe revisó' }] });
  assert.deepStrictEqual(chk.items, ['GND común', 'La profe revisó']);
  const C = S.normalizar({ materia: 'Taller', titulo: 'T', capitulos: [{ titulo: 'Uno', bloques: [col, lin, chk, { ...lin, modo: 'vertical' }] }] });
  const html = R.piezasHTML(C, {});
  assert.match(html, /class="cols n3"/); assert.match(html, /class="linea horizontal" style="--n:2"/); assert.match(html, /class="linea vertical"/); assert.match(html, /class="ck"><span class="bx"><\/span>GND común/);
  assert.match(CI.SISTEMA, /columnas \{titulo, items/); assert.match(CI.SISTEMA, /linea \{titulo, modo/); assert.match(CI.SISTEMA, /checklist \{titulo, items/);
  // Encuadernar y logo llegan al documento.
  const doc = R.documento(C, { logo: 'data:image/jpeg;base64,AAA', encuadernar: true });
  assert.match(doc, /class="pl-revista encuadernar con-logo"/); assert.match(doc, /class="pt-logo"/);
});
