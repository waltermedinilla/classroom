// Cliente de IA de TEXTO, compartido por el libro de temas, Ideas con IA y el motor de documentos.
// API compatible con OpenAI (DeepSeek por defecto). Se configura en el .env:
//   IA_TEXTO_API_KEY   (o LIBRO_IA_API_KEY, el nombre viejo)   sin clave, todo lo de IA se oculta
//   IA_TEXTO_BASE_URL  default https://api.deepseek.com
//   IA_TEXTO_MODELO    default deepseek-chat
//   IA_PRECIO_ENTRADA / IA_PRECIO_SALIDA   US$ por millón de tokens (para el consumo y los topes)
// Nunca recibe datos de alumnos: eso lo garantiza quien arma los mensajes.

const clave = () => process.env.IA_TEXTO_API_KEY || process.env.LIBRO_IA_API_KEY || '';
const configurada = () => !!clave();
const base = () => (process.env.IA_TEXTO_BASE_URL || process.env.LIBRO_IA_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '');
const modelo = () => process.env.IA_TEXTO_MODELO || process.env.LIBRO_IA_MODELO || 'deepseek-chat';
const precio = () => ({ entrada: Number(process.env.IA_PRECIO_ENTRADA) || 0.28, salida: Number(process.env.IA_PRECIO_SALIDA) || 0.42 });

// US$ de un pedido según los tokens.
const costo = (tokEntrada = 0, tokSalida = 0) => {
  const p = precio();
  return Math.round(((tokEntrada * p.entrada + tokSalida * p.salida) / 1e6) * 1e6) / 1e6;
};

// Pide un JSON. Devuelve { ok, json, uso: { entrada, salida, costo }, error }.
async function pedirJson(messages, { maxTokens = 800, temperature = 0.4, timeoutMs = 45000, fetchImpl = global.fetch } = {}) {
  if (!configurada()) return { ok: false, error: 'La IA no está configurada en el servidor.' };
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetchImpl(`${base()}/chat/completions`, {
      method: 'POST', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${clave()}` },
      body: JSON.stringify({ model: modelo(), messages, temperature, max_tokens: maxTokens, response_format: { type: 'json_object' } }),
    });
    if (!r.ok) return { ok: false, error: `La IA contestó ${r.status}.` };
    const data = await r.json();
    const u = data.usage || {};
    const uso = { entrada: u.prompt_tokens || 0, salida: u.completion_tokens || 0 };
    uso.costo = costo(uso.entrada, uso.salida);
    const txt = String((data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '{}')
      .replace(/^```(json)?|```$/g, '').trim();
    return { ok: true, json: JSON.parse(txt), uso };
  } catch (e) {
    return { ok: false, error: e.name === 'AbortError' ? 'La IA tardó demasiado. Probá de nuevo.' : 'La IA no pudo responder ahora. Probá de nuevo en un rato.' };
  } finally { clearTimeout(t); }
}

module.exports = { configurada, modelo, costo, precio, pedirJson };
