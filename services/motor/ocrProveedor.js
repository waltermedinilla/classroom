// OCR del proveedor (specs/motor-documentos.spec.md, D-M1): solo cuando el OCR local sale pobre.
// Usa un modelo de visión con API compatible con OpenAI (por ejemplo Qwen-VL-OCR). Apagado
// mientras no esté configurado en el .env:
//   IA_OCR_API_KEY, IA_OCR_BASE_URL, IA_OCR_MODELO
//   IA_OCR_PRECIO_PAGINA   US$ por página (default 0,000225 = US$ 0,225 cada 1.000 páginas)
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const configurado = () => !!(process.env.IA_OCR_API_KEY && process.env.IA_OCR_BASE_URL && process.env.IA_OCR_MODELO);
const precioPagina = () => Number(process.env.IA_OCR_PRECIO_PAGINA) || 0.000225;
const MAX_PAGINAS = 20;

async function ocr(ruta, { fetchImpl = global.fetch } = {}) {
  if (!configurado()) return null;
  const dir = path.join(os.tmpdir(), 'ocrp-' + crypto.randomUUID());
  fs.mkdirSync(dir, { recursive: true });
  try {
    let imgs = [ruta];
    if (/\.pdf$/i.test(ruta)) {
      await new Promise((res, rej) => execFile('pdftoppm', ['-r', '150', '-jpeg', '-l', String(MAX_PAGINAS), ruta, path.join(dir, 'p')],
        { timeout: 180000 }, (e) => (e ? rej(e) : res())));
      imgs = fs.readdirSync(dir).filter(f => f.endsWith('.jpg')).sort().map(f => path.join(dir, f));
    }
    const paginas = [];
    for (const img of imgs) {
      const b64 = fs.readFileSync(img).toString('base64');
      const r = await fetchImpl(`${process.env.IA_OCR_BASE_URL.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.IA_OCR_API_KEY}` },
        body: JSON.stringify({ model: process.env.IA_OCR_MODELO, messages: [{ role: 'user', content: [
          { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${b64}` } },
          { type: 'text', text: 'Transcribí todo el texto de la imagen, tal cual, sin comentarios.' }] }] }),
      });
      if (!r.ok) throw new Error(`OCR ${r.status}`);
      const d = await r.json();
      paginas.push(String(d.choices?.[0]?.message?.content || ''));
    }
    return { paginas, costo: Math.round(paginas.length * precioPagina() * 1e6) / 1e6 };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

module.exports = { configurado, ocr, precioPagina };
