// Cuadernillos con el material del profe (specs/cuadernillo-fuentes.spec.md, fase C1).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const MD = require('../../services/armador/materialDocente');
const S = require('../../services/cuadernillo');
const R = require('../../public/js/cuadernillo/render');
const { conImagenesDelBanco } = require('../../services/armador/tareas');

test('CF-01 · qué adjuntos se pueden procesar como libro', () => {
  assert.strictEqual(MD.clase('TP 3.pdf', ''), 'pdf');
  assert.strictEqual(MD.clase('Guía.DOCX', ''), 'office');
  assert.strictEqual(MD.clase('clase.pptx', ''), 'office');
  assert.strictEqual(MD.clase('pizarrón.jpg', ''), 'imagen');
  assert.strictEqual(MD.clase('notas.xlsx', ''), null, 'una planilla no se recorta');
  assert.strictEqual(MD.clase('video.mp4', 'video/mp4'), null);
});

test('CF-02 · el curso se reconoce por el nombre de la materia del plan', () => {
  const id = 'construcciones:diseno-sismorresistente';
  assert.ok(MD.cursoEsDeMateria('Diseño Sismorresistente 6.° 1.ª', id), 'con tildes y división');
  assert.ok(MD.cursoEsDeMateria('DISEÑO SISMORRESISTENTE', id));
  assert.ok(!MD.cursoEsDeMateria('Matemática 3.° 1.ª', id));
  assert.ok(!MD.cursoEsDeMateria('Diseño', id), 'un nombre muy corto no alcanza');
  assert.ok(!MD.cursoEsDeMateria('Diseño Sismorresistente', 'no:existe'));
});

test('CF-03 · la evaluación de la IA se normaliza (sirve / descartado)', () => {
  const a = MD.normalizarEvaluacion({ sirve: true, motivo: 'Ejercicios del tema 2', codigos: ['2.1', '2.2'], calidad: 4 });
  assert.strictEqual(a.estado, 'util'); assert.deepStrictEqual(a.codigos, ['2.1', '2.2']); assert.strictEqual(a.calidad, 4);
  assert.strictEqual(MD.normalizarEvaluacion({ sirve: false }).estado, 'descartado');
  assert.strictEqual(MD.normalizarEvaluacion({ sirve: true, calidad: 1 }).estado, 'descartado', 'calidad 1 no entra');
  assert.strictEqual(MD.normalizarEvaluacion(null).estado, 'descartado', 'sin respuesta: no se recorta');
  assert.strictEqual(MD.normalizarEvaluacion({ sirve: true, calidad: 99 }).calidad, 5);
});

test('CF-04 · bloque recorte: solo imágenes del banco, con título por defecto y cita', () => {
  const ok = S.normalizarBloque({ tipo: 'recorte', url: '/archivos/banco/abc123.webp', cita: 'TP 3 · Prof. Medina · pág. 2', consigna: 'Resolvé.' });
  assert.ok(ok); assert.strictEqual(ok.titulo, 'Del material de tu profe'); assert.strictEqual(ok.cita, 'TP 3 · Prof. Medina · pág. 2');
  assert.strictEqual(S.normalizarBloque({ tipo: 'recorte', url: '/uploads/entrega-de-alumno.jpg' }), null, 'nunca una ruta fuera del banco');
  assert.strictEqual(S.normalizarBloque({ tipo: 'recorte', url: '/archivos/banco/../../x.png' }), null);
});

test('CF-05 · el recorte se dibuja con tijera, consigna y cita, escapando el texto', () => {
  const html = R.piezasHTML({ materia: 'M', titulo: 'T', capitulos: [{ id: 'c1', titulo: 'Cap', bloques: [{ id: 'b0000000001', tipo: 'recorte', url: '/archivos/banco/a.webp', titulo: 'Del material de tu profe', consigna: 'Resolvé <b>', cita: 'TP <3>' }] }], cierre: {} }, {});
  assert.match(html, /class="recorte"/); assert.match(html, /✂/); assert.match(html, /TP &lt;3&gt;/); assert.doesNotMatch(html, /<b>/);
});

test('CF-06 · del banco: recorte del profe con cita armada; de un libro, queda imagen común', async () => {
  const docs = { a1a1a1a1a1a1a1a1a1a1a1a1: { _id: 'a1a1a1a1a1a1a1a1a1a1a1a1', url: '/archivos/banco/p.webp', ancho: 800, alto: 400, titulo: 'Ejercicio 4', origen: 'docente', autor: 'Medina', fuente: { nombre: 'TP 3', pagina: 2 } },
    b2b2b2b2b2b2b2b2b2b2b2b2: { _id: 'b2b2b2b2b2b2b2b2b2b2b2b2', url: '/archivos/banco/l.webp', ancho: 600, alto: 300, titulo: 'Figura', origen: 'libro', fuente: { nombre: 'Libro', pagina: 9 } } };
  const ctx = { modelos: { BancoImagen: { find: () => ({ select: () => ({ lean: async () => Object.values(docs) }) }) } } };
  const r = await conImagenesDelBanco(ctx, [{ tipo: 'recorte', banco: 'a1a1a1a1a1a1a1a1a1a1a1a1', consigna: 'Resolvé el a)' }, { tipo: 'recorte', banco: 'b2b2b2b2b2b2b2b2b2b2b2b2' }, { tipo: 'recorte', banco: 'c3c3c3c3c3c3c3c3c3c3c3c3' }]);
  assert.strictEqual(r.length, 2, 'un ID que no existe se descarta');
  assert.strictEqual(r[0].tipo, 'recorte'); assert.strictEqual(r[0].cita, 'TP 3 · Prof. Medina · pág. 2'); assert.strictEqual(r[0].consigna, 'Resolvé el a)');
  assert.strictEqual(r[1].tipo, 'imagen', 'lo de un libro no se presenta como material del profe');
});

test('CF-07 · la cola no toma un trabajo que espera a otro, y al terminar se libera', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../services/armador/cola.js'), 'utf8');
  assert.match(src, /estado: 'cola', cancelar: false, \$or: \[\{ espera: \{ \$exists: false \} \}, \{ espera: \{ \$size: 0 \} \}\]/);
  assert.match(src, /\$pull: \{ espera: trabajo\._id \}/);
  assert.match(src, /Esperas colgadas/, 'huérfanos limpia las esperas de trabajos que ya no existen');
});

test('CF-08 · privacidad: solo adjuntos de actividades; el material del profe no sale a otras escuelas', () => {
  const md = fs.readFileSync(path.join(__dirname, '../../services/armador/materialDocente.js'), 'utf8');
  assert.doesNotMatch(md, /Submission|Entrega/, 'nunca lee entregas de alumnos');
  assert.match(md, /permitidos\.get\(url\)/, 'traer solo acepta URLs de la lista de adjuntos de la materia');
  const cu = fs.readFileSync(path.join(__dirname, '../../routes/cuadernillos.js'), 'utf8');
  assert.match(cu, /filtro\.origen = \{ \$ne: 'docente' \}/, 'el buscador del editor no ofrece recortes de profes');
  const ta = fs.readFileSync(path.join(__dirname, '../../services/armador/tareas.js'), 'utf8');
  assert.match(ta, /\$text: \{ \$search: consulta \}, origen: \{ \$ne: 'docente' \}/, 'como «libro» general no entra el material de un profe');
});
