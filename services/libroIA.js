// "Ayudame a redactar" del libro de temas (specs/libro-de-temas.spec.md, sección 6 / D5).
//
// La o el docente cuenta en sus palabras qué hizo y la IA propone objetivo (UN infinitivo),
// contenido y actividades respetando los límites del libro. NUNCA se guarda sola: la respuesta
// vuelve al navegador como propuesta y el docente la acepta, la edita o la descarta.
//
// Privacidad: a la IA le llega SOLO el texto del docente, el nombre de la materia y el tipo de
// módulo. Ningún dato de alumnos, ni el nombre del docente. Cada pedido queda en LibroIAPedido
// (el superadmin los puede ver), con el texto, la propuesta y el costo aproximado.
//
// Proveedor: API compatible con OpenAI (DeepSeek por defecto). Se configura en el .env:
//   LIBRO_IA_API_KEY    obligatoria; sin ella el botón no aparece
//   LIBRO_IA_BASE_URL   default https://api.deepseek.com
//   LIBRO_IA_MODELO     default deepseek-chat

const LibroIAPedido = require('../models/LibroIAPedido');
const L = require('./libroTemas');

const TOPE_DIARIO = 30;
const TIMEOUT_MS = 20000;

const configurada = () => require('./ia/texto').configurada();

async function pedidosDeHoy(userId, ahora = new Date()) {
  const hoy = L.hoyEscuela(ahora);
  const desde = new Date(`${hoy}T03:00:00.000Z`);
  return LibroIAPedido.countDocuments({ user: userId, createdAt: { $gte: desde } });
}

function prompt({ texto, materia, tipo }) {
  const lim = L.LIMITES;
  return [
    { role: 'system', content:
      'Sos un asistente que redacta filas del "libro de temas" de una escuela secundaria técnica de Mendoza, Argentina. '
      + 'Respondé SOLO con un objeto JSON con las claves "objetivo", "contenido" y "actividades". Reglas: '
      + `"objetivo" es UN SOLO verbo en infinitivo con mayúscula inicial (por ejemplo "Identificar"), sin nada más, máximo ${lim.objetivo} caracteres; `
      + `"contenido" es el tema, breve, máximo ${lim.contenido} caracteres; `
      + `"actividades" es lo que hicieron los alumnos, breve, máximo ${lim.actividades} caracteres. `
      + 'Español rioplatense, sin nombres de personas, sin emojis. Si fue una clase virtual el objetivo es "Trabajar".' },
    { role: 'user', content: `Materia: ${materia}\nTipo de módulo: ${tipo || 'clase'}\nLo que hice en la clase: ${texto}` },
  ];
}

// Ajusta la respuesta a las reglas aunque el modelo se pase: un verbo, límites, sin saltos.
function normalizar(r = {}) {
  const limpiar = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n);
  let objetivo = limpiar(r.objetivo, 60).split(' ')[0].replace(/[^\p{L}]/gu, '');
  objetivo = objetivo ? objetivo.charAt(0).toLocaleUpperCase('es-AR') + objetivo.slice(1).toLocaleLowerCase('es-AR') : '';
  return {
    objetivo: objetivo.slice(0, L.LIMITES.objetivo),
    contenido: limpiar(r.contenido, L.LIMITES.contenido),
    actividades: limpiar(r.actividades, L.LIMITES.actividades),
  };
}

async function redactar({ texto, materia, tipo, user, course }, { fetchImpl = global.fetch } = {}) {
  const base = (process.env.IA_TEXTO_BASE_URL || process.env.LIBRO_IA_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '');
  const modelo = process.env.IA_TEXTO_MODELO || process.env.LIBRO_IA_MODELO || 'deepseek-chat';
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let propuesta = null, error = null, uso = null;
  try {
    const r = await fetchImpl(`${base}/chat/completions`, {
      method: 'POST', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.IA_TEXTO_API_KEY || process.env.LIBRO_IA_API_KEY}` },
      body: JSON.stringify({ model: modelo, messages: prompt({ texto, materia, tipo }), temperature: 0.3, max_tokens: 300,
        response_format: { type: 'json_object' } }),
    });
    if (!r.ok) throw new Error(`La IA contestó ${r.status}`);
    const data = await r.json();
    uso = data.usage || null;
    const contenido = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    propuesta = normalizar(JSON.parse(String(contenido || '{}').replace(/^```(json)?|```$/g, '').trim()));
    if (!propuesta.objetivo && !propuesta.contenido) throw new Error('Respuesta vacía');
  } catch (e) {
    error = e.name === 'AbortError' ? 'La IA tardó demasiado. Probá de nuevo.' : 'La IA no pudo responder ahora. Probá de nuevo en un rato.';
  } finally { clearTimeout(t); }
  await LibroIAPedido.create({
    user: user._id, school: course.school, course: course._id, materia, tipo: tipo || 'clase', texto,
    propuesta, error, modelo,
    tokensEntrada: uso ? uso.prompt_tokens || 0 : 0, tokensSalida: uso ? uso.completion_tokens || 0 : 0,
  }).catch(() => {});
  return error ? { ok: false, error } : { ok: true, propuesta };
}

module.exports = { TOPE_DIARIO, configurada, pedidosDeHoy, redactar, normalizar, prompt };
