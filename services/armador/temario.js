// Temario del DCP (specs/armador-ia.spec.md, «Temario del DCP»).
// Saca de una vez, por partes si el DCP es largo, la lista de ejes y temas de una materia y la guarda con
// códigos (1, 1.1, 1.2…). Es una por materia del plan (el DCP es provincial) y se reutiliza mientras el
// texto del DCP no cambie; si alguien la corrigió a mano, nunca se pisa sola.
const path = require('path');
const crypto = require('crypto');
const PDF = require('./pdf');
const PLAN = require('../../config/dcpMaterias');

const PUB = path.join(__dirname, '../../public');
const rutaDe = (url) => (String(url).startsWith('/') ? path.join(PUB, url.replace(/^\/+/, '')) : path.join(__dirname, '../..', url));
const t = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n);
const sin = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const MAX_EJES = 12, MAX_TEMAS = 30, PARTE = 9000;

// Texto del DCP de una materia: el PDF curricular de la escuela, desde su página hasta la siguiente
// materia (como mucho 6 páginas). `modelos` necesita DocumentoTexto.
async function textoDcp(modelos, planMateria, school) {
  const m = PLAN.MATERIAS[planMateria];
  if (!m) return '';
  const S2 = PLAN.SECTORES[m.sector];
  const sig = S2.materias.map(x => x.pagina).filter(p => p > m.pagina).sort((a, b) => a - b)[0] || m.pagina + 3;
  const filtro = { origen: 'curricular' };
  if (school) filtro.school = school;
  const docs = await modelos.DocumentoTexto.find(filtro).select('orientacion nombre url').lean();
  const d = docs.find(x => sin(x.orientacion + ' ' + x.nombre).includes(S2.claveDcp));
  if (!d) return '';
  try { return await PDF.texto(rutaDe(d.url), m.pagina, Math.min(sig - 1, m.pagina + 5)); } catch (e) { return ''; }
}

const hashDe = (texto) => crypto.createHash('sha1').update(String(texto || '').replace(/\s+/g, ' ').trim()).digest('hex');

