// Motor de documentos — extraer el texto (specs/motor-documentos.spec.md, paso 1). Sin IA.
//
//   PDF con texto ......... pdftotext (poppler-utils)
//   PDF escaneado / foto .. OCR con Tesseract en castellano (D-M1); si sale pobre, lo decide
//                           services/motor (pasa al OCR del proveedor, si está configurado)
//   Word / PowerPoint ..... LibreOffice → PDF (services/conversionOffice, el mismo de las
//                           vistas previas) → pdftotext
//   Excel / CSV ........... la librería xlsx, ya instalada
//
// Cada herramienta se detecta al primer uso. Si falta, el archivo queda "sinHerramienta" y el
// superadmin ve en su pantalla qué instalar: nunca se rompe nada por una herramienta ausente.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { calidad } = require('./limpiar');

const TIMEOUT = 60 * 1000;
const MAX_PAGINAS_OCR = 20;
const MAX_BYTES = 40 * 1024 * 1024;

function correr(bin, args, { timeout = TIMEOUT, encoding = 'utf8' } = {}) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout, maxBuffer: 64 * 1024 * 1024, encoding, windowsHide: true },
      (err, stdout) => (err ? reject(err) : resolve(stdout)));
  });
}

const cache = {};
async function hay(bin, args = ['-v']) {
  if (bin in cache) return cache[bin];
  cache[bin] = await correr(bin, args, { timeout: 8000 }).then(() => true, (e) => e.code !== 'ENOENT' && e.code !== 127);
  return cache[bin];
}
async function herramientas() {
  const office = require('../conversionOffice');
  return {
    pdftotext: await hay('pdftotext'),
    pdftoppm: await hay('pdftoppm'),
    tesseract: await hay('tesseract', ['--version']),
    libreoffice: !!(await office.conversorDisponible().catch(() => false)),
  };
}

function tipoDe(nombre, mime = '') {
  const n = String(nombre || '').toLowerCase(), m = String(mime || '').toLowerCase();
  if (/\.pdf$/.test(n) || m === 'application/pdf') return 'pdf';
  if (/\.(docx?|odt|rtf)$/.test(n) || /word|opendocument\.text|rtf/.test(m)) return 'office';
  if (/\.(pptx?|odp)$/.test(n) || /presentation|powerpoint/.test(m)) return 'office';
  if (/\.(xlsx?|ods|csv)$/.test(n) || /spreadsheet|excel|csv/.test(m)) return 'planilla';
  if (/\.(png|jpe?g|webp|tiff?|bmp)$/.test(n) || /^image\//.test(m)) return 'imagen';
  if (/\.(txt|md)$/.test(n) || /^text\//.test(m)) return 'texto';
  return null;
}

const tmpDir = () => { const d = path.join(os.tmpdir(), 'motor-' + crypto.randomUUID()); fs.mkdirSync(d, { recursive: true }); return d; };

async function pdfATexto(ruta) {
  if (!(await hay('pdftotext'))) return { sinHerramienta: 'pdftotext' };
  const t = await correr('pdftotext', ['-enc', 'UTF-8', '-q', ruta, '-']);
  const paginas = t.split('\f');
  if (paginas.length > 1 && !paginas[paginas.length - 1].trim()) paginas.pop();
  return { paginas, metodo: 'pdftotext' };
}

async function ocrDeImagenes(imagenes) {
  if (!(await hay('tesseract', ['--version']))) return { sinHerramienta: 'tesseract' };
  const paginas = [];
  for (const img of imagenes) paginas.push(await correr('tesseract', [img, '-', '-l', 'spa+eng', '--psm', '3'], { timeout: 120 * 1000 }).catch(() => ''));
  return { paginas, metodo: 'tesseract' };
}

async function ocrDePdf(ruta) {
  if (!(await hay('pdftoppm'))) return { sinHerramienta: 'pdftoppm' };
  const dir = tmpDir();
  try {
    await correr('pdftoppm', ['-r', '200', '-gray', '-png', '-l', String(MAX_PAGINAS_OCR), ruta, path.join(dir, 'p')], { timeout: 180 * 1000 });
    const imgs = fs.readdirSync(dir).filter(f => f.endsWith('.png')).sort().map(f => path.join(dir, f));
    return await ocrDeImagenes(imgs);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function planillaATexto(ruta) {
  const XLSX = require('xlsx');
  const wb = XLSX.readFile(ruta, { sheetRows: 60 });
  const paginas = wb.SheetNames.slice(0, 5).map(n => {
    const filas = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, blankrows: false }).slice(0, 50);
    return `## ${n}\n` + filas.map(f => '| ' + f.map(c => String(c ?? '').replace(/\|/g, '/').slice(0, 60)).join(' | ') + ' |').join('\n');
  });
  return { paginas, metodo: 'xlsx' };
}

// Devuelve { paginas: [texto], metodo, calidad, sinHerramienta?, pobre? }.
async function extraer(ruta, { nombre = path.basename(ruta), mime = '' } = {}) {
  const tipo = tipoDe(nombre, mime);
  if (!tipo) return { noSoportado: true };
  const st = fs.statSync(ruta);
  if (st.size > MAX_BYTES) return { muyGrande: true };

  let r;
  if (tipo === 'texto') r = { paginas: [fs.readFileSync(ruta, 'utf8')], metodo: 'texto' };
  else if (tipo === 'planilla') r = planillaATexto(ruta);
  else if (tipo === 'imagen') r = await ocrDeImagenes([ruta]);
  else if (tipo === 'office') {
    const office = require('../conversionOffice');
    const dir = tmpDir();
    try {
      const pdf = await office.convertirAPdf(ruta, path.join(dir, 'doc.pdf')).catch(e => ({ error: e }));
      if (!pdf || pdf.error) return { sinHerramienta: 'libreoffice' };
      r = await pdfATexto(pdf);
      if (r.metodo) r.metodo = 'libreoffice+' + r.metodo;
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  } else {
    r = await pdfATexto(ruta);
    // Escaneado: casi nada de texto → OCR local (D-M1).
    if (r.paginas && calidad(r.paginas.join("\n"), r.paginas.length).porPagina < 25) {
      const o = await ocrDePdf(ruta);
      if (o.paginas) r = o; else if (o.sinHerramienta) r = { ...r, sinHerramientaOcr: o.sinHerramienta };
    }
  }
  if (r.sinHerramienta) return r;
  const texto = (r.paginas || []).join('\n');
  return { ...r, calidad: calidad(texto, (r.paginas || []).length || 1) };
}

const hashDe = (ruta) => new Promise((resolve, reject) => {
  const h = crypto.createHash('sha256');
  fs.createReadStream(ruta).on('data', d => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
});

module.exports = { extraer, herramientas, tipoDe, hashDe };
