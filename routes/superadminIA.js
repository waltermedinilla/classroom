// Superadmin → Centro de IA (Walter, 2026-12-05: «una sola entrada», maqueta maqueta-centro-ia.png).
// Junta lo que estaba en Ideas IA, Base de conocimiento y Armador IA, ordenado por lo que se quiere
// hacer: Hoy · Cuadernillos (por materia, piloto, trabajos) · Material (libros, DCP, banco) ·
// Escuelas y docentes (uso y topes, base) · Configuración (conexiones, tareas, ajustes).
// Las acciones siguen usando las rutas de siempre (/superadmin/ideas, /armador, /base).
const express  = require('express');
const mongoose = require('mongoose');

const School         = require('../models/School');
const Cuadernillo    = require('../models/Cuadernillo');
const DocumentoTexto = require('../models/DocumentoTexto');
const ArmadorConexion = require('../models/ArmadorConexion');
const ArmadorTarea   = require('../models/ArmadorTarea');
const ArmadorTrabajo = require('../models/ArmadorTrabajo');
const ArmadorFuente  = require('../models/ArmadorFuente');
const BaseConsulta   = require('../models/BaseConsulta');
const { requireAuth }       = require('../middleware/auth');
const { requireSuperAdmin } = require('../middleware/superadmin');
const { logAudit }          = require('../middleware/audit');
const { logDeRuta }         = require('../middleware/route-log');
const IA    = require('../services/ia/texto');
const I     = require('../services/ideas');
const ocrP  = require('../services/motor/ocrProveedor');
const PLAN  = require('../config/dcpMaterias');
const PIL   = require('../services/armador/piloto');
const BI    = require('../services/base/indice');
const ideas = require('./superadminIdeas');

const router = express.Router();
router.use(requireAuth, requireSuperAdmin);
const valido = (id) => mongoose.isValidObjectId(id);
const r2 = (n) => Math.round((n || 0) * 100) / 100;

// Iconos del menú lateral. Va como tabla *_ICONOS para que tools/iconos.js los encuentre
// y la fuente los incluya (si falta uno, se ve la PALABRA en lugar del dibujo).
const SECCION_ICONOS = {
  hoy: 'today', materias: 'auto_stories', piloto: 'smart_toy', trabajos: 'play_circle',
  libros: 'menu_book', dcp: 'account_balance', banco: 'photo_library',
  uso: 'monitoring', base: 'travel_explore',
  conexiones: 'key', tareas: 'task_alt', ajustes: 'tune',
};

// Secciones del menú lateral: [id, grupo, título, icono].
const SECCIONES = [
  ['hoy', '', 'Hoy'],
  ['materias', 'Cuadernillos', 'Por materia'], ['piloto', 'Cuadernillos', 'Piloto automático'], ['trabajos', 'Cuadernillos', 'Trabajos'],
  ['libros', 'Material', 'Libros y archivos'], ['dcp', 'Material', 'Diseños curriculares'], ['banco', 'Material', 'Banco de imágenes'],
  ['uso', 'Escuelas y docentes', 'Uso y topes'], ['base', 'Escuelas y docentes', 'Base de conocimiento'],
  ['conexiones', 'Configuración', 'Conexiones y modelos'], ['tareas', 'Configuración', 'Tareas'], ['ajustes', 'Configuración', 'Ajustes'],
].map(x => [...x, SECCION_ICONOS[x[0]]]);

const inicioMes = () => { const d = new Date(`${require('../services/libroTemas').hoyEscuela()}T03:00:00.000Z`); d.setUTCDate(1); return d; };

