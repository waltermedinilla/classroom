// Ideas con IA (specs/ideas-con-ia.spec.md). Solapa "Ideas" de la materia (docente) y la pantalla
// del superadmin (/superadmin/ideas, en routes/superadminIdeas.js).
//
// Módulo `ideas`, de dos ejes: la escuela lo tiene Y el docente está habilitado.

const express  = require('express');
const mongoose = require('mongoose');
const multer   = require('multer');
const path     = require('path');
const fs       = require('fs');
const crypto   = require('crypto');

const Course         = require('../models/Course');
const Activity       = require('../models/Activity');
const DocumentoTexto = require('../models/DocumentoTexto');
const IdeaPerfil     = require('../models/IdeaPerfil');
const IdeaPedido     = require('../models/IdeaPedido');

const { requireAuth }       = require('../middleware/auth');
const { requireModuloPara } = require('../middleware/modulos');
const { logDeRuta }         = require('../middleware/route-log');
const IA     = require('../services/ia/texto');
const I      = require('../services/ideas');
const motor  = require('../services/motor');

const router = express.Router();
router.use(requireAuth, requireModuloPara('ideas'));

const oid = (id) => new mongoose.Types.ObjectId(String(id));
const valido = (id) => mongoose.isValidObjectId(id);
const str = (x) => (x == null ? '' : String(x));

async function materia(req, res, id) {
  if (!valido(id)) { res.status(404).json({ error: 'Materia no encontrada' }); return null; }
  const course = await Course.findById(id).select('name school division owner coTeachers').populate('division', 'name');
  if (!course || !course.dicta(res.locals.user)) { res.status(403).json({ error: 'Acceso denegado' }); return null; }
  return course;
}

const ARCHIVOS = path.join(__dirname, '../public/archivos');
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const d = path.join(ARCHIVOS, String(res_school(req)), 'ideas', String(req.params.courseId));
      fs.mkdirSync(d, { recursive: true }); cb(null, d);
    },
    filename: (req, file, cb) => cb(null, crypto.randomUUID() + path.extname(file.originalname || '').toLowerCase().slice(0, 6)),
  }),
  limits: { fileSize: 25 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, /\.(pdf|docx?|odt|pptx?|txt|md)$/i.test(file.originalname || '')),
});
const res_school = (req) => req.res.locals.user.school;

