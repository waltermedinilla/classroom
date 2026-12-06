// Armador IA: cliente para cualquier API compatible con OpenAI (/chat/completions y /models).
// Sirve para texto y para visión (imágenes en base64 dentro del mensaje).
const { descifrar } = require('./cifrado');

const PROVEEDORES = {
  deepseek: { nombre: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', jsonNativo: true,
    nota: 'Para texto: deepseek-v4-flash. Para imágenes y capturas: deepseek-v4-flash-vision-exp (experimental, mismo precio).' },
  openai:   { nombre: 'OpenAI', baseUrl: 'https://api.openai.com/v1', jsonNativo: true },
  claude:   { nombre: 'Claude (Anthropic)', baseUrl: 'https://api.anthropic.com/v1', jsonNativo: false },
  gemini:   { nombre: 'Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', jsonNativo: true },
  // OpenCode Zen (pago por uso) y Go (suscripción): https://opencode.ai/docs/zen. Solo sirven los modelos
  // que OpenCode atiende por /chat/completions (DeepSeek, GLM, Kimi, Qwen, MiniMax, Big Pickle…); los
  // GPT, Claude y Gemini de Zen usan otras rutas: para esos, conviene la conexión directa del proveedor.
  opencode:    { nombre: 'OpenCode Zen', baseUrl: 'https://opencode.ai/zen/v1', jsonNativo: false,
    nota: 'Usá modelos como deepseek-v4-flash, glm-5, kimi-k2.6 o qwen. Los GPT, Claude y Gemini de Zen no funcionan por esta vía. Los modelos «free» suelen rechazar pedidos que no vienen de la app de OpenCode.' },
  // Go (US$ 10/mes): los modelos «chat-completions» van por /inference/go/openai/v1; la lista con
  // modalidades está en /inference/go/v1/models (https://opencode.ai/docs/go).
  opencode_go: { nombre: 'OpenCode Go (suscripción)', baseUrl: 'https://opencode.ai/inference/go/openai/v1', modelosUrl: 'https://opencode.ai/inference/go/v1/models', jsonNativo: false,
    // Go exige «x-opencode-session» en cada pedido de chat (un id estable por conversación, para
    // enrutar y aprovechar la caché del prompt). Sin él contesta 400. Los embeddings no lo piden.
    sesion: true,
    nota: 'Sirven los modelos de tipo chat-completions (DeepSeek, GLM, MiMo, Hy4, Kimi, LongCat, MiniMax M3.1 Flash, Step). Los Qwen, MiniMax M3, Claude, GPT y Gemini de Go usan otras rutas y no funcionan por acá.' },
  otro:     { nombre: 'Otro compatible', baseUrl: '', jsonNativo: false },
};
// Modelos que suelen aceptar imágenes (se puede corregir a mano en la pantalla).
const PARECE_VISION = /gpt-4o|gpt-4\.1|gpt-[5-9]|o3|o4|vision|gemini|claude|pixtral|llava|qwen.*vl|-vl\b|grok-2-vision/i;

const base = (c) => String(c.baseUrl || '').replace(/\/+$/, '');
const clave = (c) => descifrar(c.claveCifrada);

// Cabeceras del chat. Si el proveedor pide sesión (OpenCode Go) va el id del trabajo, así todos los
// pedidos de un mismo cuadernillo comparten sesión; si no hay trabajo (p. ej. «Probar»), uno nuevo.
function cabeceras(conexion, k, sesion) {
  const h = { 'Content-Type': 'application/json', Authorization: `Bearer ${k}` };
  if ((PROVEEDORES[conexion.proveedor] || {}).sesion) h['x-opencode-session'] = String(sesion || require('crypto').randomUUID());
  return h;
}

// Saca el primer objeto JSON de una respuesta (con o sin ``` alrededor).
function leerJson(txt) {
  // Los modelos que «piensan» a veces mandan el razonamiento entre <think>…</think> antes del JSON.
  const s = String(txt || '').replace(/<think>[\s\S]*?(<\/think>|$)/gi, '').replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(s); } catch (e) { /* sigue */ }
  const i = s.indexOf('{'), j = s.lastIndexOf('}');
  if (i >= 0 && j > i) {
    const x = s.slice(i, j + 1);
    try { return JSON.parse(x); } catch (e) { /* sigue */ }
    try { return JSON.parse(arreglarJson(x)); } catch (e) { /* nada */ }
  }
  return null;
}

