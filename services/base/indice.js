// Base de conocimiento (specs/base-conocimiento.spec.md): partir archivos en fragmentos con su
// página, calcular sus vectores (embeddings) y mantener la base al día. Sin datos de alumnos.
//
//   DCP (DocumentoTexto 'curricular') ... ámbito provincia, uno solo por huella (B2)
//   archivo de un docente ('base') ...... ámbito docente, solo su dueño (B4)
//   libro del Armador ................... ámbito escuela, en las escuelas que elige el superadmin
//   cuadernillo de la biblioteca ........ ámbito escuela, su escuela
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const logger = require('../../config/logger');
const M = require('../motor/limpiar');
const E = require('../motor/extraer');

const BaseFragmento = () => require('../../models/BaseFragmento');
const BaseAjustes = () => require('../../models/BaseAjustes');
const IACache = () => require('../../models/IACache');

const FRAG_TOKENS = 600;
const sha = (t) => crypto.createHash('sha1').update(String(t)).digest('hex');
const str = (x) => (x == null ? '' : String(x));

// ── Partir ───────────────────────────────────────────────────────────────────────────────────
// paginas: [texto de cada página]. Devuelve [{ pagina, seccion, texto, tokens }], de ~600 tokens,
// cortando entre párrafos; la página es donde empieza el fragmento y la sección, el último título.
function fragmentar(paginas, { maxTokens = FRAG_TOKENS } = {}) {
  const out = [];
  let seccion = '', buf = [], tok = 0, pag = 0;
  const cerrar = () => {
    const texto = buf.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (texto.replace(/\s/g, '').length >= 40) out.push({ pagina: pag, seccion, texto, tokens: M.estimarTokens(texto) });
    buf = []; tok = 0;
  };
  (paginas || []).forEach((p, i) => {
    // Página nueva: si lo acumulado ya es un fragmento razonable, se cierra (así la página citada es exacta).
    if (tok >= maxTokens * 0.3) cerrar();
    const limpio = str(p).replace(/-\n(?=[a-záéíóúñ])/g, '').replace(/[ \t]+/g, ' ');
    // Párrafos: separados por línea en blanco, y una línea que es título siempre va sola
    // (pdftotext muchas veces no deja línea en blanco antes de un título).
    const parrafos = [];
    for (const bloque of limpio.split(/\n\s*\n/)) {
      let acc = [];
      for (const l of bloque.split('\n')) {
        if (M.titulo(l)) { if (acc.length) parrafos.push(acc.join(' ')); parrafos.push(l.trim()); acc = []; } else if (l.trim()) acc.push(l.trim());
      }
      if (acc.length) parrafos.push(acc.join(' '));
    }
    for (let k = parrafos.length - 1; k >= 0; k--) if (/^\d{1,4}$/.test(parrafos[k])) parrafos.splice(k, 1);
    for (const par of parrafos) {
      const tit = M.titulo(par);
      if (tit) { if (tok >= 12) cerrar(); seccion = tit.slice(0, 120); }   // un título empieza fragmento
      const t = M.estimarTokens(par);
      if (!buf.length) pag = i + 1;
      if (tok + t > maxTokens && buf.length) { cerrar(); pag = i + 1; }
      // Un párrafo enorme (tabla, texto sin cortes) se parte por oraciones.
      if (t > maxTokens) {
        const oraciones = par.match(/[^.!?]+[.!?]+|\S[^.!?]*$/g) || [par];
        for (const o of oraciones) { const to = M.estimarTokens(o); if (tok + to > maxTokens && buf.length) { cerrar(); pag = i + 1; } buf.push(o.trim()); tok += to; }
        continue;
      }
      buf.push(par); tok += t;
    }
  });
  if (buf.length) cerrar();
  return out;
}