// GET /ideas/:courseId/data — el perfil de la materia, el estado del programa y lo pedido.
router.get('/:courseId/data', async (req, res) => {
  try {
    const course = await materia(req, res, req.params.courseId);
    if (!course) return;
    const perfil = await IdeaPerfil.findOne({ course: course._id }).lean();
    const programa = perfil && perfil.programa ? await DocumentoTexto.findById(perfil.programa).lean() : null;
    const { actividades, docs } = await I.datosMateria(course);
    const [pedidos, hoy, similares, orientaciones] = await Promise.all([
      IdeaPedido.find({ course: course._id, user: res.locals.user._id }).sort({ createdAt: -1 }).limit(10).select('pedido respuesta estado createdAt activity error').lean(),
      I.pedidosHoy(res.locals.user._id),
      I.similares(course),
      DocumentoTexto.distinct('orientacion', { school: course.school, origen: 'curricular', estado: 'listo' }),
    ]);
    const adjuntos = actividades.flatMap(a => (a.attachments || []).filter(x => x.type === 'file' && /\.(pdf|docx?|odt|pptx?)$/i.test(x.name || x.url))
      .map(x => ({ nombre: x.name, url: x.url, actividad: a.title })));
    res.json({
      materia: course.name, curso: course.division ? course.division.name : '',
      perfil: I.armarPerfil({ programa, actividades }),
      programa: programa ? { nombre: programa.nombre, estado: programa.estado, tieneFicha: !!programa.ficha, tokens: programa.tokens, fichaTokens: programa.fichaTokens, metodo: programa.metodo } : null,
      correcciones: perfil ? perfil.correcciones : '', orientacion: perfil ? perfil.orientacion : '', orientaciones,
      adjuntos: adjuntos.slice(0, 30),
      leidos: { listos: docs.filter(d => d.estado === 'listo').length, total: docs.length },
      pedidos, similares,
      tipos: I.TIPOS, modalidades: I.MODALIDADES,
      ia: IA.configurada(), quedan: Math.max(0, I.topes(res.locals.school).diario - hoy),
    });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo cargar' }); }
});

// POST /ideas/:courseId/programa — subir el programa (PDF/Word) → al motor.
router.post('/:courseId/programa', async (req, res, next) => {
  const course = await materia(req, res, req.params.courseId).catch(next);
  if (!course) return;
  upload.single('archivo')(req, res, async (err) => {
    try {
      if (err || !req.file) return res.status(400).json({ error: 'Subí un PDF o Word de hasta 25 MB.' });
      const url = `/archivos/${course.school}/ideas/${course._id}/${req.file.filename}`;
      const doc = await motor.registrar({ school: course.school, course: course._id, origen: 'programa', nombre: req.file.originalname, url, mime: req.file.mimetype, pedidoPor: res.locals.user._id });
      await IdeaPerfil.updateOne({ course: course._id }, { $set: { school: course.school, programa: doc._id, por: res.locals.user._id } }, { upsert: true });
      res.json({ ok: true });
    } catch (e) { logDeRuta(e, res); res.status(500).json({ error: 'No se pudo subir' }); }
  });
});

// POST /ideas/:courseId/programa/elegir — { url } de un adjunto de una actividad de la materia.
router.post('/:courseId/programa/elegir', async (req, res) => {
  try {
    const course = await materia(req, res, req.params.courseId);
    if (!course) return;
    const url = str((req.body || {}).url);
    const act = await Activity.findOne({ course: course._id, 'attachments.url': url }).select('attachments').lean();
    const adj = act && act.attachments.find(a => a.url === url && a.type === 'file');
    if (!adj) return res.status(400).json({ error: 'Ese archivo no es de esta materia.' });
    const doc = await motor.registrar({ school: course.school, course: course._id, activity: act._id, origen: 'programa', nombre: adj.name, url, mime: adj.mime, pedidoPor: res.locals.user._id });
    if (doc.origen !== 'programa') await DocumentoTexto.updateOne({ _id: doc._id }, { $set: { origen: 'programa', ficha: null } });
    if (doc.estado === 'listo' && doc.origen !== 'programa') { await DocumentoTexto.updateOne({ _id: doc._id }, { $set: { estado: 'pendiente' } }); motor.despertar(); }
    await IdeaPerfil.updateOne({ course: course._id }, { $set: { school: course.school, programa: doc._id, por: res.locals.user._id } }, { upsert: true });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo elegir' }); }
});

// POST /ideas/:courseId/perfil — { correcciones, orientacion }
router.post('/:courseId/perfil', async (req, res) => {
  try {
    const course = await materia(req, res, req.params.courseId);
    if (!course) return;
    const b = req.body || {};
    await IdeaPerfil.updateOne({ course: course._id }, { $set: { school: course.school, correcciones: str(b.correcciones).trim().slice(0, 1000),
      orientacion: str(b.orientacion).trim().slice(0, 120), por: res.locals.user._id } }, { upsert: true });
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});

// POST /ideas/:courseId/pedir — { tipo, tema, modulos, modalidad, indicaciones }
router.post('/:courseId/pedir', async (req, res) => {
  try {
    const course = await materia(req, res, req.params.courseId);
    if (!course) return;
    if (!IA.configurada()) return res.status(503).json({ error: 'La IA todavía no está configurada en el servidor.' });
    const v = I.validarPedido(req.body);
    if (!v.ok) return res.status(400).json({ error: v.error });
    const t = I.topes(res.locals.school);
    if ((await I.pedidosHoy(res.locals.user._id)) >= t.diario) return res.status(429).json({ error: `Llegaste al tope de ${t.diario} pedidos por hoy.` });
    if (!(await I.puedeGastar(course.school))) return res.status(429).json({ error: 'La escuela llegó al tope de gasto de IA de este mes.' });

    const perfil = await IdeaPerfil.findOne({ course: course._id }).lean();
    const programa = perfil && perfil.programa ? await DocumentoTexto.findOne({ _id: perfil.programa, estado: 'listo' }).lean() : null;
    const curricular = perfil && perfil.orientacion ? await DocumentoTexto.findOne({ school: course.school, origen: 'curricular', orientacion: perfil.orientacion, estado: 'listo' }).lean() : null;
    const { actividades } = await I.datosMateria(course);
    const msgs = I.mensajes({ materia: course.name, curso: course.division ? course.division.name : '', orientacion: perfil && perfil.orientacion,
      programa, curricular, dados: actividades.map(a => ({ titulo: a.title })), correcciones: perfil && perfil.correcciones, pedido: v.pedido });
    const r = await IA.pedirJson(msgs, { maxTokens: 2500, temperature: 0.6, timeoutMs: 90000 });
    const p = await IdeaPedido.create({
      school: course.school, course: course._id, user: res.locals.user._id, materia: course.name, pedido: v.pedido,
      conversacion: [{ rol: 'docente', texto: msgs[1].content }, ...(r.ok ? [{ rol: 'ia', texto: JSON.stringify(r.json) }] : [])],
      respuesta: r.ok ? I.normalizarRespuesta(r.json) : null, estado: r.ok ? 'generada' : 'error', error: r.ok ? null : r.error,
      tokensEntrada: r.uso ? r.uso.entrada : 0, tokensSalida: r.uso ? r.uso.salida : 0, costo: r.uso ? r.uso.costo : 0,
    });
    if (!r.ok) return res.status(502).json({ error: r.error });
    res.json({ ok: true, id: String(p._id), respuesta: p.respuesta });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo pedir la actividad' }); }
});

async function pedidoPropio(req, res) {
  if (!valido(req.params.id)) { res.status(404).json({ error: 'No existe.' }); return null; }
  const p = await IdeaPedido.findOne({ _id: req.params.id, user: res.locals.user._id });
  if (!p) { res.status(404).json({ error: 'No existe.' }); return null; }
  const course = await materia(req, res, p.course);
  return course ? { p, course } : null;
}

// POST /ideas/pedido/:id/crear — { respuesta? (editada) } → actividad BORRADOR (oculta), sin la clave.
router.post('/pedido/:id/crear', async (req, res) => {
  try {
    const x = await pedidoPropio(req, res);
    if (!x) return;
    if (x.p.activity) return res.status(409).json({ error: 'Ya la convertiste en actividad.' });
    const r = I.normalizarRespuesta({ ...(x.p.respuesta || {}), ...((req.body || {}).respuesta || {}) });
    const tipo = x.p.pedido.tipo === 'evaluacion' ? 'evaluacion' : x.p.pedido.tipo === 'tp' ? 'tp' : 'tarea';
    const act = await Activity.create({ course: x.course._id, author: res.locals.user._id, title: r.titulo,
      description: I.descripcionActividad(r), type: tipo, points: r.rubrica.length ? 10 : null, visibleOverride: false, availableFrom: new Date() });
    x.p.estado = 'creada'; x.p.activity = act._id; x.p.respuesta = r; await x.p.save();
    res.json({ ok: true, activity: String(act._id) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo crear la actividad' }); }
});

router.post('/pedido/:id/descartar', async (req, res) => {
  try {
    const x = await pedidoPropio(req, res);
    if (!x) return;
    if (x.p.estado === 'generada') { x.p.estado = 'descartada'; await x.p.save(); }
    res.json({ ok: true });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo' }); }
});

// GET /ideas/pedido/:id/word — la actividad completa (con la clave) para el docente, en .doc.
router.get('/pedido/:id/word', async (req, res) => {
  try {
    const x = await pedidoPropio(req, res);
    if (!x) return;
    if (!x.p.respuesta) return res.status(404).send('Ese pedido no tiene respuesta.');
    const r = x.p.respuesta;
    const e = (s) => str(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const html = `<html><head><meta charset="utf-8"><title>${e(r.titulo)}</title></head><body style="font-family:Arial">
<h1>${e(r.titulo)}</h1><p><i>${e(x.course.name)}${x.course.division ? ' · ' + e(x.course.division.name) : ''}</i></p>
${r.objetivo ? `<p><b>Objetivo:</b> ${e(r.objetivo)}</p>` : ''}<h2>Consignas</h2><ol>${r.consignas.map(c => `<li>${e(c)}</li>`).join('')}</ol>
${r.materiales ? `<p><b>Materiales:</b> ${e(r.materiales)}</p>` : ''}${r.tiempo ? `<p><b>Tiempo:</b> ${e(r.tiempo)}</p>` : ''}
${r.rubrica.length ? `<h2>Rúbrica</h2><table border="1" cellpadding="4" style="border-collapse:collapse">${r.rubrica.map(x2 => `<tr><td>${e(x2.criterio)}</td><td>${x2.puntos} pts</td></tr>`).join('')}</table>` : ''}
${r.adaptada ? `<h2>Versión adaptada</h2><p>${e(r.adaptada)}</p>` : ''}
<br style="page-break-before:always"><h2>Clave de respuestas (solo docente)</h2><p>${e(r.clave).replace(/\n/g, '<br>')}</p></body></html>`;
    res.setHeader('Content-Type', 'application/msword; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="actividad-${String(x.p._id).slice(-6)}.doc"`);
    res.send('﻿' + html);
  } catch (err) { logDeRuta(err, res); res.status(500).send('Error'); }
});

module.exports = router;
