// Armador IA: leer libros y documentos — texto por páginas, páginas como imagen y las imágenes que
// trae adentro un PDF (poppler-utils: pdfinfo, pdftotext, pdftoppm, pdfimages).
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const correr = (bin, args, { timeout = 120000, encoding = 'utf8' } = {}) => new Promise((resolve, reject) =>
  execFile(bin, args, { timeout, maxBuffer: 128 * 1024 * 1024, encoding, windowsHide: true }, (e, out) => (e ? reject(e) : resolve(out))));
const tmp = () => { const d = path.join(os.tmpdir(), 'armador-' + crypto.randomUUID()); fs.mkdirSync(d, { recursive: true }); return d; };
const borrar = (d) => { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { /* nada */ } };

async function herramientas() {
  const hay = (b, a) => correr(b, a, { timeout: 8000 }).then(() => true, (e) => e.code !== 'ENOENT' && e.code !== 127);
  return { pdfinfo: await hay('pdfinfo', ['-v']), pdftotext: await hay('pdftotext', ['-v']), pdftoppm: await hay('pdftoppm', ['-v']), pdfimages: await hay('pdfimages', ['-v']) };
}

async function paginas(ruta) {
  const out = await correr('pdfinfo', [ruta], { timeout: 30000 });
  const m = out.match(/Pages:\s+(\d+)/);
  return m ? +m[1] : 0;
}

// Título y autor que trae el PDF en sus datos (a veces vacíos o basura del programa que lo armó).
async function info(ruta) {
  const out = await correr('pdfinfo', [ruta], { timeout: 30000 }).catch(() => '');
  const de = (k) => ((String(out).match(new RegExp(`^${k}:\\s+(.+)$`, 'm')) || [])[1] || '').trim();
  return { titulo: de('Title'), autor: de('Author') };
}

async function texto(ruta, desde, hasta) {
  const args = ['-layout', '-enc', 'UTF-8'];
  if (desde) args.push('-f', String(desde));
  if (hasta) args.push('-l', String(hasta));
  return String(await correr('pdftotext', [...args, ruta, '-'])).replace(/[ \t]{3,}/g, '  ').replace(/\n{3,}/g, '\n\n');
}

// Una página como PNG (Buffer).
async function pagina(ruta, n, dpi = 110) {
  const d = tmp();
  try {
    await correr('pdftoppm', ['-f', String(n), '-l', String(n), '-r', String(dpi), '-png', '-singlefile', ruta, path.join(d, 'p')]);
    return fs.readFileSync(path.join(d, 'p.png'));
  } finally { borrar(d); }
}

// Las imágenes que trae el PDF entre dos páginas: { imagenes: [{ pagina, buffer }], error }.
// No tira error: pdfimages suele salir con código ≠ 0 por una página rota aunque haya sacado las demás,
// así que se devuelve lo que llegó a escribir y el motivo. Se llama de a tramos cortos (ver tareas.js).
async function imagenesDe(ruta, desde, hasta) {
  const d = tmp();
  let error = '';
  try {
    try { await correr('pdfimages', ['-f', String(desde), '-l', String(hasta), '-png', '-p', ruta, path.join(d, 'img')], { timeout: 120000 }); }
    catch (e) { error = /timed? ?out|ETIMEDOUT|killed/i.test(String(e.message) + (e.killed ? ' killed' : '')) ? 'tardó demasiado' : String(e.stderr || e.message || e).split('\n').filter(Boolean).slice(-1)[0].slice(0, 160); }
    const imagenes = fs.readdirSync(d).filter(f => f.endsWith('.png')).sort().map(f => {
      const m = f.match(/img-(\d+)-(\d+)\.png$/);
      try { return { pagina: m ? +m[1] : 0, buffer: fs.readFileSync(path.join(d, f)) }; } catch (e) { return null; }
    }).filter(Boolean);
    return { imagenes, error };
  } finally { borrar(d); }
}

module.exports = { info, herramientas, paginas, texto, pagina, imagenesDe, correr };
