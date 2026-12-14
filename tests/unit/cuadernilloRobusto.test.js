// Cuadernillos que fallaban (14/12/2026): JSON roto por comillas, capítulos cortados, demoras de Kimi y
// el límite semanal de OpenCode Go que frenaba materias como si fueran errores.
const { test } = require('node:test');
const assert = require('node:assert');
const CL = require('../../services/armador/cliente');
const PIL = require('../../services/armador/piloto');

test('CR-01 · comillas sin escapar dentro de un texto', () => {
  const roto = '{"bloques":[{"tipo":"texto","texto":"El profe dijo "midan dos veces" y cortamos."},{"tipo":"texto","texto":"Listo"}]}';
  const j = CL.leerJson(roto);
  assert.ok(j && j.bloques.length === 2);
  assert.strictEqual(j.bloques[0].texto, 'El profe dijo "midan dos veces" y cortamos.');
  assert.deepStrictEqual(CL.leerJson('{"a":"x","b":["y","z"]}'), { a: 'x', b: ['y', 'z'] }, 'lo sano no cambia');
});

test('CR-02 · un capítulo cortado a la mitad rescata los bloques completos', () => {
  const cortado = '{"bloques":[{"tipo":"subtitulo","texto":"1. Fuerzas"},{"tipo":"texto","texto":"Una viga {apoyada} [simple]."},{"tipo":"actividad","titulo":"A","ejercicios":[{"tipo":"vf","items":[{"afirmacion":"x","respuesta":true}]}]},{"tipo":"texto","texto":"Esto se cor';
  const j = CL.leerJson(cortado);
  assert.ok(j && j.rescatado);
  assert.deepStrictEqual(j.bloques.map(b => b.tipo), ['subtitulo', 'texto', 'actividad']);
  assert.strictEqual(CL.leerJson('{"capitulos":[{"titulo":"a"'), null, 'solo para bloques');
});

test('CR-03 · la espera crece con el largo pedido (24 000 tokens → 10 min; piso 3, techo 15)', () => {
  assert.match(require('fs').readFileSync(require.resolve('../../services/armador/cliente'), 'utf8'), /timeoutMs = Math\.min\(900000, Math\.max\(180000, Math\.round\(maxTokens \* 25\)\)\)/);
});

test('CR-04 · límite de uso de OpenCode Go: se pausa hasta que se renueva, sin frenar la materia', () => {
  const ahora = new Date('2026-12-13T05:47:00Z');
  const h = PIL.hastaQueRenueve('Se terminó el límite de uso de OpenCode Go de la semana (se renueva en 18h 13m).', ahora);
  assert.strictEqual(Math.round((h - ahora) / 60000), 18 * 60 + 13 + 5);
  assert.strictEqual(Math.round((PIL.hastaQueRenueve('límite de uso', ahora) - ahora) / 60000), 60);
  const src = require('fs').readFileSync(require.resolve('../../services/armador/piloto'), 'utf8');
  assert.match(src, /if \(\/límite de uso\/i\.test\(msg\)\) \{[\s\S]{0,300}return true;/);
  assert.match(src, /it\.estado === 'frenada' && !it\.reintentoAuto/);
});
