// Base de conocimiento: buscar (palabras + significado) y preguntarle a la IA con citas.
// BC-R1: cada búsqueda mira provincia + su escuela + sus propios archivos, nada más.
const crypto = require('crypto');
const mongoose = require('mongoose');
const BaseFragmento = require('../../models/BaseFragmento');
const IACache = require('../../models/IACache');
const I = require('./indice');

const oid = (x) => new mongoose.Types.ObjectId(String(x));
const str = (x) => (x == null ? '' : String(x));
const norm = (s) => str(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Filtro de alcance. filtro: todo | provincia | escuela | mios
function alcance({ school, user, filtro = 'todo' }) {
  const partes = {
    provincia: { ambito: 'provincia' },
    escuela: { ambito: 'escuela', escuelas: oid(school) },
    mios: { ambito: 'docente', owner: oid(user) },
  };
  if (partes[filtro]) return partes[filtro];
  return { $or: [partes.provincia, partes.escuela, partes.mios] };
}

// Índice de vectores en memoria por alcance compartido (provincia, escuela): se recarga solo si
// cambió algo (cantidad o última modificación). Los de un docente se leen directo (son pocos).
const memoria = new Map();
async function vectoresDe(clave, filtro) {
  const conVec = { ...filtro, vec: { $ne: null } };
  const [n, ult] = await Promise.all([BaseFragmento.countDocuments(conVec), BaseFragmento.findOne(conVec).sort({ updatedAt: -1 }).select('updatedAt').lean()]);
  const sello = `${n}|${ult ? +ult.updatedAt : 0}`;
  const m = memoria.get(clave);
  if (m && m.sello === sello) return m;
  const ids = [], vecs = [];
  for await (const f of BaseFragmento.find(conVec).select('_id vec').lean().cursor()) { ids.push(f._id); vecs.push(I.deBuffer(Buffer.from(f.vec.buffer || f.vec))); }
  const nuevo = { sello, ids, vecs };
  if (clave) memoria.set(clave, nuevo);
  return nuevo;
}

async function porSignificado(qv, { school, user, filtro }, k = 40) {
  const fuentes = [];
  if (filtro === 'todo' || filtro === 'provincia') fuentes.push(vectoresDe('provincia', { ambito: 'provincia' }));
  if (filtro === 'todo' || filtro === 'escuela') fuentes.push(vectoresDe('e:' + school, { ambito: 'escuela', escuelas: oid(school) }));
  if (filtro === 'todo' || filtro === 'mios') fuentes.push(vectoresDe(null, { ambito: 'docente', owner: oid(user) }));
  const todos = [];
  for (const f of await Promise.all(fuentes)) f.ids.forEach((id, i) => todos.push([id, I.producto(qv, f.vecs[i])]));
  return todos.sort((a, b) => b[1] - a[1]).slice(0, k).filter(x => x[1] > 0.2).map(x => x[0]);
}

// El pedazo del fragmento donde más aparecen las palabras buscadas (~320 caracteres).
function cita(texto, q, largo = 320) {
  const t = str(texto), ps = norm(q).split(/[^a-z0-9ñ]+/).filter(w => w.length > 3);
  if (t.length <= largo || !ps.length) return t.slice(0, largo);
  const n = norm(t);
  let mejor = 0, puntos = -1;
  for (let i = 0; i < n.length - largo; i += 40) { const v = n.slice(i, i + largo); const p = ps.reduce((a, w) => a + (v.includes(w) ? 1 : 0), 0); if (p > puntos) { puntos = p; mejor = i; } }
  const ini = Math.max(0, t.lastIndexOf(' ', mejor) + 1);
  return (ini > 0 ? '… ' : '') + t.slice(ini, ini + largo).trim() + (ini + largo < t.length ? ' …' : '');
}

async function buscar({ q, school, user, filtro = 'todo', limite = 8, fetchImpl } = {}) {
  q = str(q).trim().slice(0, 300);
  if (q.length < 2) return [];
  const filtroBase = alcance({ school, user, filtro });
  // 1. Palabras (índice de texto de Mongo, en castellano).
  const porTexto = await BaseFragmento.find({ $and: [filtroBase, { $text: { $search: q } }] }, { score: { $meta: 'textScore' } })
    .sort({ score: { $meta: 'textScore' } }).limit(40).select('_id').lean().catch(() => []);
  // 2. Significado (si hay modelo de embeddings configurado).
  let porVector = [];
  const qv = await I.vectorDe(q, { fetchImpl }).catch(() => null);
  if (qv) porVector = await porSignificado(qv, { school, user, filtro });
  // 3. Mezcla por posición (Reciprocal Rank Fusion).
  const puntaje = new Map();
  porTexto.forEach((f, i) => puntaje.set(String(f._id), (puntaje.get(String(f._id)) || 0) + 1 / (60 + i)));
  porVector.forEach((id, i) => puntaje.set(String(id), (puntaje.get(String(id)) || 0) + 1 / (60 + i)));
  const top = [...puntaje.entries()].sort((a, b) => b[1] - a[1]).slice(0, limite).map(x => x[0]);
  if (!top.length) return [];
  const docs = await BaseFragmento.find({ $and: [filtroBase, { _id: { $in: top.map(oid) } }] }).select('-vec').lean();
  const por = new Map(docs.map(d => [String(d._id), d]));
  return top.map(id => por.get(id)).filter(Boolean).map(f => ({
    id: String(f._id), ambito: f.ambito, nombre: f.nombre, pagina: f.pagina, seccion: f.seccion, origen: f.origen.tipo,
    cita: cita(f.texto, q), texto: f.texto, updatedAt: f.updatedAt,
  }));
}

// Pregunta a la IA con las fuentes numeradas; la respuesta cita [n]. Con caché (BC-R4).
const SISTEMA = `Sos un asistente para docentes de escuelas técnicas de Mendoza. Respondé en castellano rioplatense,
claro y breve (3 a 8 oraciones), SOLO con lo que dicen las fuentes numeradas. Después de cada dato poné el número
de la fuente entre corchetes, por ejemplo [1]. Si las fuentes no alcanzan para responder, decilo.
Respondé SOLO un JSON: {"respuesta":"...","usadas":[1,2]}`;

async function preguntar({ q, school, user, filtro = 'todo', pedir, modelo = '', diasCache = 30, fetchImpl } = {}) {
  const fuentes = await buscar({ q, school, user, filtro, limite: 6, fetchImpl });
  if (!fuentes.length) return { respuesta: null, fuentes: [], cache: false, costo: 0 };
  const privado = fuentes.some(f => f.ambito === 'docente');
  const clave = crypto.createHash('sha256').update(JSON.stringify([modelo, norm(q).replace(/\s+/g, ' ').trim(), fuentes.map(f => f.id + '@' + +new Date(f.updatedAt)), privado ? String(user) : ''])).digest('hex');
  const ya = await IACache.findOneAndUpdate({ clave }, { $inc: { aciertos: 1 } }, { new: true }).lean();
  const limpiar = (fs) => fs.map(({ texto, updatedAt, ...f }) => f);
  if (ya) return { respuesta: ya.respuesta.respuesta, usadas: ya.respuesta.usadas, fuentes: limpiar(fuentes), cache: true, costo: 0 };
  const material = fuentes.map((f, i) => `[${i + 1}] ${f.nombre}${f.pagina ? `, página ${f.pagina}` : ''}${f.seccion ? ` (${f.seccion})` : ''}:\n${f.texto.slice(0, 2400)}`).join('\n\n');
  const r = await pedir([{ role: 'system', content: SISTEMA }, { role: 'user', content: `Fuentes:\n${material}\n\nPregunta: ${q}` }]);
  if (!r.ok) return { error: r.error, fuentes: limpiar(fuentes) };
  const resp = { respuesta: str(r.json.respuesta).slice(0, 4000), usadas: (Array.isArray(r.json.usadas) ? r.json.usadas : []).map(Number).filter(n => n >= 1 && n <= fuentes.length) };
  await IACache.create({ clave, tipo: 'pregunta', school, owner: privado ? user : null, fuentes: fuentes.map(f => oid(f.id)), respuesta: resp,
    costo: (r.uso && r.uso.costo) || 0, venceEl: new Date(Date.now() + diasCache * 86400000) }).catch(() => {});
  return { ...resp, fuentes: limpiar(fuentes), cache: false, costo: (r.uso && r.uso.costo) || 0 };
}

module.exports = { alcance, buscar, preguntar, cita, porSignificado, _memoria: memoria };
