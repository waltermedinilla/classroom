// Armador IA (specs/armador-ia.spec.md): cifrado de claves, cliente de la IA, imágenes del banco.
const { test } = require('node:test');
const assert = require('node:assert');
const { cifrar, descifrar } = require('../../services/armador/cifrado');
const CL = require('../../services/armador/cliente');
const T = require('../../services/armador/tareas');
const S = require('../../services/cuadernillo');

test('AR-01 la clave se cifra (no queda en claro) y se descifra; con otra llave no sirve', () => {
  const k = 'sk-prueba-1234567890abcdef';
  const c = cifrar(k);
  assert.ok(!c.includes(k) && c !== cifrar(k), 'cifrado distinto cada vez y sin la clave en claro');
  assert.strictEqual(descifrar(c), k);
  const antes = process.env.ARMADOR_CLAVE;
  process.env.ARMADOR_CLAVE = 'otra-llave-distinta';
  try { assert.strictEqual(descifrar(c), ''); } finally { if (antes === undefined) delete process.env.ARMADOR_CLAVE; else process.env.ARMADOR_CLAVE = antes; }
  assert.strictEqual(descifrar(''), '');
  assert.strictEqual(descifrar('basura'), '');
});

test('AR-02 leerJson tolera ``` y texto alrededor; costoDe por millón de tokens', () => {
  assert.deepStrictEqual(CL.leerJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepStrictEqual(CL.leerJson('Acá va: {"b":[1,2]} listo'), { b: [1, 2] });
  assert.strictEqual(CL.leerJson('nada'), null);
  assert.strictEqual(CL.costoDe({ entrada: 1e6, salida: 5e5 }, { entrada: 0.27, salida: 1.1 }), 0.82);
  assert.strictEqual(CL.costoDe({ entrada: 1000, salida: 1000 }, {}), 0);
});

test('AR-03 detecta modelos de visión y arma el mensaje de imagen', () => {
  ['gpt-4o-mini', 'gemini-2.0-flash', 'qwen2.5-vl-72b', 'claude-sonnet-4-5'].forEach(m => assert.ok(CL.PARECE_VISION.test(m), m));
  ['deepseek-chat', 'deepseek-reasoner'].forEach(m => assert.ok(!CL.PARECE_VISION.test(m), m));
  const im = CL.imagen(Buffer.from([0xff, 0xd8, 0xff]), 'image/jpeg');
  assert.strictEqual(im.type, 'image_url');
  assert.match(im.image_url.url, /^data:image\/jpeg;base64,/);
});

test('AR-04 chat: manda modelo, JSON y clave; cuenta tokens; avisa errores del proveedor', async () => {
  const con = { baseUrl: 'https://x.test/v1/', claveCifrada: cifrar('sk-abcdefghijklmnop'), jsonNativo: true };
  let visto;
  const ok = async (url, o) => { visto = { url, o }; return { ok: true, json: async () => ({ choices: [{ message: { content: '{"listo":true}' } }], usage: { prompt_tokens: 2e6, completion_tokens: 1e6 } }) }; };
  const r = await CL.chat(con, 'deepseek-chat', [{ role: 'user', content: 'hola' }], { fetchImpl: ok, precios: { entrada: 0.5, salida: 1 } });
  assert.deepStrictEqual(r.json, { listo: true });
  assert.strictEqual(visto.url, 'https://x.test/v1/chat/completions');
  assert.strictEqual(visto.o.headers.Authorization, 'Bearer sk-abcdefghijklmnop');
  const b = JSON.parse(visto.o.body);
  assert.strictEqual(b.model, 'deepseek-chat'); assert.deepStrictEqual(b.response_format, { type: 'json_object' });
  assert.strictEqual(r.uso.costo, 2);
  const mal = async () => ({ ok: false, status: 401, json: async () => ({ error: { message: 'invalid key' } }) });
  const e = await CL.chat(con, 'm', [], { fetchImpl: mal });
  assert.ok(!e.ok && /401/.test(e.error) && /invalid key/.test(e.error));
  const sin = await CL.chat({ ...con, claveCifrada: '' }, 'm', [], { fetchImpl: ok });
  assert.ok(!sin.ok && /clave/.test(sin.error));
});

test('AR-05 el cuadernillo acepta imágenes del banco y rechaza otras rutas', () => {
  const C = S.normalizar({ materia: 'M', titulo: 'T', capitulos: [{ titulo: 'C', bloques: [
    { tipo: 'imagen', url: '/archivos/banco/0f8d2c1e-1a2b-4c3d-9e8f-001122334455.webp', ancho: 800, alto: 600 },
    { tipo: 'imagen', url: '/archivos/banco/../../etc/passwd.webp' },
    { tipo: 'imagen', url: 'https://otro.sitio/foto.png' },
    { tipo: 'imagen', url: '/archivos/armador/fuentes/libro.pdf' },
  ] }] });
  const urls = C.capitulos[0].bloques.filter(b => b.tipo === 'imagen').map(b => b.url);
  assert.deepStrictEqual(urls, ['/archivos/banco/0f8d2c1e-1a2b-4c3d-9e8f-001122334455.webp']);
});

test('AR-06 la IA pide imágenes del banco por ID: solo entran las que existen', async () => {
  const id = 'a'.repeat(24);
  const ctx = { modelos: { BancoImagen: { find: (q) => ({ select: () => ({ lean: async () => (q._id.$in.includes(id) ? [{ _id: id, url: '/archivos/banco/x.webp', ancho: 10, alto: 10, titulo: 'Calibre' }] : []) }) }) } } };
  const r = await T.conImagenesDelBanco(ctx, [{ tipo: 'texto', texto: 'a' }, { tipo: 'imagen', banco: id }, { tipo: 'imagen', banco: 'b'.repeat(24) }, { tipo: 'imagen', banco: 'no-es-id' }]);
  assert.deepStrictEqual(r.map(b => b.tipo), ['texto', 'imagen']);
  assert.strictEqual(r[1].url, '/archivos/banco/x.webp');
  assert.strictEqual(r[1].epigrafe, 'Calibre');
});

test('AR-07 traer modelos: usa las modalidades del proveedor para marcar visión (OpenCode Go)', async () => {
  const con = { proveedor: 'opencode_go', baseUrl: CL.PROVEEDORES.opencode_go.baseUrl, claveCifrada: cifrar('sk-abcdefghijklmnop') };
  let pedida;
  const f = async (url) => { pedida = url; return { ok: true, json: async () => ({ data: [
    { id: 'deepseek-v4.1-flash', modalities: { input: ['text', 'image'] } }, { id: 'deepseek-v4-pro', modalities: { input: ['text'] } }, { id: 'gpt-6-luna' } ] }) }; };
  const r = await CL.listarModelos(con, { fetchImpl: f });
  assert.strictEqual(pedida, 'https://opencode.ai/inference/go/v1/models');
  assert.deepStrictEqual(r.modelos, [{ id: 'deepseek-v4-pro', vision: false }, { id: 'deepseek-v4.1-flash', vision: true }, { id: 'gpt-6-luna', vision: true }]);
});

test('AR-08 piloto: horario en hora de Mendoza, también cruzando la medianoche, y días', () => {
  const PIL = require('../../services/armador/piloto');
  const a23 = new Date('2026-12-06T02:00:00Z');   // sábado 23:00 en Mendoza
  const a10 = new Date('2026-12-06T13:00:00Z');   // domingo 10:00
  assert.deepStrictEqual(PIL.ahoraEscuela(a23), { hora: 23, dia: 6 });
  const noche = { horaDesde: 22, horaHasta: 7, dias: [] };
  assert.ok(PIL.enHorario(noche, a23)); assert.ok(!PIL.enHorario(noche, a10));
  assert.ok(PIL.enHorario({ horaDesde: 0, horaHasta: 0, dias: [] }, a10), 'desde = hasta: todo el día');
  assert.ok(!PIL.enHorario({ horaDesde: 0, horaHasta: 0, dias: [1, 2, 3, 4, 5] }, a10), 'domingo no está en los días');
  assert.ok(PIL.enHorario({ horaDesde: 8, horaHasta: 12, dias: [0] }, a10));
});

test('AR-09 OpenCode Go: el chat manda x-opencode-session (el del trabajo, o uno nuevo); los demás no', async () => {
  const pedidos = [];
  const fetchImpl = async (url, o) => { pedidos.push(o.headers); return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"ok":true}' } }], usage: {} }), text: async () => '{}' }; };
  const go = { proveedor: 'opencode_go', baseUrl: 'https://x/v1', claveCifrada: cifrar('k-go') };
  await CL.chat(go, 'm', [{ role: 'user', content: 'hola' }], { sesion: 'trabajo-123', fetchImpl });
  assert.strictEqual(pedidos[0]['x-opencode-session'], 'trabajo-123');
  await CL.chat(go, 'm', [{ role: 'user', content: 'hola' }], { fetchImpl });
  assert.match(pedidos[1]['x-opencode-session'], /^[0-9a-f-]{36}$/);
  await CL.chat({ ...go, proveedor: 'deepseek' }, 'm', [{ role: 'user', content: 'hola' }], { sesion: 'x', fetchImpl });
  assert.ok(!('x-opencode-session' in pedidos[2]));
});

test('AR-10 modelo que exige permitir entrenamiento: mensaje claro, sin sugerir habilitarlo', async () => {
  const cuerpo = JSON.stringify({ type: 'error', error: { type: 'Account.TrainingNotAllowed', message: 'Every provider serving this model trains on request data.' } });
  const fetchImpl = async () => ({ ok: false, status: 400, text: async () => cuerpo, json: async () => JSON.parse(cuerpo) });
  const r = await CL.chat({ proveedor: 'opencode_go', baseUrl: 'https://x/v1', claveCifrada: cifrar('k') }, 'beam-contributor', [{ role: 'user', content: 'x' }], { fetchImpl });
  assert.ok(!r.ok);
  assert.match(r.error, /^beam-contributor: .*Elegí otro modelo\.$/);
});

test('AR-11 modelos que razonan y regiones: <think> antes del JSON, respuesta vacía por falta de tokens, región no habilitada', async () => {
  assert.deepStrictEqual(CL.leerJson('<think>quizás {"no": 1}</think>\n{"ok": true}'), { ok: true });
  const resp = (content, finish) => async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content }, finish_reason: finish }], usage: {} }) });
  const c = { proveedor: 'opencode_go', baseUrl: 'https://x/v1', claveCifrada: cifrar('k') };
  let r = await CL.chat(c, 'm', [{ role: 'user', content: 'x' }], { fetchImpl: resp('', 'length') });
  assert.match(r.error, /subí el máximo de tokens/);
  r = await CL.chat(c, 'm', [{ role: 'user', content: 'x' }], { fetchImpl: resp('Claro, acá va', 'stop') });
  assert.match(r.error, /Empezó así: «Claro, acá va»/);
  const cuerpo = JSON.stringify({ error: { message: 'This OpenCode Go model is hosted outside Europe and the United States. Select Global at https://opencode.ai/console/x/settings/privacy#regions to use it.' } });
  r = await CL.chat(c, 'kimi', [{ role: 'user', content: 'x' }], { fetchImpl: async () => ({ ok: false, status: 400, text: async () => cuerpo }) });
  assert.match(r.error, /^kimi: está alojado fuera de Europa y Estados Unidos/);
});

