// Motor de documentos (specs/motor-documentos.spec.md): registrar archivos, procesarlos en
// segundo plano de a uno, y armar su ficha con IA una sola vez.
//
// La cola vive en Mongo (DocumentoTexto.estado) y no en memoria: sobrevive a un reinicio y los
// 2 workers de PM2 se reparten el trabajo sin pisarse (cada uno "toma" un documento con un
// findOneAndUpdate atómico). Cada worker procesa de a UNO.

const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const DocumentoTexto = require('../../models/DocumentoTexto');
const logger = require('../../config/logger');
const E = require('./extraer');
const M = require('./limpiar');
const IA = require('../ia/texto');

const PUBLIC = path.join(__dirname, '../../public');
const ARCHIVOS = path.join(PUBLIC, 'archivos');
const MAX_SECCION_FICHA = 6000;   // tokens del Markdown que se le mandan a la IA para la ficha

// La ruta en disco de un adjunto, SOLO si está dentro de public/archivos (nada de "../").
// Los archivos propios de la base de conocimiento de un docente viven fuera de public/
// ('archivos/base/…', sin barra inicial): no se pueden bajar por URL (B4).
const PRIVADOS = path.join(__dirname, '../../archivos/base');
function rutaDe(url) {
  if (/^archivos\/base\//.test(String(url || ''))) {
    const r = path.resolve(__dirname, '../..', String(url));
    return r.startsWith(PRIVADOS + path.sep) && fs.existsSync(r) ? r : null;
  }
  if (!/^\/archivos\//.test(String(url || ''))) return null;
  const r = path.resolve(PUBLIC, '.' + decodeURIComponent(url.split('?')[0]));
  return r.startsWith(ARCHIVOS + path.sep) && fs.existsSync(r) ? r : null;
}

// Registra un archivo para procesar. Idempotente por (escuela, url).
async function registrar({ school, course = null, activity = null, origen, orientacion = '', nombre = '', url, mime = '', pedidoPor = null }) {
  if (!school || !url || !E.tipoDe(nombre || url, mime)) return null;
  const doc = await DocumentoTexto.findOneAndUpdate(
    { school, url },
    { $setOnInsert: { school, course, activity, origen, orientacion, nombre, url, mime, pedidoPor, estado: 'pendiente' } },
    { upsert: true, new: true });
  despertar();
  return doc;
}

// Los adjuntos de archivo de una actividad (al crearla, o al pedirlo el superadmin: D-M2).
async function registrarAdjuntos(activity, school) {
  let n = 0;
  for (const a of activity.attachments || []) {
    if (a.type !== 'file') continue;
    if (await registrar({ school, course: activity.course, activity: activity._id, origen: 'actividad', nombre: a.name, url: a.url, mime: a.mime })) n++;
  }
  return n;
}

// ── Ficha (M2) ───────────────────────────────────────────────────────────────────────────────

const INSTRUCCION_FICHA = {
  programa: 'Es el PROGRAMA de una materia de una escuela secundaria técnica de Mendoza. Devolvé JSON: '
    + '{"materia":"","anio":"","ejes":[{"nombre":"","contenidos":["..."]}],"capacidades":["..."],"criterios":["..."]}. '
    + 'Contenidos en frases cortas. Sin inventar nada que no esté.',
  curricular: 'Es un DISEÑO CURRICULAR oficial. Devolvé JSON: {"orientacion":"","espacios":[{"nombre":"","anio":"","ejes":["..."]}],"capacidades":["..."]}. Breve.',
  actividad: 'Es una ACTIVIDAD o guía que un docente dio a sus alumnos. Devolvé JSON: '
    + '{"tema":"","tipo":"tp|evaluacion|clase|guia|otro","consignas":["una línea cada una"],"nivel":""}. Breve.',
  unidad: 'Es una UNIDAD de inglés. Devolvé JSON: {"tema":"","vocabulario":["..."],"gramatica":["..."],"funciones":["..."]}. Breve.',
};

async function hacerFicha(doc, { puedeGastar = async () => true } = {}) {
  if (!IA.configurada() || !doc.markdown || !INSTRUCCION_FICHA[doc.origen]) return false;   // 'base': sin ficha
  if (!(await puedeGastar(doc.school))) return false;
  // Lo justo: si el documento es largo, títulos + primeras secciones hasta el límite.
  let texto = '', tok = 0;
  for (const s of doc.secciones || []) {
    if (tok + s.tokens > MAX_SECCION_FICHA) { texto += `\n## ${s.titulo}\n(…)`; continue; }
    texto += `\n## ${s.titulo}\n${s.texto}`; tok += s.tokens;
  }
  const r = await IA.pedirJson([
    { role: 'system', content: 'Resumís documentos escolares en fichas JSON compactas, en castellano. ' + INSTRUCCION_FICHA[doc.origen] },
    { role: 'user', content: texto.trim().slice(0, MAX_SECCION_FICHA * 4) },
  ], { maxTokens: 900, temperature: 0.1 });
  if (!r.ok) { doc.detalle = `Ficha: ${r.error}`; return false; }
  doc.ficha = r.json; doc.fichaTokens = M.estimarTokens(JSON.stringify(r.json)); doc.fichaCosto = r.uso.costo;
  return true;
}

// ── Procesar ─────────────────────────────────────────────────────────────────────────────────

async function procesar(doc, opts = {}) {
  const ruta = rutaDe(doc.url);
  let paginasLeidas = null;
  if (!ruta) { doc.estado = 'error'; doc.detalle = 'El archivo ya no está.'; return doc.save(); }
  try {
    doc.hash = await E.hashDe(ruta);
    // El mismo archivo ya procesado en otro lado: se copia (no se gasta ni un token).
    const igual = await DocumentoTexto.findOne({ hash: doc.hash, estado: 'listo', _id: { $ne: doc._id } }).lean();
    if (igual) {
      Object.assign(doc, { estado: 'listo', metodo: igual.metodo, paginas: igual.paginas, markdown: igual.markdown,
        secciones: igual.secciones, tokens: igual.tokens, ficha: igual.ficha, fichaTokens: igual.fichaTokens, detalle: 'copiado de un archivo igual' });
    } else {
      const r = await E.extraer(ruta, { nombre: doc.nombre, mime: doc.mime });
      if (r.noSoportado) { doc.estado = 'noSoportado'; }
      else if (r.muyGrande) { doc.estado = 'error'; doc.detalle = 'Archivo demasiado grande.'; }
      else if (r.sinHerramienta) { doc.estado = 'sinHerramienta'; doc.detalle = r.sinHerramienta; }
      else {
        const md = M.limpiar(r.paginas);
        doc.metodo = r.metodo; doc.paginas = r.paginas.length;
        doc.markdown = md; doc.secciones = M.secciones(md); doc.tokens = M.estimarTokens(md);
        // D-M1: OCR local pobre → OCR del proveedor, si está configurado y hay tope.
        if (r.calidad && r.calidad.pobre && /tesseract/.test(r.metodo)) {
          doc.detalle = `OCR local pobre (${r.calidad.porPagina} car./pág.)`;
          const prov = require('./ocrProveedor');
          if (prov.configurado() && opts.puedeOcr && (await opts.puedeOcr(doc.school))) {
            const o = await prov.ocr(ruta).catch(() => null);
            if (o && o.paginas) {
              const md2 = M.limpiar(o.paginas);
              Object.assign(doc, { metodo: 'proveedor', markdown: md2, secciones: M.secciones(md2), tokens: M.estimarTokens(md2), ocrCosto: o.costo || 0, detalle: 'OCR del proveedor' });
              paginasLeidas = o.paginas;
            }
          }
        }
        doc.estado = doc.markdown.replace(/\s/g, '').length < 40 ? 'sinTexto' : 'listo';
        if (doc.estado === 'listo') await hacerFicha(doc, opts);
        if (!paginasLeidas) paginasLeidas = r.paginas;
      }
    }
  } catch (e) {
    doc.estado = 'error'; doc.detalle = String(e.message || e).slice(0, 200);
  }
  doc.procesadoEl = new Date();
  // Base de conocimiento: los DCP (base de la provincia) y los archivos propios de los docentes se
  // parten en fragmentos con su página. Sin IA; si falla, el documento queda igual.
  if (doc.estado === 'listo' && ['curricular', 'base'].includes(doc.origen)) {
    doc.indice = 'pendiente';
    await doc.save();
    try { await require('../base/indice').indexarDocumento(doc, paginasLeidas); doc.indice = 'listo'; }
    catch (e) { doc.indice = 'error'; logger.warn(`base: ${e.message}`); }
  }
  return doc.save();
}

// ── La cola ──────────────────────────────────────────────────────────────────────────────────

let trabajando = false, timer = null, opcionesCola = {};
function despertar() { if (!trabajando) setImmediate(() => turno().catch(e => logger.warn(`motor: ${e.message}`))); }

async function turno() {
  if (trabajando || mongoose.connection.readyState !== 1) return;
  trabajando = true;
  try {
    // Un "procesando" de hace más de 10 minutos quedó colgado (reinicio): vuelve a la fila.
    await DocumentoTexto.updateMany({ estado: 'procesando', updatedAt: { $lt: new Date(Date.now() - 10 * 60 * 1000) } }, { $set: { estado: 'pendiente' } });
    for (let i = 0; i < 20; i++) {
      const doc = await DocumentoTexto.findOneAndUpdate({ estado: 'pendiente' }, { $set: { estado: 'procesando' } }, { sort: { createdAt: 1 }, new: true });
      if (!doc) break;
      await procesar(doc, opcionesCola);
    }
  } finally { trabajando = false; }
}

// La arranca server.js. `opciones` trae los frenos de gasto (topes de la escuela).
function iniciar(opciones = {}) {
  opcionesCola = opciones;
  if (timer) return;
  timer = setInterval(() => turno().catch(e => logger.warn(`motor: ${e.message}`)), 30 * 1000);
  timer.unref();
  despertar();
}

// Reintentar la ficha de los que quedaron sin ella (por ejemplo, porque no había clave).
async function completarFichas(school, opts = opcionesCola) {
  const docs = await DocumentoTexto.find({ school, estado: 'listo', ficha: null }).limit(50);
  let n = 0;
  for (const d of docs) { if (await hacerFicha(d, opts)) { await d.save(); n++; } }
  return n;
}

module.exports = { registrar, registrarAdjuntos, procesar, iniciar, despertar, completarFichas, rutaDe, INSTRUCCION_FICHA };
