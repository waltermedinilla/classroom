// Preguntas armadas por el docente (specs/encuesta-etapa3.spec.md, E3-C).
//
// El armador del navegador (public/js/task-builder.js) es el mismo de las plantillas del
// superadmin, y lo que manda es un JSON que arma el cliente: acá se valida y se LIMPIA. Cada
// pregunta sale solo con los campos de su tipo, porque templateSnapshot.questions es Mixed y
// Mongoose no la valida: lo que entre acá es lo que van a ver los alumnos.
const mongoose = require('mongoose');

const TIPOS = ['mc', 'tf', 'match', 'fill', 'common'];
const MAX_PREGUNTAS = 50;
const MAX_ENUNCIADO = 2000;
const MAX_TEXTO = 500;
const MAX_ITEMS = 20;

// El builder genera ids temporales "tmp-*": antes de guardar hay que darles ObjectIds reales Y
// traducir las referencias que apuntan a ellos (correctPairs). Si no, Mongoose castea el string
// a un ObjectId de bytes ASCII y la corrección nunca acertaría. (Antes vivía en routes/tasks.js.)
const isTmpId = (s) => typeof s === 'string' && s.startsWith('tmp-');

function normalizeIds(questions) {
  if (!Array.isArray(questions)) return [];
  return questions.map((q) => {
    const out = { ...q };
    if (isTmpId(out._id) || !out._id) out._id = new mongoose.Types.ObjectId();
    if (out.type === 'mc' && out.mc) {
      out.mc = { ...out.mc };
      out.mc.options = (out.mc.options || []).map(o => ({
        ...o, _id: (isTmpId(o._id) || !o._id) ? new mongoose.Types.ObjectId() : o._id,
      }));
    }
    if (out.type === 'match' && out.match) {
      const m = { ...out.match };
      const idMap = new Map();
      const remap = (arr) => (arr || []).map(it => {
        const wasTmp = isTmpId(it._id) || !it._id;
        const newId = wasTmp ? new mongoose.Types.ObjectId() : it._id;
        if (wasTmp && it._id) idMap.set(String(it._id), String(newId));
        return { ...it, _id: newId };
      });
      m.leftItems = remap(m.leftItems);
      m.rightItems = remap(m.rightItems);
      m.correctPairs = (m.correctPairs || []).map(p => ({
        leftId: idMap.get(String(p.leftId)) || p.leftId,
        rightId: idMap.get(String(p.rightId)) || p.rightId,
      }));
      out.match = m;
    }
    return out;
  });
}

const texto = (s, max = MAX_TEXTO) => String(s == null ? '' : s).trim().slice(0, max);
const oid = (v) => { try { return new mongoose.Types.ObjectId(String(v)); } catch { return null; } };

// Devuelve { ok: true, questions } o { ok: false, error } con el número de pregunta.
function validarPreguntas(entrada) {
  if (!Array.isArray(entrada) || !entrada.length) return { ok: false, error: 'Agregá al menos una pregunta.' };
  if (entrada.length > MAX_PREGUNTAS) return { ok: false, error: `Hasta ${MAX_PREGUNTAS} preguntas por actividad.` };
  if (!entrada.every(q => q && typeof q === 'object' && TIPOS.includes(q.type))) {
    return { ok: false, error: 'Hay una pregunta de un tipo que no existe.' };
  }
  const normalizadas = normalizeIds(entrada);
  const limpias = [];
  for (let i = 0; i < normalizadas.length; i++) {
    const q = normalizadas[i];
    const n = `Pregunta ${i + 1}`;
    const prompt = texto(q.prompt, MAX_ENUNCIADO);
    if (!prompt) return { ok: false, error: `${n}: falta el enunciado.` };
    const pts = Number(q.points);
    const points = Number.isFinite(pts) ? Math.min(100, Math.max(0, pts)) : 1;
    const out = { _id: oid(q._id) || new mongoose.Types.ObjectId(), type: q.type, prompt, points };

    if (q.type === 'mc') {
      const opciones = ((q.mc && q.mc.options) || []).slice(0, MAX_ITEMS)
        .map(o => ({ _id: oid(o._id) || new mongoose.Types.ObjectId(), text: texto(o.text), isCorrect: !!o.isCorrect }))
        .filter(o => o.text);
      if (opciones.length < 2) return { ok: false, error: `${n}: necesita al menos 2 opciones con texto.` };
      const correctas = opciones.filter(o => o.isCorrect).length;
      if (!correctas) return { ok: false, error: `${n}: marcá la opción correcta.` };
      const multipleAllowed = !!(q.mc && q.mc.multipleAllowed);
      if (!multipleAllowed && correctas > 1) return { ok: false, error: `${n}: tiene más de una correcta; marcá «varias correctas».` };
      out.mc = { options: opciones, multipleAllowed };
    }
    if (q.type === 'tf') {
      out.tf = { correctAnswer: !!(q.tf && q.tf.correctAnswer === true) };
    }
    if (q.type === 'match') {
      const m = q.match || {};
      const lado = (arr) => (arr || []).slice(0, MAX_ITEMS)
        .map(it => ({ _id: oid(it._id), text: texto(it.text) })).filter(it => it._id && it.text);
      const leftItems = lado(m.leftItems), rightItems = lado(m.rightItems);
      const izq = new Set(leftItems.map(x => String(x._id))), der = new Set(rightItems.map(x => String(x._id)));
      const correctPairs = (m.correctPairs || [])
        .filter(p => izq.has(String(p.leftId)) && der.has(String(p.rightId)))
        .map(p => ({ leftId: oid(p.leftId), rightId: oid(p.rightId) }));
      if (leftItems.length < 2 || rightItems.length < 2) return { ok: false, error: `${n}: unir necesita al menos 2 elementos de cada lado.` };
      if (!correctPairs.length) return { ok: false, error: `${n}: definí qué va con qué.` };
      out.match = { leftItems, rightItems, correctPairs };
    }
    if (q.type === 'fill') {
      const template = texto(q.fill && q.fill.template, MAX_ENUNCIADO);
      if (!template.includes('{{blank}}')) return { ok: false, error: `${n}: la frase tiene que tener {{blank}} donde va la palabra.` };
      const acceptedAnswers = ((q.fill && q.fill.acceptedAnswers) || []).slice(0, MAX_ITEMS).map(a => texto(a)).filter(Boolean);
      if (!acceptedAnswers.length) return { ok: false, error: `${n}: agregá al menos una respuesta aceptada.` };
      out.fill = { template, acceptedAnswers };
    }
    if (q.type === 'common') {
      out.common = { instructions: texto(q.common && q.common.instructions, MAX_ENUNCIADO) };
    }
    limpias.push(out);
  }
  return { ok: true, questions: limpias };
}

const puntosTotales = (questions) => (questions || []).reduce((a, q) => a + (Number(q.points) || 0), 0);

module.exports = { TIPOS, MAX_PREGUNTAS, normalizeIds, validarPreguntas, puntosTotales };