test('AR-12 JSON con deslices chicos se lee; uno cortado por el máximo de tokens lo dice', async () => {
  assert.deepStrictEqual(CL.leerJson('{"titulo": "Del tablero\nal plano", "temas": ["a", "b",],}'), { titulo: 'Del tablero\nal plano', temas: ['a', 'b'] });
  assert.deepStrictEqual(CL.leerJson('{"t": "coma, dentro ,]"}'), { t: 'coma, dentro ,]' });
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{ "titulo": "Del tablero al plano digital", "subtitulo": "Dibujo' }, finish_reason: 'length' }], usage: {} }) });
  const r = await CL.chat({ proveedor: 'deepseek', baseUrl: 'https://x/v1', claveCifrada: cifrar('k') }, 'deepseek-v4-pro', [{ role: 'user', content: 'x' }], { maxTokens: 2500, fetchImpl });
  assert.ok(!r.ok && r.cortado);
  assert.match(r.error, /se cortó: llegó al máximo de 2500 tokens/);
  assert.match(r.texto, /^\{ "titulo"/);
});

test('AR-13 temario: normalizar junta ejes repetidos y numera; repartir no deja temas afuera', () => {
  const TM = require('../../services/armador/temario');
  const ejes = TM.normalizar([
    { nombre: 'Eje 1: Normas del dibujo', temas: ['Formatos y rótulos', 'Escalas', 'escalas'] },
    { nombre: 'Representación', temas: ['Vistas', 'Cortes'] },
    { nombre: 'Normas del dibujo', temas: ['Tipos de líneas'] },   // continúa el eje 1 desde otra parte del DCP
    { nombre: 'Vacío', temas: [] },
  ]);
  assert.deepStrictEqual(ejes.map(e => [e.codigo, e.temas.map(x => x.codigo + ' ' + x.texto)]), [
    ['1', ['1.1 Formatos y rótulos', '1.2 Escalas', '1.3 Tipos de líneas']],
    ['2', ['2.1 Vistas', '2.2 Cortes']],
  ]);
  const tem = { ejes };
  const { asign, sueltos } = TM.repartir(tem, [{ codigos: ['1.1', '1.2', '9.9'] }, { codigos: ['2.1', '1.1'] }]);
  assert.deepStrictEqual(sueltos, ['1.3', '2.2']);
  assert.deepStrictEqual(asign, [['1.1', '1.2', '1.3'], ['2.1', '2.2']]);   // cada suelto va al capítulo de su eje
  assert.match(TM.texto(tem), /^1\. Normas del dibujo\n  1\.1 Formatos y rótulos/);
});

test('AR-14 temario: el DCP largo se corta en partes sin partir párrafos', () => {
  const TM = require('../../services/armador/temario');
  const par = 'x'.repeat(4000);
  const p = TM.partes([par, par, par, par].join('\n\n'));
  assert.strictEqual(p.length, 2);
  assert.ok(p.every(x => x.length <= 9000));
  assert.strictEqual(TM.hashDe('a  b\n c'), TM.hashDe('a b c'));
});

test('AR-15 un 400 a un pedido con imágenes dice que el modelo probablemente no ve imágenes', async () => {
  const fetchImpl = async () => ({ ok: false, status: 400, text: async () => JSON.stringify({ error: { message: 'Upstream request failed: [invalid_request] the request is invalid' } }) });
  const r = await CL.chat({ proveedor: 'opencode_go', baseUrl: 'https://x/v1', claveCifrada: cifrar('k') }, 'glm-5.3', [{ role: 'user', content: [{ type: 'text', text: 'x' }, CL.imagen(Buffer.from('x'), 'image/png')] }], { fetchImpl });
  assert.match(r.error, /^glm-5\.3 rechazó el pedido con imágenes .*👁/);
});

test('AR-16 libros: nombre limpio, mismo libro en otro archivo y rangos de páginas ya procesadas', () => {
  const FU = require('../../services/armador/fuentes');
  assert.strictEqual(FU.limpiarNombre('Elementos de Máquinas (Sarkis Melconian) (z-library.sk, 1lib.sk, z-lib.sk).pdf'), 'Elementos de Máquinas (Sarkis Melconian)');
  assert.strictEqual(FU.limpiarNombre('apunte_torneria.docx'), 'apunte torneria');
  assert.ok(FU.parecido({ nombre: 'Elementos de Máquinas (Melconian)', paginas: 363 }, { nombre: 'Elementos de máquinas', paginas: 380 }));
  assert.ok(!FU.parecido({ nombre: 'Elementos de Máquinas', paginas: 363 }, { nombre: 'Elementos de Máquinas', paginas: 120 }));   // otro tamaño: otro libro
  assert.ok(!FU.parecido({ nombre: 'Teoría de máquinas y mecanismos', paginas: 600 }, { nombre: 'Elementos de máquinas', paginas: 600 }));
  assert.strictEqual(FU.rangosTexto(FU.unirRangos([[1, 60], [61, 120], [200, 240], [100, 130]])), '1–130, 200–240');
});
