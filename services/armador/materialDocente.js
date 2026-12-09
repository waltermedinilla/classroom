// Material del profe de cada materia (specs/cuadernillo-fuentes.spec.md, fase C1).
//
// Lo que una o un docente adjuntó en las ACTIVIDADES de su curso (guías, trabajos prácticos, evaluaciones)
// se trae al Armador como si fuera un libro: se evalúa con la IA y lo que sirve se recorta (capturas de
// ejercicios y figuras) y se transcribe (ejercicios) al banco, marcado con origen 'docente' y su materia del
// plan. Así el Redactor lo usa primero al armar el cuadernillo de esa materia.
//
// Nunca entra lo que entregan los alumnos (solo adjuntos de la actividad) ni la base privada del docente.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const PLAN = require('../../config/dcpMaterias');
const FU = require('./fuentes');

const PUB = path.join(__dirname, '../../public');
const RAIZ = path.join(__dirname, '../..');
const DIR_FUENTES = path.join(RAIZ, 'archivos', 'armador', 'fuentes');

const t = (s, n) => String(s == null ? '' : s).trim().slice(0, n);
const sinTilde = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

// Qué adjuntos sirven: PDF, Word/PowerPoint (se pasan a PDF) y fotos.
function clase(nombre, mime) {
  const n = String(nombre || '').toLowerCase(), m = String(mime || '').toLowerCase();
  if (/\.pdf$/.test(n) || m === 'application/pdf') return 'pdf';
  if (/\.(docx?|odt|rtf|pptx?|odp)$/.test(n) || /word|opendocument\.(text|presentation)|presentation|powerpoint|rtf/.test(m)) return 'office';
  if (/\.(png|jpe?g|webp)$/.test(n) || /^image\/(png|jpe?g|webp)$/.test(m)) return 'imagen';
  return null;
}

// ¿Este curso es de esa materia del plan? Por el nombre: «Diseño Sismorresistente 6.° 1.ª» lo es.
function cursoEsDeMateria(nombreCurso, planMateria) {
  const m = PLAN.MATERIAS[planMateria];
  if (!m) return false;
  const c = sinTilde(nombreCurso), n = sinTilde(m.nombre);
  return !!n && (c.includes(n) || (c.length >= 8 && n.includes(c)));
}

const nombreDe = (u) => (u ? ([u.name || u.nombre, u.lastName || u.apellido].filter(Boolean).join(' ') || u.email || '') : '');

function normalizarEvaluacion(r) {
  r = r || {};
  const sirve = r.sirve === true || r.sirve === 'true';
  const cal = Math.max(0, Math.min(5, Math.round(Number(r.calidad) || 0)));
  return { estado: sirve && cal !== 1 ? 'util' : 'descartado', motivo: t(r.motivo, 240) || (sirve ? 'Sirve.' : 'No sirve para el cuadernillo.'),
    codigos: (Array.isArray(r.codigos) ? r.codigos : []).map(x => t(x, 12)).filter(Boolean).slice(0, 12), calidad: cal, fecha: new Date() };
}

// Libros asignados a la materia (confirmados) y material del profe ya traído, más lo que se puede traer.
async function resumen(school, planMateria) {
  const M = modelos();
  const [libros, sugeridos, traidos] = await Promise.all([
    M.Fuente.find({ materias: planMateria }).select('nombre paginas tipo ficha.titulo ficha.autor').sort({ createdAt: 1 }).lean(),
    M.Fuente.find({ 'ficha.materias': planMateria, materias: { $ne: planMateria }, 'origen.url': { $in: ['', null] } }).select('nombre paginas ficha.titulo').lean(),
    M.Fuente.find({ 'origen.planMateria': planMateria, 'origen.school': school }).select('nombre paginas tipo origen').sort({ createdAt: 1 }).lean(),
  ]);
  const ids = traidos.map(f => f._id);
  const [nImg, nEj] = await Promise.all([
    M.BancoImagen.aggregate([{ $match: { 'fuente.id': { $in: ids } } }, { $group: { _id: '$fuente.id', n: { $sum: 1 } } }]),
    M.BancoEjercicio.aggregate([{ $match: { 'fuente.id': { $in: ids } } }, { $group: { _id: '$fuente.id', n: { $sum: 1 } } }]),
  ]);
  const cuenta = (lista) => new Map(lista.map(x => [String(x._id), x.n]));
  const ci = cuenta(nImg), ce = cuenta(nEj);
  const disponibles = await listar(school, planMateria);
  return {
    libros: libros.map(f => ({ id: String(f._id), titulo: (f.ficha && f.ficha.titulo) || f.nombre, autor: (f.ficha && f.ficha.autor) || '', paginas: f.paginas })),
    sugeridos: sugeridos.map(f => ({ id: String(f._id), titulo: (f.ficha && f.ficha.titulo) || f.nombre, paginas: f.paginas })),
    material: traidos.map(f => ({ id: String(f._id), nombre: f.nombre, paginas: f.paginas, docente: f.origen.autor, actividad: f.origen.actividad, curso: f.origen.curso,
      evaluacion: f.origen.evaluacion && f.origen.evaluacion.estado ? f.origen.evaluacion : { estado: 'pendiente' },
      recortes: ci.get(String(f._id)) || 0, ejercicios: ce.get(String(f._id)) || 0 })),
    disponibles: disponibles.filter(d => !d.traido),
  };
}