// Deslices chicos que cometen los modelos y que no cambian el contenido: saltos de línea o tabs
// sin escapar dentro de un texto, y comas de más antes de } o ]. Recorre respetando las comillas.
function arreglarJson(x) {
  let out = '', enTexto = false, esc = false;
  for (const ch of x) {
    if (enTexto) {
      if (esc) { esc = false; out += ch; continue; }
      if (ch === '\\') { esc = true; out += ch; continue; }
      if (ch === '"') { enTexto = false; out += ch; continue; }
      if (ch === '\n') { out += '\\n'; continue; }
      if (ch === '\r') continue;
      if (ch === '\t') { out += '\\t'; continue; }
      out += ch; continue;
    }
    if (ch === '"') enTexto = true;
    out += ch;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

const costoDe = (uso, precios = {}) => Math.round(((uso.entrada * (precios.entrada || 0) + uso.salida * (precios.salida || 0)) / 1e6) * 1e6) / 1e6;

// messages: [{ role, content }] donde content puede ser texto o [{type:'text'}, {type:'image_url'}].
async function chat(conexion, modelo, messages, { json = true, maxTokens = 4000, temperature = 0.5, timeoutMs = 180000, precios = {}, sesion = '', fetchImpl = global.fetch } = {}) {
  const k = clave(conexion);
  if (!k) return { ok: false, error: 'La conexión no tiene clave (o hay que volver a cargarla).' };
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const cuerpo = { model: modelo, messages, temperature, max_tokens: maxTokens };
    if (json && conexion.jsonNativo) cuerpo.response_format = { type: 'json_object' };
    const r = await fetchImpl(`${base(conexion)}/chat/completions`, {
      method: 'POST', signal: ctrl.signal,
      headers: cabeceras(conexion, k, sesion),
      body: JSON.stringify(cuerpo),
    });
    if (!r.ok) {
      let det = '', crudo = ''; try { crudo = typeof r.text === 'function' ? await r.text() : JSON.stringify(await r.json()); const e = JSON.parse(crudo); det = (e.error && (e.error.message || e.error.type || e.error)) || e.message || ''; } catch (e) { det = crudo; }
      // OpenCode: hay modelos que solo sirven proveedores que entrenan con lo que se les manda.
      // No sugerimos habilitar esa opción (los cuadernillos y la base son material de la escuela).
      if (/hosted outside Europe and the United States|#regions/i.test(crudo)) return { ok: false, error: `${modelo}: está alojado fuera de Europa y Estados Unidos, y la cuenta de OpenCode solo permite esas regiones. Elegí otro modelo.` };
      if (/TrainingNotAllowed|trains on request data/i.test(crudo)) return { ok: false, error: `${modelo}: solo lo ofrecen proveedores que entrenan con los datos que se les mandan. Elegí otro modelo.` };
      // Un 400 a un pedido con imágenes casi siempre es un modelo que no las acepta.
      const conImagen = r.status === 400 && messages.some(m => Array.isArray(m.content) && m.content.some(x => x && x.type === 'image_url'));
      if (conImagen) return { ok: false, error: `${modelo} rechazó el pedido con imágenes (${r.status}): probablemente no ve imágenes. En la tarea elegí un modelo marcado con 👁.` };
      return { ok: false, error: `El proveedor contestó ${r.status}${det ? ': ' + String(typeof det === 'string' ? det : JSON.stringify(det)).slice(0, 200) : ''}` };
    }
    const data = await r.json();
    const u = data.usage || {};
    const uso = { entrada: u.prompt_tokens || u.input_tokens || 0, salida: u.completion_tokens || u.output_tokens || 0 };
    uso.costo = costoDe(uso, precios);
    const txt = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
    const contenido = Array.isArray(txt) ? txt.map(p => p.text || '').join('') : String(txt);
    const fin = data.choices && data.choices[0] && data.choices[0].finish_reason;
    // Los modelos que razonan gastan tokens antes de contestar: con un máximo corto llegan vacíos.
    if (!contenido.trim()) return { ok: false, uso, error: fin === 'length' ? 'La IA se quedó sin espacio antes de contestar (los modelos que «piensan» gastan tokens razonando): subí el máximo de tokens de la tarea.' : 'La IA contestó vacío.' };
    const cortado = fin === 'length';
    if (!json) return { ok: true, texto: contenido, uso, cortado };
    const j = leerJson(contenido);
    if (j) return { ok: true, json: j, uso };
    return { ok: false, uso, cortado, texto: contenido.slice(0, 20000),
      error: cortado ? `La respuesta de la IA se cortó: llegó al máximo de ${maxTokens} tokens antes de terminar el JSON (los modelos que «piensan» gastan parte razonando). Subí el máximo de tokens de la tarea.`
        : `La IA no devolvió un JSON válido. Empezó así: «${contenido.replace(/\s+/g, ' ').trim().slice(0, 120)}»` };
  } catch (e) {
    return { ok: false, error: e.name === 'AbortError' ? 'La IA tardó demasiado.' : 'No se pudo conectar con el proveedor: ' + e.message };
  } finally { clearTimeout(t); }
}

async function listarModelos(conexion, { fetchImpl = global.fetch } = {}) {
  const k = clave(conexion);
  if (!k) return { ok: false, error: 'Falta la clave.' };
  try {
    const P = PROVEEDORES[conexion.proveedor] || {};
    const url = P.modelosUrl && base(conexion) === P.baseUrl ? P.modelosUrl : `${base(conexion)}/models`;
    const r = await fetchImpl(url, { headers: { Authorization: `Bearer ${k}`, 'x-api-key': k, 'anthropic-version': '2023-06-01' } });
    if (!r.ok) return { ok: false, error: `El proveedor contestó ${r.status}` };
    const d = await r.json();
    // Si el proveedor dice qué entra (modalidades), se usa eso para marcar los de visión; si no, el nombre.
    const lista = (d.data || d.models || []).map(m => ({ id: String(m.id || m.name || '').replace(/^models\//, ''), m })).filter(x => x.id);
    const vista = new Map();
    for (const { id, m } of lista) {
      const mod = m.modalities || m.architecture || m.input_modalities || m.capabilities;
      const vision = mod ? /"image"|\bimage\b/.test(JSON.stringify(mod)) : PARECE_VISION.test(id);
      if (!vista.has(id)) vista.set(id, vision);
    }
    return { ok: true, modelos: [...vista.keys()].sort().map(id => ({ id, vision: vista.get(id) })) };
  } catch (e) { return { ok: false, error: 'No se pudo conectar: ' + e.message }; }
}

// Embeddings (base de conocimiento): textos → vectores. Pide `dimensions` (los modelos con MRL, como
// qwen3-embedding, lo aceptan); si el proveedor no lo acepta, reintenta sin él y se recorta después.
async function embeddings(conexion, modelo, textos, { dimensions = 0, timeoutMs = 120000, fetchImpl = global.fetch } = {}) {
  const k = clave(conexion);
  if (!k) return { ok: false, error: 'La conexión no tiene clave.' };
  const pedir = async (conDim) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const cuerpo = { model: modelo, input: textos };
      if (conDim && dimensions) cuerpo.dimensions = dimensions;
      const r = await fetchImpl(`${base(conexion)}/embeddings`, { method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${k}` }, body: JSON.stringify(cuerpo) });
      if (!r.ok) { let det = ''; try { const e = await r.json(); det = (e.error && (e.error.message || e.error)) || ''; } catch (e) { /* nada */ } return { ok: false, status: r.status, error: `El proveedor contestó ${r.status}${det ? ': ' + String(det).slice(0, 200) : ''}` }; }
      const d = await r.json();
      const datos = (d.data || []).slice().sort((a, b) => (a.index || 0) - (b.index || 0)).map(x => x.embedding);
      if (datos.length !== textos.length || datos.some(v => !Array.isArray(v) || !v.length)) return { ok: false, error: 'El proveedor no devolvió los vectores.' };
      const u = d.usage || {};
      return { ok: true, vectores: datos, tokens: u.prompt_tokens || u.total_tokens || 0 };
    } catch (e) { return { ok: false, error: e.name === 'AbortError' ? 'El proveedor tardó demasiado.' : 'No se pudo conectar: ' + e.message }; }
    finally { clearTimeout(t); }
  };
  const r = await pedir(true);
  return !r.ok && dimensions && r.status === 400 ? pedir(false) : r;
}

const imagen = (buf, mime = 'image/jpeg') => ({ type: 'image_url', image_url: { url: `data:${mime};base64,${Buffer.from(buf).toString('base64')}` } });

module.exports = { PROVEEDORES, cabeceras, arreglarJson, PARECE_VISION, chat, embeddings, listarModelos, leerJson, costoDe, imagen };
