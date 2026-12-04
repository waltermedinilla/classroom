// Motor de documentos — limpiar y partir (specs/motor-documentos.spec.md, pasos 2 y 3).
// Funciones PURAS: texto en bruto → Markdown compacto → secciones. Sin IA.

const str = (x) => (x == null ? '' : String(x));

// Aproximación de tokens para castellano (≈ 3,6 caracteres por token en los tokenizadores BPE
// de DeepSeek/Qwen). Sirve para comparar y para el tope, no para facturar.
const estimarTokens = (t) => Math.ceil(str(t).length / 3.6);

const normLinea = (l) => l.replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().toLowerCase();

// paginas: [texto de cada página] (pdftotext separa con \f). Devuelve Markdown.
function limpiar(paginas) {
  const pags = (Array.isArray(paginas) ? paginas : [str(paginas)]).map(p => str(p).replace(/\r/g, ''));
  // 1. Encabezados y pies repetidos: líneas (sin números) que aparecen en ≥ 60 % de las páginas
  //    y en al menos 3. Solo se miran las 3 primeras y 3 últimas líneas de cada página.
  const cuenta = new Map();
  if (pags.length >= 3) {
    for (const p of pags) {
      const ls = p.split('\n').map(x => x.trim()).filter(Boolean);
      const bordes = new Set([...ls.slice(0, 3), ...ls.slice(-3)].map(normLinea).filter(x => x.length > 1));
      for (const b of bordes) cuenta.set(b, (cuenta.get(b) || 0) + 1);
    }
  }
  const repetidas = new Set([...cuenta].filter(([, n]) => n >= Math.max(3, Math.ceil(pags.length * 0.6))).map(([k]) => k));

  const lineas = [];
  for (const p of pags) {
    for (let l of p.split('\n')) {
      l = l.replace(/\t/g, ' ').replace(/[  ]{2,}/g, ' ').trim();
      if (!l) { lineas.push(''); continue; }
      if (repetidas.has(normLinea(l))) continue;
      if (/^(p[aá]g(ina)?\.?\s*)?\d{1,3}(\s*(de|\/)\s*\d{1,3})?$/i.test(l)) continue;   // números de página
      if (/^[\W_]{3,}$/.test(l)) continue;                                                // líneas de adorno
      lineas.push(l);
    }
    lineas.push('');
  }

  // 2. Unir cortes: palabra cortada con guion al final de línea, y renglones de un mismo párrafo.
  const out = [];
  for (const l of lineas) {
    const prev = out.length ? out[out.length - 1] : '';
    if (!l) { if (prev !== '') out.push(''); continue; }
    const esTitulo = titulo(l);
    const esItem = /^([-•*▪◦●]|\d{1,2}[.)]|[a-z][.)])\s+/.test(l);
    if (prev && !esTitulo && !esItem && !prev.startsWith('## ') && !prev.startsWith('- ') && !/[.:;!?]$/.test(prev)) {
      out[out.length - 1] = /[a-záéíóúñ]-$/i.test(prev) ? prev.slice(0, -1) + l : prev + ' ' + l;
      continue;
    }
    out.push(esTitulo ? `## ${esTitulo}` : l.replace(/^[•▪◦●]\s+/, '- '));
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ¿Es un título? Devuelve el texto del título o ''.
function titulo(l) {
  const t = str(l).trim();
  if (t.length < 3 || t.length > 90) return '';
  if (/^(eje|unidad|bloque|m[oó]dulo|tema|consigna|actividad|parte|cap[ií]tulo|secci[oó]n)\s*(n[°º.]?\s*)?[\divxlc]+\b/i.test(t)) return t.replace(/[:.]$/, '');
  if (/^(objetivos?|contenidos?|capacidades|criterios de evaluaci[oó]n|evaluaci[oó]n|bibliograf[ií]a|fundamentaci[oó]n|metodolog[ií]a|expectativas de logro|propósitos?|competencias)\s*:?$/i.test(t)) return t.replace(/:$/, '');
  const letras = t.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, '');
  if (letras.length >= 4 && letras === letras.toUpperCase() && t.split(' ').length <= 10 && !/[.;,]$/.test(t)) return t.replace(/:$/, '');
  return '';
}

// Markdown → secciones por título "## ". El texto antes del primer título va como "Inicio".
function secciones(md, { maxTokens = 1500 } = {}) {
  const out = [];
  let actual = { titulo: 'Inicio', lineas: [] };
  for (const l of str(md).split('\n')) {
    if (l.startsWith('## ')) { if (actual.lineas.join('').trim()) out.push(actual); actual = { titulo: l.slice(3).trim(), lineas: [] }; }
    else actual.lineas.push(l);
  }
  if (actual.lineas.join('').trim()) out.push(actual);
  // Una sección enorme se parte en trozos (por párrafos) para poder mandar solo una parte.
  const res = [];
  for (const s of out) {
    const texto = s.lineas.join('\n').trim();
    if (estimarTokens(texto) <= maxTokens) { res.push({ titulo: s.titulo, texto, tokens: estimarTokens(texto) }); continue; }
    let buf = [], n = 1;
    for (const par of texto.split(/\n\n+/)) {
      if (buf.length && estimarTokens(buf.join('\n\n') + par) > maxTokens) {
        const t = buf.join('\n\n'); res.push({ titulo: `${s.titulo} (${n++})`, texto: t, tokens: estimarTokens(t) }); buf = [];
      }
      buf.push(par);
    }
    if (buf.length) { const t = buf.join('\n\n'); res.push({ titulo: n > 1 ? `${s.titulo} (${n})` : s.titulo, texto: t, tokens: estimarTokens(t) }); }
  }
  return res;
}

// ¿El texto (de OCR o de un PDF) alcanza? Pobre = poco texto por página o mucha basura.
function calidad(texto, paginas = 1) {
  const t = str(texto);
  const porPagina = t.replace(/\s+/g, '').length / Math.max(1, paginas);
  const palabras = t.split(/\s+/).filter(Boolean);
  const raras = palabras.filter(w => !/^[\p{L}\d.,;:()¿?¡!"'%/°º-]+$/u.test(w) || (w.length > 2 && !/[aeiouáéíóú]/i.test(w))).length;
  const basura = palabras.length ? raras / palabras.length : 1;
  return { porPagina: Math.round(porPagina), basura: Math.round(basura * 100) / 100, pobre: porPagina < 150 || basura > 0.35 };
}

// Las secciones más relevantes para una consulta (palabras clave, sin base vectorial).
function relevantes(secs = [], consulta, { max = 2, maxTokens = 1800 } = {}) {
  const norm = (s) => str(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const claves = [...new Set(norm(consulta).split(/[^a-z0-9ñ]+/).filter(w => w.length > 3))];
  if (!claves.length) return [];
  const puntaje = (s) => { const t = norm(s.titulo + ' ' + s.texto); return claves.reduce((a, k) => a + (t.includes(k) ? (norm(s.titulo).includes(k) ? 3 : 1) : 0), 0); };
  const out = []; let tok = 0;
  for (const s of [...secs].map(s => ({ s, p: puntaje(s) })).filter(x => x.p > 0).sort((a, b) => b.p - a.p)) {
    if (out.length >= max || tok + s.s.tokens > maxTokens) break;
    out.push(s.s); tok += s.s.tokens;
  }
  return out;
}

module.exports = { estimarTokens, limpiar, titulo, secciones, calidad, relevantes };