// Adjuntos de las actividades de los cursos de esa materia en esa escuela (los no traídos todavía, marcados).
async function listar(school, planMateria) {
  const M = modelos();
  const cursos = (await M.Course.find({ school }).select('name').lean()).filter(c => cursoEsDeMateria(c.name, planMateria));
  if (!cursos.length) return [];
  const acts = await M.Activity.find({ course: { $in: cursos.map(c => c._id) }, 'attachments.type': 'file' }).select('title course author attachments createdAt').sort({ createdAt: -1 }).limit(500).lean();
  const autores = await M.User.find({ _id: { $in: [...new Set(acts.map(a => String(a.author)))] } }).select('name lastName nombre apellido email').lean();
  const aut = new Map(autores.map(u => [String(u._id), u])), cur = new Map(cursos.map(c => [String(c._id), c]));
  const ya = new Set((await M.Fuente.find({ 'origen.url': { $gt: '' } }).select('origen.url').lean()).map(f => f.origen.url));
  const vistos = new Set(), out = [];
  for (const a of acts) for (const x of a.attachments || []) {
    if (x.type !== 'file' || !clase(x.name, x.mime) || vistos.has(x.url)) continue;
    vistos.add(x.url);
    const ruta = path.join(PUB, String(x.url).replace(/^\/+/, ''));
    if (!ruta.startsWith(PUB + path.sep)) continue;
    let bytes = 0; try { bytes = fs.statSync(ruta).size; } catch (e) { continue; }
    out.push({ url: x.url, nombre: x.name, clase: clase(x.name, x.mime), bytes, actividad: a.title || '', curso: (cur.get(String(a.course)) || {}).name || '',
      docente: nombreDe(aut.get(String(a.author))), fecha: a.createdAt, traido: ya.has(x.url) });
  }
  return out;
}

