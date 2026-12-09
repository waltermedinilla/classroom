// Modelos recomendados de OpenCode Go (config/armadorRecomendados.js).
const { test } = require('node:test');
const assert = require('node:assert');
const R = require('../../config/armadorRecomendados');
const T = require('../../models/ArmadorTarea');

test('MR-01 · hay recomendación para cada tipo de tarea, con precio', () => {
  for (const tipo of T.TIPOS) { assert.ok(R.RECOMENDADOS[tipo], tipo); R.RECOMENDADOS[tipo].modelos.forEach(m => assert.ok(R.PRECIOS[m], m + ' sin precio')); }
});

test('MR-02 · sin modelos que guardan datos, exigen región Global o no van por /chat/completions', () => {
  const todos = Object.values(R.RECOMENDADOS).flatMap(r => r.modelos);
  for (const m of todos) assert.doesNotMatch(m, /deepseek|longcat|contributor|free|gpt|claude|gemini|grok|qwen3\.8|qwen4|minimax-m3$/);
});

test('MR-03 · usa el primero que la cuenta tenga y avisa si cayó al siguiente', () => {
  const p = R.plan(['glm-5.4', 'hy4', 'glm-5.3-flash']);
  assert.strictEqual(p.cuadernillo.modelo, 'glm-5.4'); assert.match(p.cuadernillo.porque, /kimi-k3\.1-pro no está habilitado/);
  assert.strictEqual(p.control_dcp.modelo, 'hy4'); assert.doesNotMatch(p.control_dcp.porque, /no está habilitado/);
  assert.strictEqual(R.plan([]).cuadernillo.modelo, 'kimi-k3.1-pro', 'si no se pudo consultar la cuenta, el preferido');
  assert.strictEqual(R.plan(['otro']).capturas.modelo, null);
  assert.ok(R.RECOMENDADOS.capturas.vision && R.RECOMENDADOS.imagenes.vision);
});