// Lo que necesita atención, para «Hoy» y para el número del menú.
async function paraHacer() {
  const desde24 = new Date(Date.now() - 24 * 3600 * 1000);
  const [revision, piloto, escuelas, pendDcp, librosSinAsignar, trabajosError, conexiones] = await Promise.all([
    Cuadernillo.find({ course: null, estado: 'revision' }).select('titulo planMateria school controlDcp.porcentaje').sort({ updatedAt: -1 }).lean(),
    PIL.piloto(),
    School.find().select('name modules.ideas').lean(),
    DocumentoTexto.countDocuments({ origen: 'curricular', estado: 'listo', indice: { $in: ['', 'error'] } }),
    ArmadorFuente.find({ $or: [{ escuelas: { $exists: false } }, { escuelas: { $size: 0 } }] }).select('nombre').lean(),
    ArmadorTrabajo.find({ estado: 'error', piloto: { $ne: true }, createdAt: { $gte: desde24 } }).select('tareaFoto error').lean(),
    ArmadorConexion.find().select('nombre probadoOk probadoEn probadoMsg claveFin').lean(),
  ]);
  const items = [];
  if (revision.length) items.push({ tipo: 'revisar', icono: 'auto_stories', color: 'az', titulo: `${revision.length} cuadernillo${revision.length > 1 ? 's esperan' : ' espera'} tu revisión`,
    detalle: revision.slice(0, 3).map(c => c.titulo + (c.controlDcp && c.controlDcp.porcentaje != null ? ` (${c.controlDcp.porcentaje} % DCP)` : '')).join(', ') + (revision.length > 3 ? '…' : ''),
    accion: 'Revisar', ir: 'materias', filtro: 'revisar' });
  for (const x of piloto.cola.filter(x => x.estado === 'frenada')) items.push({ tipo: 'frenada', icono: 'warning', color: 'no', titulo: `${PLAN.nombreConEspecialidad(x.planMateria)} quedó frenada en el piloto`, detalle: x.mensaje, accion: 'Ver y reintentar', ir: 'piloto' });
  for (const e of escuelas) {
    if (!(e.modules && e.modules.ideas && e.modules.ideas.enabled)) continue;
    const t = I.topes(e);
    if (!t.mensualUsd) continue;
    const c = await I.consumoMes(e._id);
    if (c.total >= t.mensualUsd * 0.8) items.push({ tipo: 'tope', icono: 'hourglass_top', color: 'am', titulo: `${e.name} llegó al ${Math.round(c.total / t.mensualUsd * 100)} % de su tope mensual`,
      detalle: `US$ ${c.total.toFixed(2)} de US$ ${t.mensualUsd}`, accion: 'Ajustar tope', ir: 'uso', escuela: String(e._id) });
  }
  if (pendDcp) items.push({ tipo: 'dcp', icono: 'description', color: 'ok', titulo: `${pendDcp} DCP sin indexar en la base`, detalle: 'Ya están leídos; falta sumarlos a la base de la provincia.', accion: 'Indexar', ir: 'ajustes' });
  if (librosSinAsignar.length) items.push({ tipo: 'libros', icono: 'menu_book', color: 'vi', titulo: `${librosSinAsignar.length} libro${librosSinAsignar.length > 1 ? 's' : ''} sin asignar a ninguna escuela`,
    detalle: librosSinAsignar.slice(0, 3).map(l => l.nombre).join(', '), accion: 'Asignar', ir: 'libros' });
  if (trabajosError.length) items.push({ tipo: 'trabajos', icono: 'error', color: 'no', titulo: `${trabajosError.length} trabajo${trabajosError.length > 1 ? 's' : ''} con error en las últimas 24 horas`,
    detalle: trabajosError.slice(0, 2).map(t => `${t.tareaFoto.nombre}: ${t.error}`).join(' · ').slice(0, 200), accion: 'Ver', ir: 'trabajos' });
  for (const c of conexiones) if (c.probadoEn && !c.probadoOk) items.push({ tipo: 'conexion', icono: 'key_off', color: 'no', titulo: `La conexión «${c.nombre}» no funciona`, detalle: c.probadoMsg, accion: 'Revisar', ir: 'conexiones' });
  if (!conexiones.length) items.push({ tipo: 'conexion', icono: 'key', color: 'az', titulo: 'Todavía no cargaste ninguna conexión de IA', detalle: 'Es el primer paso para el Armador, el piloto y la búsqueda por significado.', accion: 'Cargar', ir: 'conexiones' });
  return { items, revision: revision.length, piloto, conexiones };
}

// GET /superadmin/ia?s=<sección>&escuela=<id>
async function revisarDe(escuela, global) {
  const n = escuela ? await Cuadernillo.countDocuments({ school: escuela._id, course: null, estado: 'revision' }) : global;
  return n ? `${n} para revisar` : '';
}
router.get('/', async (req, res) => {
  try {
    const s = SECCIONES.some(x => x[0] === req.query.s) ? req.query.s : 'hoy';
    const { escuelas, escuela } = await ideas.escuelaElegida(req);
    const ph = await paraHacer();
    const datos = escuela && ['uso', 'dcp'].includes(s) ? await ideas.datosIdeas(escuela, req.query.docente) : null;
    res.render('superadmin/ia', {
      activePage: 'ia', seccion: s, secciones: SECCIONES, escuelas, escuela, datos, iaConfigurada: IA.configurada(), ocrProveedor: ocrP.configurado(),
      tipos: I.TIPOS, docenteFiltro: valido(req.query.docente) ? String(req.query.docente) : '',
      // «N para revisar» de la escuela elegida (el filtro de la vista es por escuela; antes contaba todas).
      insignias: { hoy: ph.items.length, materias: await revisarDe(escuela, ph.revision), piloto: ph.piloto.encendido ? 'on' : '' },
    });
  } catch (err) { logDeRuta(err, res); res.status(500).send('Error del servidor'); }
});