// Lo mismo para todas las materias de una escuela de una vez (la tarjeta «Libros y material de cada materia»).
async function resumenEscuela(school, planIds) {
  const M = modelos();
  const ids = planIds.filter(id => PLAN.MATERIAS[id]);
  const [libros, traidos, cursos] = await Promise.all([
    M.Fuente.find({ $or: [{ materias: { $in: ids } }, { 'ficha.materias': { $in: ids }, 'origen.url': { $in: ['', null] } }] }).select('nombre paginas materias ficha.titulo ficha.materias').lean(),
    M.Fuente.find({ 'origen.school': school, 'origen.planMateria': { $in: ids } }).select('nombre origen').lean(),
    M.Course.find({ school }).select('name teachers owner').lean(),
  ]);
  const todas = [...libros, ...traidos].map(f => f._id);
  const [nImg, nEj] = await Promise.all([
    M.BancoImagen.aggregate([{ $match: { 'fuente.id': { $in: todas } } }, { $group: { _id: '$fuente.id', n: { $sum: 1 }, capt: { $sum: { $cond: [{ $eq: ['$tipo', 'captura'] }, 1, 0] } } } }]),
    M.BancoEjercicio.aggregate([{ $match: { 'fuente.id': { $in: todas } } }, { $group: { _id: '$fuente.id', n: { $sum: 1 } } }]),
  ]);
  const ci = new Map(nImg.map(x => [String(x._id), x])), ce = new Map(nEj.map(x => [String(x._id), x.n]));
  const notas = await require('../../models/NotaWeb').find({ planMateria: { $in: ids }, estado: 'ok' }).select('titulo sitioNombre sitio fecha url planMateria').sort({ fecha: -1 }).lean();
  // Adjuntos todavía no traídos, por materia (una sola consulta de actividades).
  const cursosDe = new Map(ids.map(id => [id, cursos.filter(c => cursoEsDeMateria(c.name, id))]));
  const todosCursos = [...new Set([...cursosDe.values()].flat().map(c => String(c._id)))];
  const acts = todosCursos.length ? await M.Activity.find({ course: { $in: todosCursos }, 'attachments.type': 'file' }).select('title course author attachments').sort({ createdAt: -1 }).limit(2000).lean() : [];
  const autores = await M.User.find({ _id: { $in: [...new Set(acts.map(a => String(a.author)))] } }).select('name lastName nombre apellido email').lean();
  const aut = new Map(autores.map(u => [String(u._id), u]));
  const ya = new Set((await M.Fuente.find({ 'origen.url': { $gt: '' } }).select('origen.url').lean()).map(f => f.origen.url));
  const out = {};
  for (const id of ids) {
    const cs = new Set(cursosDe.get(id).map(c => String(c._id)));
    const vistos = new Set(), disp = [], docentes = new Set();
    for (const a of acts) {
      if (!cs.has(String(a.course))) continue;
      const doc = nombreDe(aut.get(String(a.author))); if (doc) docentes.add(doc);
      for (const x of a.attachments || []) {
        if (x.type !== 'file' || !clase(x.name, x.mime) || vistos.has(x.url) || ya.has(x.url)) continue;
        vistos.add(x.url); disp.push({ url: x.url, nombre: x.name, docente: doc, actividad: a.title || '' });
      }
    }
    const lib = (f) => { const i = ci.get(String(f._id)) || { n: 0, capt: 0 }; return { id: String(f._id), titulo: (f.ficha && f.ficha.titulo) || f.nombre, imagenes: i.n - i.capt, capturas: i.capt, ejercicios: ce.get(String(f._id)) || 0 }; };
    out[id] = {
      cursos: cursosDe.get(id).map(c => c.name), docentes: [...docentes].slice(0, 3),
      libros: libros.filter(f => (f.materias || []).includes(id)).map(lib),
      sugeridos: libros.filter(f => !(f.materias || []).includes(id) && ((f.ficha && f.ficha.materias) || []).includes(id)).map(lib),
      material: traidos.filter(f => f.origen.planMateria === id).map(f => ({ ...lib(f), titulo: f.nombre, docente: f.origen.autor, evaluacion: (f.origen.evaluacion && f.origen.evaluacion.estado) || 'pendiente', motivo: (f.origen.evaluacion && f.origen.evaluacion.motivo) || '' })),
      disponibles: disp.slice(0, 40),
      notas: notas.filter(n => n.planMateria === id).slice(0, 5).map(n => ({ id: String(n._id), titulo: n.titulo, sitio: n.sitioNombre || n.sitio, fecha: n.fecha, url: n.url })),
    };
  }
  return out;
}

