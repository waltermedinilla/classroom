// Material de la materia (specs/encuesta-etapa4.spec.md, E4-A).
// Se monta en /material. Los archivos se presuben por /activities/upload-attachment y
// /activities/upload-image (los dos ya exigen gestionar la materia); acá se registra el material.
const express = require('express');
const path = require('path');
const fs = require('fs');
const router = express.Router();

const Course = require('../models/Course');
const Activity = require('../models/Activity');
const Material = require('../models/Material');
const MaterialView = require('../models/MaterialView');
const { requireAuth } = require('../middleware/auth');
const { logAudit } = require('../middleware/audit');
const { logDeRuta } = require('../middleware/route-log');
const { idMalo } = require('../middleware/objectId');
const { moduloActivo } = require('../config/modulos');
const { esUrlDeAdjunto } = require('../public/js/adjuntosActividad');
const M = require('../services/materialMateria');

const ARCHIVOS_BASE = path.join(__dirname, '../public/archivos');

router.use(requireAuth);
router.use((req, res, next) => {
  if (!moduloActivo(res.locals.school, 'material')) return res.status(404).json({ error: 'El material no está habilitado en esta escuela' });
  next();
});

async function cargarCurso(req, res, id) {
  let course = null;
  try { course = await Course.findById(id); } catch { course = null; }
  if (!course) { res.status(404).json({ error: 'Materia no encontrada' }); return null; }
  return course;
}

// GET /material/curso/:courseId — el material agrupado por unidad. Quien gestiona ve las vistas.
router.get('/curso/:courseId', async (req, res) => {
  if (idMalo(req, res, 'Materia no encontrada', { param: 'courseId', como: 'json' })) return;
  try {
    const course = await cargarCurso(req, res, req.params.courseId);
    if (!course) return;
    if (!course.canView(res.locals.user)) return res.status(403).json({ error: 'Sin acceso' });
    const gestiona = course.canManage(res.locals.user);
    const items = await Material.find({ course: course._id }).select('unidad type name mime createdAt').lean();
    let vistas = null;
    if (gestiona && items.length) {
      const alumnos = (course.students || []).map(String);
      const filas = await MaterialView.aggregate([
        { $match: { course: course._id } },
        { $group: { _id: '$material', alumnos: { $addToSet: '$student' } } },
      ]);
      vistas = new Map(filas.map(f => [String(f._id), f.alumnos.filter(s => alumnos.includes(String(s))).length]));
    }
    res.json({
      gestiona,
      grupos: M.agruparPorUnidad(items, { vistas, totalAlumnos: (course.students || []).length }),
      unidades: M.unidadesDe(items),
    });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// POST /material/curso/:courseId { type, url, name, mime, unidad }
router.post('/curso/:courseId', async (req, res) => {
  if (idMalo(req, res, 'Materia no encontrada', { param: 'courseId', como: 'json' })) return;
  try {
    const course = await cargarCurso(req, res, req.params.courseId);
    if (!course) return;
    if (!course.canManage(res.locals.user)) return res.status(403).json({ error: 'Solo quien dicta la materia puede subir material' });
    const v = M.validarMaterial(req.body, { schoolId: String(course.school || 'general'), courseId: String(course._id) });
    if (!v.ok) return res.status(400).json({ error: v.error });
    const m = await Material.create({ ...v.item, course: course._id, school: course.school || null, author: res.locals.user._id });
    logAudit(req, 'material.create',
      [{ type: 'course', id: course._id, name: course.name }],
      { material: String(m._id), tipo: m.type, unidad: m.unidad });
    res.status(201).json({ ok: true, id: String(m._id) });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'No se pudo guardar el material' });
  }
});

async function materialDeGestor(req, res) {
  if (idMalo(req, res, 'Material no encontrado', { como: 'json' })) return null;
  const m = await Material.findById(req.params.id);
  if (!m) { res.status(404).json({ error: 'Material no encontrado' }); return null; }
  const course = await Course.findById(m.course);
  if (!course || !course.canManage(res.locals.user)) { res.status(403).json({ error: 'Sin acceso' }); return null; }
  return { m, course };
}

// PUT /material/:id { name, unidad } — renombrar o moverlo de unidad.
router.put('/:id', async (req, res) => {
  try {
    const r = await materialDeGestor(req, res);
    if (!r) return;
    if (req.body.name !== undefined) {
      const n = String(req.body.name || '').trim().slice(0, 200);
      if (!n) return res.status(400).json({ error: 'El nombre no puede quedar vacío' });
      r.m.name = n;
    }
    if (req.body.unidad !== undefined) r.m.unidad = M.limpiarUnidad(req.body.unidad);
    await r.m.save();
    res.json({ ok: true });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// DELETE /material/:id — el archivo se borra del disco solo si nada más lo usa.
router.delete('/:id', async (req, res) => {
  try {
    const r = await materialDeGestor(req, res);
    if (!r) return;
    const { m, course } = r;
    await Material.deleteOne({ _id: m._id });
    await MaterialView.deleteMany({ material: m._id });
    if (m.type === 'file' && esUrlDeAdjunto(m.url)) {
      const enUso = await Material.exists({ url: m.url }) || await Activity.exists({ 'attachments.url': m.url });
      if (!enUso) {
        try {
          const fp = path.join(ARCHIVOS_BASE, m.url.replace('/archivos/', ''));
          if (fs.existsSync(fp)) fs.unlinkSync(fp);
        } catch {}
      }
    }
    logAudit(req, 'material.delete', [{ type: 'course', id: course._id, name: course.name }], { nombre: m.name });
    res.json({ ok: true });
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// GET /material/:id/abrir — registra que el ALUMNO lo abrió y lo manda al archivo o al vínculo.
router.get('/:id/abrir', async (req, res) => {
  if (idMalo(req, res, 'Material no encontrado')) return;
  try {
    const m = await Material.findById(req.params.id).lean();
    if (!m) return res.status(404).send('Material no encontrado');
    const course = await Course.findById(m.course);
    if (!course || !course.canView(res.locals.user)) return res.status(403).send('Sin acceso');
    if (!course.canManage(res.locals.user)) {
      const ahora = new Date();
      await MaterialView.findOneAndUpdate(
        { material: m._id, student: res.locals.user._id },
        { $setOnInsert: { firstViewedAt: ahora, course: m.course }, $set: { lastViewedAt: ahora }, $inc: { viewCount: 1 } },
        { upsert: true },
      ).catch(() => {});
    }
    // Vuelve a validar al salir: lo guardado ya pasó por validarMaterial, pero un redirect a
    // cualquier cosa es una puerta abierta.
    if (m.type === 'link' ? !M.esVinculo(m.url) : !esUrlDeAdjunto(m.url)) return res.status(400).send('Material inválido');
    res.redirect(m.url);
  } catch (err) {
    logDeRuta(err, res);
    res.status(500).send('Error del servidor');
  }
});

module.exports = router;
