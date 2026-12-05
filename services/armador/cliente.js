// Armador IA: cliente para cualquier API compatible con OpenAI (/chat/completions y /models).
// Sirve para texto y para visión (imágenes en base64 dentro del mensaje).
const { descifrar } = require('./cifrado');

const PROVEEDORES = {
  deepseek: { nombre: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', jsonNativo: true },
  openai:   { nombre: 'OpenAI', baseUrl: 'https://api.openai.com/v1', jsonNativo: true },
  claude:   { nombre: 'Claude (Anthropic)', baseUrl: 'https://api.anthropic.com/v1', jsonNativo: false },
  gemini:   { nombre: 'Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', jsonNativo: true },
  otro:     { nombre: 'Otro compatible', baseUrl: '', jsonNativo: false },
};
// Modelos que suelen aceptar imágenes (se puede corregir a mano en la pantalla).
const PARECE_VISION = /gpt-4o|gpt-4\.1|gpt-5|o3|o4|vision|gemini|claude|pixtral|llava|qwen.*vl|-vl\b|grok-2-vision/i;

const base = (c) => String(c.baseUrl || '').replace(/\/+$/, '');
const clave = (c) => descifrar(c.claveCifrada);

// Saca el primer objeto JSON de una respuesta (con o sin ``` alrededor).
function leerJson(txt) {
  const s = String(txt || '').replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(s); } catch (e) { /* sigue */ }
  const i = s.indexOf('{'), j = s.lastIndexOf('}');
  if (i >= 0 && j > i) { try { return JSON.parse(s.slice(i, j + 1)); } catch (e) { /* nada */ } }
  return null;
}

const costoDe = (uso, precios = {}) => Math.round(((uso.entrada * (precios.entrada || 0) + uso.salida * (precios.salida || 0)) / 1e6) * 1e6) / 1e6;

// messages: [{ role, content }] donde content puede ser texto o [{type:'text'}, {type:'image_url'}].
async function chat(conexion, modelo, messages, { json = true, maxTokens = 4000, temperature = 0.5, timeoutMs = 180000, precios = {}, fetchImpl = global.fetch } = {}) {
  const k = clave(conexion);
  if (!k) return { ok: false, error: 'La conexión no tiene clave (o hay que volver a cargarla).' };
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const cuerpo = { model: modelo, messages, temperature, max_tokens: maxTokens };
    if (json && conexion.jsonNativo) cuerpo.response_format = { type: 'json_object' };
    const r = await fetchImpl(`${base(conexion)}/chat/completions`, {
      method: 'POST', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${k}` },
      body: JSON.stringify(cuerpo),
    });
    if (!r.ok) {
      let det = ''; try { const e = await r.json(); det = (e.error && (e.error.message || e.error)) || ''; } catch (e) { /* nada */ }
      return { ok: false, error: `El proveedor contestó ${r.status}${det ? ': ' + String(det).slice(0, 200) : ''}` };
    }
    const data = await r.json();
    const u = data.usage || {};
    const uso = { entrada: u.prompt_tokens || u.input_tokens || 0, salida: u.completion_tokens || u.output_tokens || 0 };
    uso.costo = costoDe(uso, precios);
    const txt = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
    const contenido = Array.isArray(txt) ? txt.map(p => p.text || '').join('') : String(txt);
    if (!json) return { ok: true, texto: contenido, uso };
    const j = leerJson(contenido);
    return j ? { ok: true, json: j, uso } : { ok: false, error: 'La IA no devolvió un JSON válido.', uso, texto: contenido.slice(0, 500) };
  } catch (e) {
    return { ok: false, error: e.name === 'AbortError' ? 'La IA tardó demasiado.' : 'No se pudo conectar con el proveedor: ' + e.message };
  } finally { clearTimeout(t); }
}

async function listarModelos(conexion, { fetchImpl = global.fetch } = {}) {
  const k = clave(conexion);
  if (!k) return { ok: false, error: 'Falta la clave.' };
  try {
    const r = await fetchImpl(`${base(conexion)}/models`, { headers: { Authorization: `Bearer ${k}`, 'x-api-key': k, 'anthropic-version': '2023-06-01' } });
    if (!r.ok) return { ok: false, error: `El proveedor contestó ${r.status}` };
    const d = await r.json();
    const ids = (d.data || d.models || []).map(m => String(m.id || m.name || '').replace(/^models\//, '')).filter(Boolean);
    return { ok: true, modelos: [...new Set(ids)].sort().map(id => ({ id, vision: PARECE_VISION.test(id) })) };
  } catch (e) { return { ok: false, error: 'No se pudo conectar: ' + e.message }; }
}

const imagen = (buf, mime = 'image/jpeg') => ({ type: 'image_url', image_url: { url: `data:${mime};base64,${Buffer.from(buf).toString('base64')}` } });

module.exports = { PROVEEDORES, PARECE_VISION, chat, listarModelos, leerJson, costoDe, imagen };