// Cuadernillo (piezas) → páginas de texto, una por capítulo, con el título como sección.
function textoCuadernillo(piezas) {
  const caps = (piezas && piezas.capitulos) || [];
  return caps.map((c, i) => {
    const partes = [`CAPÍTULO ${i + 1} ${str(c.titulo)}`, str(c.intro)];
    for (const b of c.bloques || []) {
      partes.push([b.titulo, b.termino, b.texto, b.expresion, b.epigrafe].filter(Boolean).join(': '));
      if (Array.isArray(b.items)) partes.push(b.items.map(x => (typeof x === 'string' ? x : [x.termino, x.texto, x.titulo].filter(Boolean).join(': '))).join('\n'));
      if (Array.isArray(b.filas)) partes.push(b.filas.map(f => (Array.isArray(f) ? f.join(' | ') : '')).join('\n'));
    }
    return partes.filter(x => x && x.trim()).join('\n\n');
  });
}

// ── Guardar ──────────────────────────────────────────────────────────────────────────────────
async function reemplazar(origen, campos, frags) {
  const BF = BaseFragmento();
  const viejos = await BF.find({ 'origen.tipo': origen.tipo, 'origen.id': origen.id }).select('_id fhash vec modeloVec').lean();
  // Lo que no cambió conserva su vector (caché nivel 2).
  const porHuella = new Map(viejos.filter(v => v.vec).map(v => [v.fhash, v]));
  await BF.deleteMany({ 'origen.tipo': origen.tipo, 'origen.id': origen.id });
  if (viejos.length) await IACache().deleteMany({ fuentes: { $in: viejos.map(v => v._id) } });
  if (!frags.length) return 0;
  await BF.insertMany(frags.map((f, i) => {
    const fhash = sha(f.texto), v = porHuella.get(fhash);
    return { ...campos, origen, orden: i, pagina: f.pagina, seccion: f.seccion, texto: f.texto, tokens: f.tokens, fhash, vec: v ? v.vec : null, modeloVec: v ? v.modeloVec : '' };
  }), { ordered: false });
  despertar();   // que la cola calcule los vectores de lo nuevo
  return frags.length;
}

async function borrarOrigen(tipo, id) {
  const BF = BaseFragmento();
  const ids = (await BF.find({ 'origen.tipo': tipo, 'origen.id': id }).select('_id').lean()).map(x => x._id);
  if (!ids.length) return 0;
  await BF.deleteMany({ _id: { $in: ids } });
  await IACache().deleteMany({ fuentes: { $in: ids } });   // BC-R3
  return ids.length;
}

// DocumentoTexto (DCP o archivo de un docente). `paginas` viene del motor; si no (copiado de un
// archivo igual), se vuelve a extraer (sin IA).
async function indexarDocumento(doc, paginas) {
  const BF = BaseFragmento();
  if (doc.origen === 'curricular') {
    // B2: un DCP es de la provincia. Si otra escuela ya subió el mismo archivo, no se duplica.
    if (doc.hash && await BF.exists({ ambito: 'provincia', hash: doc.hash })) return 0;
  }
  if (!paginas) {
    const ruta = require('../motor').rutaDe(doc.url);
    if (!ruta) throw new Error('El archivo ya no está.');
    // El tipo sale de la extensión: si el nombre visible no la tiene, se usa la del archivo.
    const r = await E.extraer(ruta, { nombre: /\.\w{2,5}$/.test(doc.nombre || '') ? doc.nombre : path.basename(ruta), mime: doc.mime });
    if (!r.paginas) throw new Error(r.sinHerramienta || (r.noSoportado ? 'Formato no soportado.' : 'No se pudo leer el archivo.'));
    paginas = r.paginas;
  }
  const frags = fragmentar(paginas);
  const campos = doc.origen === 'curricular'
    ? { ambito: 'provincia', escuelas: [], owner: null, hash: doc.hash, nombre: doc.nombre || doc.orientacion || 'Diseño curricular' }
    : { ambito: 'docente', escuelas: [doc.school], owner: doc.owner, hash: doc.hash, nombre: doc.nombre };
  return reemplazar({ tipo: 'documento', id: doc._id }, campos, frags);
}