// Copia los adjuntos elegidos al Armador (sin repetir contenido) y devuelve las fuentes nuevas.
async function traer(urls, { user, school, planMateria }) {
  const M = modelos();
  const PDF = require('./pdf');
  const creadas = [], repetidas = [], problemas = [];
  const permitidos = new Map((await listar(school, planMateria)).map(d => [d.url, d]));
  for (const url of urls) {
    const d = permitidos.get(url);
    if (!d) continue;   // solo adjuntos de actividades de esa materia (nunca cualquier ruta del servidor)
    const ruta = path.join(PUB, String(url).replace(/^\/+/, ''));
    const hash = await FU.hashArchivo(ruta).catch(() => '');
    const ya = hash && await M.Fuente.findOne({ hash }).select('nombre ficha.titulo').lean();
    if (ya) { repetidas.push((ya.ficha && ya.ficha.titulo) || ya.nombre); continue; }
    fs.mkdirSync(DIR_FUENTES, { recursive: true });
    let destino, tipo = d.clase, mime;
    try {
      if (d.clase === 'office') {
        // Word o PowerPoint: se pasa a PDF para poder ver sus páginas y recortarlas.
        destino = path.join(DIR_FUENTES, `${crypto.randomUUID()}.pdf`);
        await require('../conversionOffice').convertirAPdf(ruta, destino);
        tipo = 'pdf'; mime = 'application/pdf';
      } else {
        const ext = d.clase === 'pdf' ? '.pdf' : (path.extname(d.nombre).toLowerCase() || '.jpg');
        destino = path.join(DIR_FUENTES, `${crypto.randomUUID()}${ext}`);
        fs.copyFileSync(ruta, destino);
        mime = d.clase === 'pdf' ? 'application/pdf' : (ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg');
      }
    } catch (e) { problemas.push(`«${d.nombre}»: no se pudo convertir`); continue; }
    const paginas = tipo === 'pdf' ? await PDF.paginas(destino).catch(() => 0) : 1;
    creadas.push(await M.Fuente.create({ nombre: FU.limpiarNombre(d.nombre), archivo: d.nombre, hash, url: path.relative(RAIZ, destino).split(path.sep).join('/'), mime, tipo, paginas,
      bytes: fs.statSync(destino).size, subidoPor: user,
      origen: { url, actividad: d.actividad, curso: d.curso, autor: d.docente, school, planMateria, evaluacion: { estado: 'pendiente' } } }));
  }
  return { creadas, repetidas, problemas };
}

// Una tarea activa con clave, del tipo pedido (o la primera de texto si es para evaluar).
async function tareaActiva(tipos) {
  const M = modelos();
  for (const tp of tipos) {
    const lista = await M.Tarea.find({ activa: true, ...(tp ? { tipo: tp } : { tipo: { $nin: ['imagenes', 'capturas'] } }) }).sort({ createdAt: 1 }).lean();
    for (const ta of lista) { const c = await M.Conexion.findById(ta.conexion).lean(); if (c && c.claveCifrada) return { t: ta, c }; }
  }
  return null;
}
const foto = (tc) => ({ nombre: tc.t.nombre, tipo: tc.t.tipo, modelo: tc.t.modelo, conexion: tc.c.nombre });
const renglon = (f) => ({ fuente: f._id, nombre: f.nombre, desde: 1, hasta: Math.min(f.paginas || 1, 40) });

// Manda a evaluar (un trabajo con todos los archivos). Si `para` es un trabajo de cuadernillo, ese espera.
async function lanzarEvaluar(fuentes, { user, school, planMateria, para }) {
  const M = modelos();
  if (!fuentes.length) return null;
  const tc = await tareaActiva(['cuadernillo', 'control_dcp', null]);
  if (!tc) return null;
  const tr = await M.Trabajo.create({ tarea: tc.t._id, tareaFoto: foto(tc), fuentes: fuentes.map(renglon), destino: { school, planMateria },
    parametros: { accion: 'evaluar', para: para ? String(para) : '' }, lanzadoPor: user });
  if (para) await M.Trabajo.updateOne({ _id: para }, { $addToSet: { espera: tr._id } });
  require('./cola').despertar();
  return tr;
}

// Lo que sirve se recorta como un libro: capturas (ejercicios y figuras) y transcripción de ejercicios.
async function lanzarRecortes(fuentes, { user, school, planMateria, para }) {
  const M = modelos();
  const nuevos = [];
  const cap = await tareaActiva(['capturas']);
  if (cap) nuevos.push(await M.Trabajo.create({ tarea: cap.t._id, tareaFoto: foto(cap), fuentes: fuentes.map(renglon), destino: { school, planMateria },
    parametros: { cantidad: 0, foco: 'Es material que una o un docente dio en clase. Recortá cada ejercicio, consigna o figura que se pueda mostrar tal cual en un cuadernillo.' }, lanzadoPor: user }));
  const conTexto = fuentes.filter(f => f.tipo === 'pdf');
  const ej = conTexto.length && await tareaActiva(['ejercicios']);
  if (ej) nuevos.push(await M.Trabajo.create({ tarea: ej.t._id, tareaFoto: foto(ej), fuentes: conTexto.map(renglon), destino: { school, planMateria },
    parametros: { cantidad: 0 }, lanzadoPor: user }));
  if (para && nuevos.length) await M.Trabajo.updateOne({ _id: para }, { $addToSet: { espera: { $each: nuevos.map(x => x._id) } } });
  if (nuevos.length) require('./cola').despertar();
  return nuevos;
}

function modelos() {
  return {
    Fuente: require('../../models/ArmadorFuente'), Trabajo: require('../../models/ArmadorTrabajo'), Tarea: require('../../models/ArmadorTarea'),
    Conexion: require('../../models/ArmadorConexion'), BancoImagen: require('../../models/BancoImagen'), BancoEjercicio: require('../../models/BancoEjercicio'),
    Course: require('../../models/Course'), Activity: require('../../models/Activity'), User: require('../../models/User'),
  };
}

module.exports = { clase, cursoEsDeMateria, normalizarEvaluacion, resumen, resumenEscuela, listar, traer, lanzarEvaluar, lanzarRecortes };