// Hoy: indicadores, lo que hay para hacer, el piloto y el gasto del mes por concepto.
// Barra de estado de todas las secciones (centroIA.js la consulta cada pocos segundos): qué está
// corriendo, si el último trabajo falló, y si el piloto está esperando y por qué.
router.get('/estado', async (req, res) => {
  try {
    const sel = 'tarea tareaFoto destino parametros estado pasos avance costo error inicio fin createdAt piloto';
    const [corriendos, enCola, ultimo, p] = await Promise.all([
      ArmadorTrabajo.find({ estado: 'corriendo' }).select(sel).sort({ inicio: 1 }).limit(8).lean(),
      ArmadorTrabajo.countDocuments({ estado: 'cola' }),
      ArmadorTrabajo.findOne({ estado: { $in: ['listo', 'error', 'cancelado'] } }).select(sel).sort({ fin: -1, updatedAt: -1 }).lean(),
      PIL.piloto(),
    ]);
    const vista = (t) => t && {
      id: String(t._id), estado: t.estado, tarea: (t.tareaFoto || {}).nombre || '', modelo: (t.tareaFoto || {}).modelo || '', tipo: (t.tareaFoto || {}).tipo || '',
      materia: t.destino && t.destino.planMateria ? PLAN.nombreConEspecialidad(t.destino.planMateria) : '',
      planMateria: (t.destino && t.destino.planMateria) || '',
      accion: t.parametros && ['completar', 'temario'].includes(t.parametros.accion) ? t.parametros.accion : '',
      pasos: (t.pasos || []).length, hechos: (t.pasos || []).filter(x => x.estado === 'hecho').length,
      paso: ((t.pasos || []).find(x => x.estado === 'actual' || x.estado === 'error') || {}).texto || '',
      avance: t.avance || 0, costo: t.costo || 0, error: t.error || '', inicio: t.inicio, fin: t.fin, piloto: !!t.piloto,
    };
    res.json({
      // Puede haber varios a la vez (ARMADOR_A_LA_VEZ): el más viejo va arriba, los demás como «También».
      corriendo: vista(corriendos[0]), otros: corriendos.slice(1).map(vista), enCola, ultimo: vista(ultimo),
      // Cómo quedó en la fila del piloto la materia del último trabajo (para ofrecer reintentar o saltear).
      ultimoEnFila: ultimo && ultimo.piloto && ultimo.destino ? ((p.cola || []).find(x => x.planMateria === ultimo.destino.planMateria) || {}).estado || '' : '',
      piloto: { encendido: !!p.encendido, configurado: !!(p.school && p.tareaRedactor && p.tareaControl), estadoTexto: p.estadoTexto || '',
        pausadoHasta: p.pausadoHasta, horaDesde: p.horaDesde, horaHasta: p.horaHasta, enHorario: PIL.enHorario(p, new Date()),
        fila: (p.cola || []).filter(x => x.estado === 'fila').length },
    });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo' }); }
});

router.get('/hoy', async (req, res) => {
  try {
    const { items, piloto, conexiones } = await paraHacer();
    const mes = inicioMes();
    const escuelas = await School.find().select('name modules.ideas').lean();
    let ideasUsd = 0, fichas = 0, ocr = 0, libro = 0, base = 0, conPlan = 0, enBiblioteca = 0;
    for (const e of escuelas) {
      const c = await I.consumoMes(e._id);
      ideasUsd += c.ideas; fichas += c.fichas; ocr += c.ocr; libro += c.libro; base += c.base || 0;
      const sectores = ((e.modules && e.modules.ideas && e.modules.ideas.sectores) || []).filter(x => PLAN.SECTORES[x]);
      const ids = sectores.flatMap(x => PLAN.SECTORES[x].materias.map(m => m.id));
      conPlan += ids.length;
      if (ids.length) enBiblioteca += (await Cuadernillo.distinct('planMateria', { school: e._id, course: null, estado: 'biblioteca', planMateria: { $in: ids } })).length;
    }
    const arm = await ArmadorTrabajo.aggregate([{ $match: { createdAt: { $gte: mes } } }, { $group: { _id: null, c: { $sum: '$costo' } } }]);
    const aj = await BI.ajustes();
    const vectores = aj.mes === new Date().toISOString().slice(0, 7) ? aj.gastoMes || 0 : 0;
    const armador = arm[0] ? arm[0].c : 0;
    const conceptos = [['Ideas de los docentes', ideasUsd], ['Preguntas a la base', base], ['Armador y piloto', armador], ['Fichas y OCR de documentos', fichas + ocr], ['Libro de temas', libro], ['Vectores de la base', vectores]]
      .map(([n, v]) => ({ nombre: n, usd: r2(v) })).filter(x => x.usd > 0 || ['Ideas de los docentes', 'Armador y piloto'].includes(x.nombre));
    const enCurso = piloto.cola.find(x => ['armando', 'controlando', 'completando'].includes(x.estado));
    const hoyInicio = new Date(`${require('../services/libroTemas').hoyEscuela()}T03:00:00.000Z`);
    const pilotoSchool = piloto.school ? await School.findById(piloto.school).select('name').lean() : null;
    res.json({
      kpis: { gastoMes: r2(conceptos.reduce((a, c) => a + c.usd, 0)), materias: enBiblioteca, materiasPlan: conPlan,
        revision: items.find(x => x.tipo === 'revisar') ? (await Cuadernillo.countDocuments({ course: null, estado: 'revision' })) : 0,
        conexionesOk: conexiones.filter(c => c.probadoOk).length, conexiones: conexiones.length },
      items, conceptos,
      piloto: { encendido: piloto.encendido, escuela: pilotoSchool ? pilotoSchool.name : '', sectores: piloto.sectores, estadoTexto: piloto.estadoTexto,
        enCurso: enCurso ? { nombre: PLAN.nombreConEspecialidad(enCurso.planMateria), estado: enCurso.estado, vueltas: enCurso.vueltas } : null,
        hoy: piloto.cola.filter(x => x.terminadoEl && x.terminadoEl >= hoyInicio && x.estado === 'revisar').length, maxDia: piloto.maxDia, topeDiaUsd: piloto.topeDiaUsd,
        gastoHoy: r2((await ArmadorTrabajo.aggregate([{ $match: { piloto: true, createdAt: { $gte: hoyInicio } } }, { $group: { _id: null, c: { $sum: '$costo' } } }]))[0]?.c || 0) },
    });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo cargar' }); }
});

// Por materia: una fila por materia del plan de la escuela, con su recorrido y estado.
router.get('/materias', async (req, res) => {
  try {
    const { escuela } = await ideas.escuelaElegida(req);
    if (!escuela) return res.json({ escuela: null, materias: [], otros: [] });
    const sid = escuela._id;
    const mod = (escuela.modules && escuela.modules.ideas) || {};
    const sectores = (mod.sectores || []).filter(x => PLAN.SECTORES[x]);
    const preparando = new Set(mod.cuadernilloPreparando || []);
    const [libs, curriculares, piloto, tareaRed] = await Promise.all([
      Cuadernillo.find({ school: sid, course: null }).select('titulo estado planMateria materiaClave controlDcp.porcentaje version updatedAt').sort({ updatedAt: -1 }).lean(),
      DocumentoTexto.find({ school: sid, origen: 'curricular' }).select('orientacion nombre url').lean(),
      PIL.piloto(),
      ArmadorTarea.exists({ tipo: 'cuadernillo', activa: true }),
    ]);
    const copias = await Cuadernillo.aggregate([{ $match: { school: sid, base: { $in: libs.map(b => b._id) } } }, { $group: { _id: '$base', n: { $sum: 1 }, docentes: { $addToSet: '$owner' } } }]);
    const nCop = new Map(copias.map(c => [String(c._id), c]));
    const pil = String(piloto.school || '') === String(sid) ? new Map(piloto.cola.map(x => [x.planMateria, x])) : new Map();
    const sinT = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const materias = [];
    for (const secId of sectores) {
      const S = PLAN.SECTORES[secId];
      const dcp = curriculares.find(d => sinT(d.orientacion + ' ' + d.nombre).includes(S.claveDcp));
      for (const m of S.materias) {
        const propios = libs.filter(b => b.planMateria === m.id);
        const lib = propios.find(b => b.estado === 'biblioteca'), rev = propios.find(b => b.estado === 'revision');
        const p = pil.get(m.id);
        let estado = 'pendiente', paso = 0;
        if (lib) { estado = 'biblioteca'; paso = 4; }
        else if (p && ['armando', 'controlando', 'completando'].includes(p.estado)) { estado = 'piloto'; paso = { armando: 1, controlando: 2, completando: 3 }[p.estado]; }
        else if (rev) { estado = 'revisar'; paso = 3; }
        else if (p && p.estado === 'frenada') estado = 'frenada';
        else if (p && p.estado === 'fila') estado = 'fila';
        else if (preparando.has(m.id)) estado = 'preparando';
        const c = lib || rev;
        const cop = c ? nCop.get(String(c._id)) : null;
        materias.push({ id: m.id, nombre: m.nombre, anio: m.anio, sector: S.nombre, sectorId: secId, campo: PLAN.CAMPOS[m.campo], pagina: m.pagina,
          dcpUrl: dcp ? `${dcp.url}#page=${m.pagina}` : '', estado, paso, pilotoEstado: p ? p.estado : '', pilotoMensaje: p ? p.mensaje : '', vueltas: p ? p.vueltas : 0,
          cuadernillo: c ? { id: String(c._id), titulo: c.titulo, estado: c.estado, materiaClave: c.materiaClave } : null,
          dcp: c && c.controlDcp ? c.controlDcp.porcentaje : (p ? p.dcp : null), docentes: cop ? cop.docentes.filter(Boolean).length : 0, preparando: preparando.has(m.id),
          // Más de un borrador de la misma materia (p. ej. armado dos veces): se avisa en la fila.
          borradores: propios.filter(b => b.estado === 'revision').length });
      }
    }
    const conPlan = new Set(materias.map(m => m.id));
    const otros = libs.filter(b => !b.planMateria || !conPlan.has(b.planMateria)).map(b => ({ id: String(b._id), titulo: b.titulo, estado: b.estado, materiaClave: b.materiaClave,
      planMateria: b.planMateria ? PLAN.nombreConEspecialidad(b.planMateria) : '', docentes: ((nCop.get(String(b._id)) || {}).docentes || []).filter(Boolean).length }));
    res.json({ escuela: { id: String(sid), nombre: escuela.name, cuadernilloActivo: !!mod.cuadernillo },
      sectores: Object.entries(PLAN.SECTORES).map(([id, x]) => ({ id, nombre: x.nombre, activo: sectores.includes(id) })),
      materias, otros, puedeArmar: !!tareaRed, pilotoAqui: String(piloto.school || '') === String(sid) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo cargar' }); }
});

// «Armar ahora» una materia: lanza un trabajo con la primera tarea activa de tipo cuadernillo
// (o la del piloto, si la tiene). Queda en revisión como siempre.
router.post('/armar', async (req, res) => {
  try {
    const { escuela, planMateria } = req.body || {};
    if (!valido(escuela) || !PLAN.MATERIAS[planMateria]) return res.status(400).json({ error: 'Datos no válidos' });
    if (await Cuadernillo.exists({ school: escuela, course: null, planMateria })) return res.status(400).json({ error: 'Esa materia ya tiene cuadernillo en la escuela.' });
    const piloto = await PIL.piloto();
    const t = (piloto.tareaRedactor && await ArmadorTarea.findOne({ _id: piloto.tareaRedactor, activa: true }).lean()) || await ArmadorTarea.findOne({ tipo: 'cuadernillo', activa: true }).sort({ createdAt: 1 }).lean();
    if (!t) return res.status(400).json({ error: 'Creá primero una tarea «Armar cuadernillo» (Configuración → Tareas).' });
    const con = await ArmadorConexion.findById(t.conexion).lean();
    if (!con || !con.claveCifrada) return res.status(400).json({ error: 'La conexión de esa tarea no tiene clave.' });
    const tr = await ArmadorTrabajo.create({ tarea: t._id, tareaFoto: { nombre: t.nombre, tipo: t.tipo, modelo: t.modelo, conexion: con.nombre },
      destino: { school: escuela, planMateria }, parametros: { paginas: piloto.paginas || 20, plantilla: piloto.plantilla || 'revista', enfoque: 'equilibrado' }, lanzadoPor: res.locals.user._id });
    require('../services/armador/cola').despertar();
    logAudit(req, 'armador.trabajo', [], { tarea: t.nombre, tipo: t.tipo, planMateria });
    res.json({ ok: true, trabajo: String(tr._id) });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo lanzar' }); }
});

router.SECCIONES = SECCIONES;
module.exports = router;
