// Versiones de un cuadernillo (specs/cuadernillo-ia.spec.md, Ampliación 2 §4): quién cambió qué,
// volver a una versión, comparar, y las novedades de la biblioteca en la copia de un docente.
const CuadernilloVersion = require('../models/CuadernilloVersion');

const AGRUPAR_MS = 10 * 60 * 1000;
const ORIGEN = { mano: 'Cambios a mano', ia: 'Ayuda de la IA', documento: 'Ejercicios desde un documento', dcp: 'Control contra el DCP',
  biblioteca: 'Novedades de la biblioteca', armador: 'Armador IA', restaurar: 'Volvió a una versión', importado: 'Cuadernillo inicial', copia: 'Copia de la biblioteca' };

// Registra cómo quedó el cuadernillo. Los cambios a mano seguidos se juntan.
async function registrar(c, { user = null, rol = '', origen = 'mano', resumen = '', nombre = '' } = {}) {
  const ahora = new Date();
  if (origen === 'mano' && !nombre) {
    const ult = await CuadernilloVersion.findOne({ cuadernillo: c._id, tipo: 'version' }).sort({ numero: -1 });
    if (ult && ult.origen === 'mano' && !ult.nombre && String(ult.user || '') === String(user || '') && ahora - (ult.actualizadoEl || ult.createdAt) < AGRUPAR_MS) {
      ult.piezas = c.piezas; ult.markModified('piezas'); ult.cambios += 1; ult.actualizadoEl = ahora;
      ult.resumen = `${ult.cambios} cambios a mano`;
      await ult.save();
      return ult;
    }
  }
  const ult = await CuadernilloVersion.findOne({ cuadernillo: c._id, tipo: 'version' }).sort({ numero: -1 }).select('numero').lean();
  return CuadernilloVersion.create({ cuadernillo: c._id, tipo: 'version', numero: (ult ? ult.numero : 0) + 1, piezas: c.piezas, user, rol, origen,
    resumen: String(resumen || (origen === 'mano' ? '1 cambio a mano' : ORIGEN[origen] || '')).slice(0, 200), nombre: String(nombre || '').slice(0, 80), actualizadoEl: ahora });
}

// Si el cuadernillo todavía no tiene ninguna versión (viene de antes), la primera es su estado actual.
async function asegurarInicial(c, user) {
  if (await CuadernilloVersion.exists({ cuadernillo: c._id, tipo: 'version' })) return;
  await CuadernilloVersion.create({ cuadernillo: c._id, tipo: 'version', numero: 1, piezas: c.piezas, user, origen: c.course ? 'copia' : 'importado',
    resumen: c.course ? 'Copia de la biblioteca' : 'Cuadernillo inicial', actualizadoEl: c.createdAt || new Date(), createdAt: c.createdAt });
}

// Todos los bloques (y ejercicios) por id, con su capítulo y una huella de su contenido.
function mapa(C) {
  const m = new Map();
  ((C && C.capitulos) || []).forEach((cap, ci) => (cap.bloques || []).forEach((b, i) => {
    const { id, ...resto } = b;
    m.set(b.id, { cap: cap.id, ci, titulo: cap.titulo, i, tipo: b.tipo, huella: JSON.stringify(resto) });
  }));
  return m;
}

// Qué cambió de A (antes) a B (después): por capítulo, bloques agregados, borrados y cambiados.
function comparar(A, B) {
  const a = mapa(A), b = mapa(B), caps = new Map();
  const cap = (x) => { if (!caps.has(x.cap)) caps.set(x.cap, { titulo: x.titulo, agregados: 0, borrados: 0, cambiados: 0, orden: x.ci }); return caps.get(x.cap); };
  for (const [id, x] of b) { const y = a.get(id); if (!y) cap(x).agregados++; else if (y.huella !== x.huella) cap(x).cambiados++; }
  for (const [id, y] of a) if (!b.has(id)) cap(y).borrados++;
  const lista = [...caps.values()].sort((p, q) => p.orden - q.orden);
  const ids = { agregados: [...b.keys()].filter(id => !a.has(id)), cambiados: [...b.keys()].filter(id => a.has(id) && a.get(id).huella !== b.get(id).huella) };
  return { capitulos: lista, total: lista.reduce((s, c) => s + c.agregados + c.borrados + c.cambiados, 0), ids,
    titulo: (A && A.titulo) !== (B && B.titulo) ? { antes: A && A.titulo, despues: B && B.titulo } : null };
}

// ── Novedades de la biblioteca en la copia de un docente ─────────────────────────────────────
const idsDe = (C) => ((C && C.capitulos) || []).flatMap(c => (c.bloques || []).map(b => b.id));

// Bloques de la biblioteca que la copia todavía no vio (ni tiene, ni conocía al copiar/sumar).
function nuevosDeBiblioteca(copia, lib) {
  const conocidos = new Set([...(copia.baseIds || []), ...idsDe(copia.piezas)]);
  const out = [];
  (lib.piezas.capitulos || []).forEach(cap => (cap.bloques || []).forEach((b, i) => { if (!conocidos.has(b.id)) out.push({ cap: cap.id, capTitulo: cap.titulo, i, bloque: b }); }));
  return out;
}

// Suma a la copia los bloques nuevos de la biblioteca, cada uno después del bloque que lo precede
// en la biblioteca (si la copia lo tiene) o al final de su capítulo; capítulos nuevos, al final.
// Lo que el docente cambió no se toca.
function sumarDeBiblioteca(C, lib, nuevos) {
  const porCap = new Map(C.capitulos.map(c => [c.id, c]));
  let n = 0;
  for (const libCap of lib.piezas.capitulos) {
    const nuevosAqui = nuevos.filter(x => x.cap === libCap.id);
    if (!nuevosAqui.length) continue;
    let destino = porCap.get(libCap.id);
    if (!destino) { destino = { ...JSON.parse(JSON.stringify(libCap)), bloques: [] }; C.capitulos.push(destino); porCap.set(destino.id, destino); }
    for (const x of nuevosAqui) {
      const previos = libCap.bloques.slice(0, x.i).map(b => b.id).reverse();
      const ancla = previos.map(id => destino.bloques.findIndex(b => b.id === id)).find(k => k >= 0);
      destino.bloques.splice(ancla == null ? destino.bloques.length : ancla + 1, 0, JSON.parse(JSON.stringify(x.bloque)));
      n++;
    }
  }
  return n;
}

module.exports = { registrar, asegurarInicial, comparar, nuevosDeBiblioteca, sumarDeBiblioteca, idsDe, ORIGEN, AGRUPAR_MS };