// Libro del Armador asignado a escuelas.
async function indexarLibro(fuente) {
  if (!fuente.escuelas || !fuente.escuelas.length) return borrarOrigen('libro', fuente._id);
  const BF = BaseFragmento();
  const ya = await BF.countDocuments({ 'origen.tipo': 'libro', 'origen.id': fuente._id });
  if (ya) { await BF.updateMany({ 'origen.tipo': 'libro', 'origen.id': fuente._id }, { $set: { escuelas: fuente.escuelas } }); return ya; }
  const ruta = path.join(__dirname, '../..', fuente.url);
  if (!fs.existsSync(ruta)) throw new Error('El archivo ya no está.');
  const r = await E.extraer(ruta, { nombre: fuente.nombre, mime: fuente.mime });
  if (!r.paginas) throw new Error(r.sinHerramienta || 'No se pudo leer el archivo.');
  return reemplazar({ tipo: 'libro', id: fuente._id }, { ambito: 'escuela', escuelas: fuente.escuelas, owner: null, nombre: fuente.nombre }, fragmentar(r.paginas));
}

// Cuadernillos de la biblioteca: se indexan los que están 'biblioteca' y cambiaron; se borran
// los que ya no están (borrados, vueltos a revisión o copias de docentes).
async function sincronizarCuadernillos() {
  const BF = BaseFragmento(), Cuadernillo = require('../../models/Cuadernillo');
  const libs = await Cuadernillo.find({ course: null, estado: 'biblioteca' }).select('_id school titulo updatedAt').lean();
  const vistos = new Set();
  let n = 0;
  for (const c of libs) {
    vistos.add(String(c._id));
    const f = await BF.findOne({ 'origen.tipo': 'cuadernillo', 'origen.id': c._id }).select('createdAt').lean();
    if (f && f.createdAt >= c.updatedAt) continue;
    const full = await Cuadernillo.findById(c._id).select('piezas titulo school').lean();
    const frags = fragmentar(textoCuadernillo(full.piezas)).map(x => ({ ...x, pagina: 0, seccion: x.seccion || '' }));
    await reemplazar({ tipo: 'cuadernillo', id: c._id }, { ambito: 'escuela', escuelas: [c.school], owner: null, nombre: full.titulo }, frags);
    n++;
  }
  const huerfanos = await BF.distinct('origen.id', { 'origen.tipo': 'cuadernillo' });
  for (const id of huerfanos) if (!vistos.has(String(id))) await borrarOrigen('cuadernillo', id);
  return n;
}

// ── Vectores (K2) ────────────────────────────────────────────────────────────────────────────
// Se guardan normalizados y en Int8 (x·127): con 512 dimensiones son 512 bytes por fragmento.
function aInt8(v, dims) {
  const x = v.slice(0, dims || v.length);
  const n = Math.sqrt(x.reduce((a, b) => a + b * b, 0)) || 1;
  return Buffer.from(Int8Array.from(x.map(y => Math.max(-127, Math.min(127, Math.round((y / n) * 127))))).buffer);
}
const deBuffer = (b) => new Int8Array(b.buffer, b.byteOffset, b.byteLength);
function producto(a, b) { let s = 0; const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) s += a[i] * b[i]; return s / (127 * 127); }

async function ajustes() {
  const A = BaseAjustes();
  return (await A.findOne({ clave: 'global' }).lean()) || (await A.create({ clave: 'global' })).toObject();
}

async function conexionVectores(aj) {
  if (!aj.conexion || !aj.modelo) return null;
  return require('../../models/ArmadorConexion').findById(aj.conexion).lean();
}

