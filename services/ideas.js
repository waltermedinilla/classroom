// Ideas con IA (specs/ideas-con-ia.spec.md): perfil de la materia, pedir una actividad,
// similares, y el consumo/topes (D3). Usa el motor de documentos para no mandar archivos
// enteros: a la IA va la ficha del programa + 1 o 2 secciones relevantes + títulos.
//
// ⚠️ Privacidad: acá NUNCA se lee nada de alumnos (entregas, notas, nombres). Solo materiales y
// títulos de actividades del docente. tests/unit/ideas.test.js inspecciona lo que se manda.

const mongoose = require('mongoose');
const Course = require('../models/Course');
const Activity = require('../models/Activity');
const School = require('../models/School');
const DocumentoTexto = require('../models/DocumentoTexto');
const IdeaPedido = require('../models/IdeaPedido');
const LibroIAPedido = require('../models/LibroIAPedido');
const BaseConsulta = require('../models/BaseConsulta');
const IA = require('./ia/texto');
const M = require('./motor/limpiar');
const L = require('./libroTemas');
const X = require('./ideasEjercicios');

const str = (x) => (x == null ? '' : String(x));
const norm = (s) => str(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const palabras = (s) => [...new Set(norm(s).split(/[^a-z0-9ñ]+/).filter(w => w.length > 3))];

const TIPOS = X.TIPOS_ACTIVIDAD;
const MODALIDADES = ['Individual', 'De a 2', 'Grupal', 'En máquina', 'En papel'];

// ── Consumo y topes (D3) ─────────────────────────────────────────────────────────────────────

const inicioMes = (ahora = new Date()) => { const h = L.hoyEscuela(ahora); return new Date(`${h.slice(0, 7)}-01T03:00:00.000Z`); };
const inicioDia = (ahora = new Date()) => new Date(`${L.hoyEscuela(ahora)}T03:00:00.000Z`);

async function consumoMes(school, ahora = new Date()) {
  const desde = inicioMes(ahora);
  const sid = new mongoose.Types.ObjectId(String(school));
  const [ideas, docs, libro, base] = await Promise.all([
    IdeaPedido.aggregate([{ $match: { school: sid, createdAt: { $gte: desde } } }, { $group: { _id: null, c: { $sum: '$costo' }, n: { $sum: 1 } } }]),
    DocumentoTexto.aggregate([{ $match: { school: sid, procesadoEl: { $gte: desde } } }, { $group: { _id: null, f: { $sum: '$fichaCosto' }, o: { $sum: '$ocrCosto' } } }]),
    LibroIAPedido.aggregate([{ $match: { school: sid, createdAt: { $gte: desde } } }, { $group: { _id: null, e: { $sum: '$tokensEntrada' }, s: { $sum: '$tokensSalida' } } }]),
    BaseConsulta.aggregate([{ $match: { school: sid, createdAt: { $gte: desde } } }, { $group: { _id: null, c: { $sum: '$costo' } } }]),   // specs/base-conocimiento.spec.md
  ]);
  const r = (x) => Math.round(x * 10000) / 10000;
  const ideasUsd = ideas[0] ? ideas[0].c : 0, fichas = docs[0] ? docs[0].f : 0, ocr = docs[0] ? docs[0].o : 0;
  const libroUsd = libro[0] ? IA.costo(libro[0].e, libro[0].s) : 0;
  const baseUsd = base[0] ? base[0].c : 0;
  return { ideas: r(ideasUsd), fichas: r(fichas), ocr: r(ocr), libro: r(libroUsd), base: r(baseUsd), total: r(ideasUsd + fichas + ocr + libroUsd + baseUsd), pedidos: ideas[0] ? ideas[0].n : 0 };
}

const topes = (school) => {
  const c = (school && school.modules && school.modules.ideas) || {};
  return { diario: c.topeDiario || 30, mensualUsd: c.topeMensualUsd == null ? 20 : c.topeMensualUsd, ocrUsd: c.ocrMensualUsd == null ? 2 : c.ocrMensualUsd };
};

async function puedeGastar(schoolId) {
  const s = await School.findById(schoolId).select('modules').lean();
  return (await consumoMes(schoolId)).total < topes(s).mensualUsd;
}
async function puedeOcr(schoolId) {
  const s = await School.findById(schoolId).select('modules').lean();
  const c = await consumoMes(schoolId);
  return c.ocr < topes(s).ocrUsd && c.total < topes(s).mensualUsd;
}
const pedidosHoy = (userId) => IdeaPedido.countDocuments({ user: userId, createdAt: { $gte: inicioDia() } });

// ── Perfil de la materia ─────────────────────────────────────────────────────────────────────

// ¿El contenido aparece en lo ya dado? Coincidencia por palabras (≥ la mitad de las palabras
// significativas del contenido, o al menos 2).
function cubierto(contenido, textoDado) {
  const ps = palabras(contenido);
  if (!ps.length) return false;
  const hits = ps.filter(p => textoDado.includes(p)).length;
  return hits >= Math.min(2, ps.length) && hits >= Math.ceil(ps.length / 2);
}

// programa: DocumentoTexto (con ficha) o null; actividades: [{ title, type, createdAt, ficha }].
function armarPerfil({ programa, actividades = [] }) {
  const dadoTexto = norm(actividades.map(a => [a.title, a.ficha && a.ficha.tema, ...((a.ficha && a.ficha.consignas) || [])].join(' ')).join(' '));
  const ejes = ((programa && programa.ficha && programa.ficha.ejes) || []).map(e => {
    const contenidos = (e.contenidos || []).map(c => ({ texto: str(c), dado: cubierto(c, dadoTexto) }));
    const dado = contenidos.length ? contenidos.filter(c => c.dado).length / contenidos.length >= 0.5 : cubierto(e.nombre, dadoTexto);
    return { nombre: str(e.nombre), contenidos, dado };
  });
  const porTipo = {};
  for (const a of actividades) { const t = (a.ficha && a.ficha.tipo) || a.type || 'tarea'; porTipo[t] = (porTipo[t] || 0) + 1; }
  return {
    ejes,
    avance: ejes.length ? Math.round((ejes.filter(e => e.dado).length / ejes.length) * 100) : null,
    faltan: ejes.filter(e => !e.dado).map(e => e.nombre),
    dados: actividades.slice(0, 40).map(a => ({ titulo: a.title, tipo: a.type, fecha: a.createdAt })),
    porTipo,
  };
}

async function datosMateria(course) {
  const actividades = await Activity.find({ course: course._id }).select('title type createdAt attachments').sort({ createdAt: -1 }).limit(80).lean();
  const docs = await DocumentoTexto.find({ course: course._id }).select('activity origen nombre url estado ficha tokens fichaTokens metodo detalle').lean();
  const fichaDe = new Map(docs.filter(d => d.activity && d.ficha).map(d => [String(d.activity), d.ficha]));
  return { actividades: actividades.map(a => ({ ...a, ficha: fichaDe.get(String(a._id)) || null })), docs };
}

// ¿En qué período cae una fecha? 1.º hasta el receso de invierno (20 de julio), 2.º después.
const periodoDe = (fecha) => { const f = L.hoyEscuela(new Date(fecha)); return f.slice(5) < '07-20' ? '1' : '2'; };

// Los ejes del programa dados en un período ('1', '2', 'integrador' = todo el año).
function temasDelPeriodo({ programa, actividades = [], periodo }) {
  const acts = periodo === '1' || periodo === '2' ? actividades.filter(a => periodoDe(a.createdAt) === periodo) : actividades;
  const p = armarPerfil({ programa, actividades: acts });
  if (p.ejes.length) return p.ejes.filter(e => e.dado).map(e => e.nombre);
  return [...new Set(acts.map(a => (a.ficha && a.ficha.tema) || a.title))].slice(0, 8);   // sin programa: los títulos
}

// Materias "similares": mismo nombre normalizado en otras divisiones de la escuela (F2, resumen).
async function similares(course) {
  const clave = norm(course.name).replace(/[^a-z0-9ñ ]/g, '').trim();
  const otras = (await Course.find({ school: course.school, _id: { $ne: course._id } }).select('name division').populate('division', 'name').lean())
    .filter(c => norm(c.name).replace(/[^a-z0-9ñ ]/g, '').trim() === clave);
  if (!otras.length) return [];
  const acts = await Activity.find({ course: { $in: otras.map(o => o._id) } }).select('course title type createdAt').sort({ createdAt: -1 }).limit(60).lean();
  return otras.map(o => ({ curso: o.division ? o.division.name : '', titulos: acts.filter(a => String(a.course) === String(o._id)).slice(0, 5).map(a => a.title) }))
    .filter(o => o.titulos.length);
}

// ── Pedir una actividad ──────────────────────────────────────────────────────────────────────

function validarPedido(b = {}) {
  const tipo = Object.keys(TIPOS).includes(b.tipo) ? b.tipo : 'tp';
  const tema = str(b.tema).replace(/\s+/g, ' ').trim().slice(0, 160);
  if (tema.length < 3) return { ok: false, error: 'Elegí o escribí el tema.' };
  const modulos = Math.min(12, Math.max(1, Number(b.modulos) || 2));
  const modalidad = MODALIDADES.includes(b.modalidad) ? b.modalidad : 'Individual';
  const indicaciones = str(b.indicaciones).replace(/\s+/g, ' ').trim().slice(0, 400);
  const diseno = Object.keys(X.DISENOS).includes(b.diseno) ? b.diseno : 'visual';
  const periodo = Object.keys(X.PERIODOS).includes(str(b.periodo)) ? str(b.periodo) : '';
  const temaHoja = Object.keys(X.TEMAS).includes(str(b.temaHoja)) ? str(b.temaHoja) : '';
  const ejercicios = X.validarEjercicios(b.ejercicios);
  return { ok: true, pedido: { tipo, tema, modulos, modalidad, indicaciones, diseno, periodo, temaHoja, ejercicios } };
}

const SISTEMA = 'Sos un asistente pedagógico para docentes de una escuela secundaria técnica de Mendoza, Argentina. '
  + 'Armás actividades listas para usar, en castellano rioplatense, claras y realistas para el tiempo indicado. '
  + 'Respondé SOLO JSON con esta forma: {"titulo":"","objetivo":"","consignas":["paso 1","paso 2"],"materiales":"",'
  + '"tiempo":"","rubrica":[{"criterio":"","puntos":0}],"clave":"resolución o respuestas esperadas para el docente",'
  + '"adaptada":"versión más guiada, en pocas líneas"}. Los puntos de la rúbrica suman 10. Sin nombres de personas.';

// Arma los mensajes. Todo lo que va a la IA sale de acá (y se puede inspeccionar en los tests).
function mensajes({ materia, curso, orientacion, programa, curricular, dados = [], correcciones = '', pedido, temasPeriodo = [] }) {
  const partes = [`Materia: ${materia}${curso ? ` · ${curso}` : ''}${orientacion ? ` · ${orientacion}` : ''}`];
  if (programa && programa.ficha) partes.push('Ficha del programa: ' + JSON.stringify(programa.ficha));
  const secs = programa ? M.relevantes(programa.secciones || [], pedido.tema, { max: 2, maxTokens: 1500 }) : [];
  for (const s of secs) partes.push(`Del programa — ${s.titulo}:\n${s.texto}`);
  if (curricular && curricular.ficha) partes.push('Diseño curricular (resumen): ' + JSON.stringify(curricular.ficha).slice(0, 2500));
  if (dados.length) partes.push('Ya dio: ' + dados.slice(0, 25).map(d => d.titulo).join(' · '));
  if (correcciones) partes.push('Aclaración del docente sobre lo dado: ' + correcciones);
  if (temasPeriodo && temasPeriodo.length) partes.push(`Temas dados en el ${X.PERIODOS[pedido.periodo] || 'año'}: ${temasPeriodo.join(' · ')}`);
  partes.push(`Pedido: ${TIPOS[pedido.tipo]}${pedido.periodo ? ` del ${X.PERIODOS[pedido.periodo]}` : ''}${pedido.temaHoja ? ` (${X.TEMAS[pedido.temaHoja]})` : ''} sobre "${pedido.tema}", ${pedido.modulos} módulos de 40 min, modalidad ${pedido.modalidad}.`
    + (pedido.indicaciones ? ` Indicaciones: ${pedido.indicaciones}` : '')
    + ((pedido.ejercicios || []).length ? ' Es una hoja de ejercicios: las "consignas" son 1 o 2 indicaciones generales; el contenido va en "secciones".' : ''));
  const extra = X.instruccionEjercicios(pedido.ejercicios || []);
  return [{ role: 'system', content: SISTEMA + (extra ? ' ' + extra : '') }, { role: 'user', content: partes.join('\n\n') }];
}

function normalizarRespuesta(j = {}, ejercicios = []) {
  const t = (x, n) => str(x).replace(/\s+\n/g, '\n').trim().slice(0, n);
  return {
    titulo: t(j.titulo, 140) || 'Actividad',
    objetivo: t(j.objetivo, 400),
    consignas: (Array.isArray(j.consignas) ? j.consignas : []).map(c => t(c, 600)).filter(Boolean).slice(0, 15),
    materiales: t(j.materiales, 400), tiempo: t(j.tiempo, 80),
    rubrica: (Array.isArray(j.rubrica) ? j.rubrica : []).map(r => ({ criterio: t(r && r.criterio, 200), puntos: Number(r && r.puntos) || 0 })).filter(r => r.criterio).slice(0, 10),
    clave: t(j.clave, 4000), adaptada: t(j.adaptada, 1500),
    secciones: ejercicios.length ? X.normalizarSecciones(j.secciones, ejercicios) : (Array.isArray(j.secciones) ? j.secciones : []),
  };
}

// La descripción de la actividad borrador: SIN la clave (la clave no se publica a alumnos).
function descripcionActividad(r) {
  const l = [];
  if (r.objetivo) l.push(`Objetivo: ${r.objetivo}`, '');
  if (r.consignas.length) { l.push('Consignas:'); r.consignas.forEach((c, i) => l.push(`${i + 1}. ${c}`)); l.push(''); }
  if (r.materiales) l.push(`Materiales: ${r.materiales}`);
  if (r.tiempo) l.push(`Tiempo: ${r.tiempo}`);
  if (r.rubrica.length) { l.push('', 'Criterios de evaluación:'); r.rubrica.forEach(x => l.push(`- ${x.criterio} (${x.puntos} pts)`)); }
  if ((r.secciones || []).length) l.push('', `La hoja con los ejercicios está adjunta (${r.secciones.length} bloques, total ${r.secciones.reduce((a, x) => a + x.puntos, 0)} pts).`);
  return l.join('\n').trim();
}

module.exports = {
  TIPOS, MODALIDADES, consumoMes, topes, puedeGastar, puedeOcr, pedidosHoy,
  cubierto, armarPerfil, datosMateria, periodoDe, temasDelPeriodo, similares, validarPedido, mensajes, normalizarRespuesta, descripcionActividad, SISTEMA,
};
