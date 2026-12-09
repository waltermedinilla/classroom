// Inglés: miniaturas (W10). El SVG que dibuja la IA se RECONSTRUYE con una lista blanca: solo figuras y
// atributos de forma y color. Sin scripts, sin enlaces, sin texto, sin estilos, sin url(). Además se
// muestra siempre con <img>, donde un SVG no puede ejecutar nada: son dos barreras.

const ETIQUETAS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);
const ATRIBUTOS = new Set([
  'viewbox', 'd', 'x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2', 'points',
  'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'stroke-opacity',
  'transform', 'fill-rule',
]);
// Valores: números, colores, comandos de path y transform. Nada de url(, &, comillas, ni ;
const VALOR_OK = /^[-0-9a-zA-Z#.,%\s()]*$/;
const MAX = 24 * 1024;

function limpiarSvg(svg) {
  const fuente = String(svg || '').slice(0, MAX * 2);
  const out = [];
  const pila = [];
  let vioRaiz = false;
  const re = /<\s*(\/)?\s*([a-zA-Z]+)([^>]*?)(\/)?\s*>/g;
  let m;
  while ((m = re.exec(fuente))) {
    const cierra = !!m[1];
    const tag = m[2].toLowerCase();
    if (!ETIQUETAS.has(tag)) continue;
    if (cierra) {
      const i = pila.lastIndexOf(tag);
      if (i >= 0) { while (pila.length > i) out.push(`</${pila.pop()}>`); }
      continue;
    }
    if (tag === 'svg') { if (vioRaiz) continue; vioRaiz = true; }
    else if (!vioRaiz) continue;
    const attrs = [];
    const ra = /([a-zA-Z:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
    let a;
    while ((a = ra.exec(m[3]))) {
      const nombre = a[1].toLowerCase();
      const valor = a[3] != null ? a[3] : a[4];
      if (!ATRIBUTOS.has(nombre) || !VALOR_OK.test(valor) || /url|javascript|expression/i.test(valor) || valor.length > 4000) continue;
      attrs.push(`${nombre === 'viewbox' ? 'viewBox' : nombre}="${valor}"`);
    }
    if (tag === 'svg') attrs.unshift('xmlns="http://www.w3.org/2000/svg"');
    const solo = !!m[4];
    out.push(`<${tag}${attrs.length ? ' ' + attrs.join(' ') : ''}${solo ? '/' : ''}>`);
    if (!solo) pila.push(tag);
  }
  while (pila.length) out.push(`</${pila.pop()}>`);
  const res = out.join('');
  if (!vioRaiz || !/<(path|rect|circle|ellipse|line|polyline|polygon)\b/.test(res) || res.length > MAX) return '';
  if (!/viewBox=/.test(res)) return res.replace('<svg ', '<svg viewBox="0 0 120 120" ');
  return res;
}

// "the apple", "an orange", "to eat" → "apple", "orange", "eat": la clave del banco de la escuela.
const normalizar = (palabra) => String(palabra || '').toLowerCase().trim()
  .replace(/^(a|an|the|to)\s+/, '').replace(/[^a-z0-9' -]/g, '').replace(/\s+/g, ' ').slice(0, 60);

const DIBUJO = 'Sos ilustrador de material escolar. Dibujás íconos planos, simples y alegres para chicos, '
  + 'en SVG. Devolvé SOLO un JSON {"svg":"<svg ...>...</svg>"}. Reglas: viewBox="0 0 120 120"; solo '
  + 'path, rect, circle, ellipse, line, polyline, polygon y g; colores sólidos con fill y stroke en hex; '
  + 'sin texto, sin letras, sin números, sin degradados, sin filtros, sin estilos ni clases; entre 4 y 25 '
  + 'figuras; el objeto centrado y grande; sin fondo. Si la palabra es abstracta o un verbo, dibujá una '
  + 'escena mínima que la represente.';

const mensajesDibujo = (en, es) => [
  { role: 'system', content: DIBUJO },
  { role: 'user', content: `Palabra en inglés: "${String(en).slice(0, 60)}"${es ? ` (en castellano: "${String(es).slice(0, 80)}")` : ''}.` },
];

const FRASES = 'Sos docente de inglés para adolescentes de una escuela argentina. Para cada palabra, escribí '
  + 'UNA frase de ejemplo corta (de 4 a 10 palabras), natural, apropiada para el nivel indicado, donde la '
  + 'palabra aparezca TAL CUAL está escrita, y su traducción al castellano rioplatense. Si falta el '
  + 'significado en castellano de la palabra, agregalo. Devolvé SOLO un JSON '
  + '{"frases":[{"en":"palabra","es":"significado","frase":"...","fraseEs":"..."}]} en el mismo orden.';

const mensajesFrases = (nivel, palabras) => [
  { role: 'system', content: FRASES },
  { role: 'user', content: `Nivel ${nivel || 'A1'}. Palabras:\n` + palabras.slice(0, 40).map(p => `- ${String(p.en).slice(0, 60)}${p.es ? ` (${String(p.es).slice(0, 80)})` : ''}`).join('\n') },
];

// La respuesta de "Sugerir frases", validada: solo frases que contienen la palabra.
function frasesValidas(json, palabras, hueco) {
  const lista = (json && Array.isArray(json.frases)) ? json.frases : [];
  return palabras.map((p, i) => {
    const f = lista.find(x => x && String(x.en || '').toLowerCase().trim() === String(p.en).toLowerCase().trim()) || lista[i] || {};
    const frase = String(f.frase || '').trim().slice(0, 160);
    return {
      en: p.en,
      es: String(p.es || f.es || '').trim().slice(0, 80),
      frase: frase && hueco(frase, p.en) ? frase : '',
      fraseEs: frase && hueco(frase, p.en) ? String(f.fraseEs || '').trim().slice(0, 200) : '',
    };
  });
}

module.exports = { limpiarSvg, normalizar, mensajesDibujo, mensajesFrases, frasesValidas, DIBUJO, FRASES };