// Vector de una consulta (con caché: la misma búsqueda no se paga dos veces).
async function vectorDe(texto, { fetchImpl } = {}) {
  const aj = await ajustes();
  const con = await conexionVectores(aj);
  if (!con) return null;
  const clave = sha(`emb|${aj.modelo}|${aj.dimensiones}|${texto.trim().toLowerCase()}`);
  const C = IACache();
  const c = await C.findOneAndUpdate({ clave }, { $inc: { aciertos: 1 } }, { new: true }).lean();
  if (c) return deBuffer(Buffer.from(c.respuesta.v, 'base64'));
  const r = await require('../armador/cliente').embeddings(con, aj.modelo, [texto], { dimensions: aj.dimensiones, fetchImpl });
  if (!r.ok) return null;
  const buf = aInt8(r.vectores[0], aj.dimensiones);
  await C.create({ clave, tipo: 'embedding-consulta', respuesta: { v: buf.toString('base64') }, costo: r.tokens * aj.precio / 1e6, venceEl: new Date(Date.now() + 90 * 86400000) }).catch(() => {});
  await gastar(r.tokens * aj.precio / 1e6);
  return deBuffer(buf);
}

async function gastar(usd) {
  if (!usd) return;
  const mes = new Date().toISOString().slice(0, 7);
  const A = BaseAjustes();
  await A.updateOne({ clave: 'global', mes: { $ne: mes } }, { $set: { mes, gastoMes: 0 } });
  await A.updateOne({ clave: 'global' }, { $inc: { gastoMes: usd } });
}

// Un lote de fragmentos sin vector (o con el de otro modelo). Devuelve cuántos quedaron listos.
async function vectorizarLote({ tam = 32, fetchImpl } = {}) {
  const aj = await ajustes();
  const con = await conexionVectores(aj);
  if (!con) return 0;
  const BF = BaseFragmento();
  const lote = await BF.find({ modeloVec: { $ne: aj.modelo } }).select('_id fhash texto').sort({ ambito: 1, updatedAt: 1 }).limit(tam).lean();   // primero lo de los docentes (lo esperan)
  if (!lote.length) return 0;
  // Caché nivel 2: el mismo texto ya vectorizado en otro lado (otro docente subió el mismo libro).
  const iguales = await BF.find({ fhash: { $in: lote.map(x => x.fhash) }, modeloVec: aj.modelo, vec: { $ne: null } }).select('fhash vec').lean();
  const porHuella = new Map(iguales.map(x => [x.fhash, x.vec]));
  const faltan = lote.filter(x => !porHuella.has(x.fhash));
  if (faltan.length) {
    const r = await require('../armador/cliente').embeddings(con, aj.modelo, faltan.map(x => x.texto.slice(0, 6000)), { dimensions: aj.dimensiones, fetchImpl });
    if (!r.ok) throw new Error(r.error);
    faltan.forEach((x, i) => porHuella.set(x.fhash, aInt8(r.vectores[i], aj.dimensiones)));
    await gastar(r.tokens * aj.precio / 1e6);
  }
  await BF.bulkWrite(lote.map(x => ({ updateOne: { filter: { _id: x._id }, update: { $set: { vec: porHuella.get(x.fhash), modeloVec: aj.modelo } } } })));
  return lote.length;
}

// ── Cola ─────────────────────────────────────────────────────────────────────────────────────
let ocupado = false, timer = null, ultimaSync = 0;
async function turno() {
  if (ocupado || mongoose.connection.readyState !== 1) return;
  ocupado = true;
  try {
    if (Date.now() - ultimaSync > 5 * 60 * 1000) { ultimaSync = Date.now(); await sincronizarCuadernillos(); }
    let hechos = 0;
    for (let i = 0; i < 10; i++) { const n = await vectorizarLote(); if (!n) break; hechos += n; }
    if (hechos) setTimeout(despertar, 2000).unref();   // queda más: sigue enseguida, sin acaparar el proceso
  } catch (e) { logger.warn(`base: ${e.message}`); } finally { ocupado = false; }
}
function despertar() { if (!ocupado) setImmediate(() => turno()); }
function iniciar() { if (timer) return; timer = setInterval(turno, 60 * 1000); timer.unref(); despertar(); }

module.exports = { fragmentar, textoCuadernillo, indexarDocumento, indexarLibro, sincronizarCuadernillos, borrarOrigen,
  aInt8, deBuffer, producto, ajustes, vectorDe, vectorizarLote, gastar, iniciar, despertar, turno, sha };
