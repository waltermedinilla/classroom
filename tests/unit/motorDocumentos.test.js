// Motor de documentos (specs/motor-documentos.spec.md).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const M = require('../../services/motor/limpiar');
const motor = require('../../services/motor');
const E = require('../../services/motor/extraer');

test('MD-01 · limpiar: saca encabezados repetidos y números de página, une cortes y marca títulos', () => {
  const p = ['ESCUELA 4118\nEJE 1: Variables\nTipos de datos y varia-\nbles en Python.\n1',
    'ESCUELA 4118\nEje 2: Condicionales\n• if y else\n2', 'ESCUELA 4118\nCRITERIOS DE EVALUACIÓN\nEntrega en tiempo.\n3'];
  const md = M.limpiar(p);
  assert.ok(!/ESCUELA 4118/.test(md), 'encabezado repetido fuera');
  assert.ok(!/^\d$/m.test(md), 'números de página fuera');
  assert.match(md, /## EJE 1: Variables\nTipos de datos y variables en Python\./);
  assert.match(md, /- if y else/);
  const s = M.secciones(md);
  assert.deepStrictEqual(s.map(x => x.titulo), ['EJE 1: Variables', 'Eje 2: Condicionales', 'CRITERIOS DE EVALUACIÓN']);
  assert.ok(M.estimarTokens(md) < M.estimarTokens(p.join('\n')), 'menos tokens que el bruto');
});

test('MD-02 · secciones enormes se parten; relevantes elige por palabras clave', () => {
  const largo = '## Eje 3: Diccionarios\n' + Array.from({ length: 60 }, (_, i) => `Párrafo ${i} sobre claves y valores en diccionarios de Python, recorrido y ordenamiento.`).join('\n\n');
  const s = M.secciones(largo, { maxTokens: 300 });
  assert.ok(s.length > 3 && s.every(x => x.tokens <= 330));
  const r = M.relevantes([{ titulo: 'Archivos', texto: 'leer y escribir', tokens: 5 }, ...s], 'diccionarios', { max: 2 });
  assert.strictEqual(r.length, 2);
  assert.ok(r.every(x => /Diccionarios/.test(x.titulo)));
  assert.deepStrictEqual(M.relevantes(s, 'de la'), []);
});

test('MD-03 · calidad: poco texto o basura = pobre (pasa al OCR del proveedor)', () => {
  assert.strictEqual(M.calidad('a', 3).pobre, true);
  assert.strictEqual(M.calidad('Los alumnos escriben un programa en Python que usa variables y condicionales. '.repeat(10), 1).pobre, false);
  assert.strictEqual(M.calidad('xqzt brrkk ttvv hhjj kkll mmnn pprr ssxx '.repeat(20), 1).pobre, true);
});

test('MD-04 · rutaDe: solo archivos dentro de public/archivos (sin "../")', () => {
  assert.strictEqual(motor.rutaDe('/archivos/../../server.js'), null);
  assert.strictEqual(motor.rutaDe('/etc/passwd'), null);
  assert.strictEqual(motor.rutaDe('https://x.com/a.pdf'), null);
  assert.strictEqual(E.tipoDe('programa.PDF'), 'pdf');
  assert.strictEqual(E.tipoDe('guia.docx'), 'office');
  assert.strictEqual(E.tipoDe('notas.xlsx'), 'planilla');
  assert.strictEqual(E.tipoDe('foto.jpg'), 'imagen');
  assert.strictEqual(E.tipoDe('video.mp4'), null);
});

const hay = (b) => { try { execFileSync('which', [b]); return true; } catch { return false; } };
test('MD-05 · extraer un PDF real con texto (si está pdftotext)', { skip: !hay('pdftotext') || !hay('soffice') }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'md5-'));
  fs.writeFileSync(path.join(dir, 'programa.txt'), 'PROGRAMA 2026\n\nEJE 1: Variables\nTipos de datos.\n\nEJE 2: Diccionarios\nClaves y valores.\n');
  execFileSync('soffice', ['--headless', '--convert-to', 'pdf', '--outdir', dir, path.join(dir, 'programa.txt')], { timeout: 90000 });
  const r = await E.extraer(path.join(dir, 'programa.pdf'));
  assert.strictEqual(r.metodo, 'pdftotext');
  assert.match(r.paginas.join('\n'), /Diccionarios/);
  fs.rmSync(dir, { recursive: true, force: true });
});