// Corta el texto en partes de ~PARTE caracteres sin partir párrafos (si se puede).
function partes(texto) {
  const out = []; let cur = '';
  for (const par of String(texto).split(/\n\s*\n/)) {
    if (cur && cur.length + par.length > PARTE) { out.push(cur); cur = ''; }
    if (par.length > PARTE) { for (let i = 0; i < par.length; i += PARTE) out.push(par.slice(i, i + PARTE)); continue; }
    cur += (cur ? '\n\n' : '') + par;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

// Junta ejes con el mismo nombre (una parte del DCP puede continuar el eje de la anterior), saca temas
// repetidos y pone los códigos.
function normalizar(ejes) {
  const por = new Map();
  for (const e of Array.isArray(ejes) ? ejes : []) {
    // «Eje 1: Normas…» → «Normas…» (el código lo ponemos nosotros).
    const nombre = t(e && (e.nombre || e.eje), 200).replace(/^eje\s*\d+\s*[:.\-–]?\s*/i, '');
    if (!nombre) continue;
    const k = sin(nombre);
    if (!por.has(k)) por.set(k, { nombre, temas: [] });
    const dst = por.get(k);
    for (const x of Array.isArray(e.temas) ? e.temas : []) {
      const tx = t(typeof x === 'string' ? x : x && (x.texto || x.tema), 400);
      if (tx && !dst.temas.some(y => sin(y) === sin(tx))) dst.temas.push(tx);
    }
  }
  return [...por.values()].filter(e => e.temas.length).slice(0, MAX_EJES).map((e, i) => ({
    codigo: String(i + 1), nombre: e.nombre, temas: e.temas.slice(0, MAX_TEMAS).map((tx, j) => ({ codigo: `${i + 1}.${j + 1}`, texto: tx })),
  }));
}

const SISTEMA = `Sos un asesor pedagógico de escuelas técnicas de Mendoza. Leés el Diseño Curricular Provincial (DCP) de una materia
y sacás su temario: los ejes (o bloques) y, dentro de cada uno, los contenidos y aprendizajes específicos que hay que enseñar.
Reglas: fiel al texto del DCP, sin inventar ni agregar temas; cada tema en una frase corta (hasta 25 palabras), concreta
(«Acotación de plantas, cortes y vistas», no «Conocer la acotación»); sin repetir; dejá afuera fundamentación, criterios de
evaluación y bibliografía. Respondé SOLO JSON.`;

// Devuelve el temario (documento DcpTemario) de la materia, sacándolo con la IA si no existe o si el DCP
// cambió. `forzar` lo vuelve a sacar aunque esté al día (pero nunca pisa uno corregido a mano sin forzar).
// Si no hay DCP cargado devuelve null: el Redactor sigue como antes, guiándose por el nombre de la materia.
async function obtener(ctx, planMateria, school, { forzar = false } = {}) {
  const { DcpTemario } = ctx.modelos;
  const texto = await textoDcp(ctx.modelos, planMateria, school);
  const ya = await DcpTemario.findOne({ planMateria }).lean();
  if (!texto) return ya;   // sin el PDF, el que haya (aunque no se pueda comprobar si cambió)
  const hash = hashDe(texto);
  if (ya && !forzar && (ya.hash === hash || ya.editado)) return ya;
  const antes = ctx.trabajo.costo || 0;
  const trozos = partes(texto);
  if (trozos.length > 1) ctx.agregarPasos(trozos.map((_, i) => `Sacar el temario del DCP (parte ${i + 1} de ${trozos.length})`));
  const ejes = [];
  for (let i = 0; i < trozos.length; i++) {
    if (trozos.length > 1) ctx.paso(`Sacar el temario del DCP (parte ${i + 1} de ${trozos.length})`);
    const prev = ejes.length ? `\nEjes que ya saqué de las partes anteriores (si este fragmento continúa uno, usá EXACTAMENTE el mismo nombre): ${ejes.map(e => e.nombre).join(' / ')}\n` : '';
    const r = await ctx.ia([{ role: 'system', content: SISTEMA }, { role: 'user', content: `Materia: ${PLAN.nombreConEspecialidad(planMateria)}.${prev}\nFragmento ${i + 1} de ${trozos.length} del DCP:\n${trozos[i]}\n\nDevolvé {"ejes":[{"nombre":"...","temas":["...","..."]}]}. Si el fragmento no tiene temas (solo fundamentación, etc.), devolvé {"ejes":[]}.` }], { maxTokens: 4000 });
    ejes.push(...(Array.isArray(r.ejes) ? r.ejes : []));
  }
  const limpios = normalizar(ejes);
  if (!limpios.length) { const T = require('./tareas'); throw new T.Parar('La IA no encontró temas en el DCP de la materia.'); }
  const datos = { hash, ejes: limpios, modelo: ctx.tarea.modelo, sacadoEl: new Date(), costo: Math.round(((ctx.trabajo.costo || 0) - antes) * 1e6) / 1e6, editado: false, editadoPor: null, editadoEl: null };
  return DcpTemario.findOneAndUpdate({ planMateria }, { $set: datos }, { new: true, upsert: true }).lean();
}

// Para los prompts: «1. Eje\n  1.1 tema».
const plano = (d) => (d && typeof d.toObject === 'function' ? d.toObject() : d);
const texto = (tem) => (plano(tem) && plano(tem).ejes || []).map(e => `${e.codigo}. ${e.nombre}\n${e.temas.map(x => `  ${x.codigo} ${x.texto}`).join('\n')}`).join('\n');
const temas = (tem) => (plano(tem) && plano(tem).ejes || []).flatMap(e => e.temas.map(x => ({ ...x, eje: e.nombre, ejeCodigo: e.codigo })));

// Reparte los códigos del temario entre los capítulos del índice: respeta lo que propuso la IA, saca
// códigos inventados o repetidos, y los que nadie tomó van al capítulo que ya tiene más temas de su eje
// (o al más liviano). Devuelve [[códigos del cap 1], …] y la lista de los que se agregaron a mano.
function repartir(tem, caps) {
  const validos = new Set(temas(tem).map(x => x.codigo));
  const usados = new Set();
  const asign = caps.map(c => (Array.isArray(c.codigos) ? c.codigos : []).map(x => String(x).trim()).filter(x => validos.has(x) && !usados.has(x) && usados.add(x)));
  const sueltos = [...validos].filter(x => !usados.has(x));
  for (const cod of sueltos) {
    const eje = cod.split('.')[0];
    let mejor = 0, puntos = -1;
    asign.forEach((l, i) => { const p = l.filter(x => x.split('.')[0] === eje).length * 100 - l.length; if (p > puntos) { puntos = p; mejor = i; } });
    asign[mejor].push(cod);
  }
  return { asign, sueltos };
}

// Firma del contenido del temario: cambia si alguien lo corrige (los códigos se renumeran), así un control
// hecho con otra versión no se muestra como si fuera de esta.
const firma = (tem) => crypto.createHash('sha1').update(JSON.stringify(temas(tem).map(x => [x.codigo, x.texto]))).digest('hex').slice(0, 16);

module.exports = { firma, textoDcp, hashDe, partes, normalizar, obtener, texto, temas, repartir, SISTEMA };
