// Armador IA: la cola de trabajos. Corre en el servidor (cada proceso de PM2 toma de a uno, con
// reclamo atómico en Mongo), avisa el avance paso a paso y frena al llegar al tope de la tarea.
const mongoose = require('mongoose');
const logger = require('../../config/logger');
const CL = require('./cliente');
const T = require('./tareas');

const modelos = () => ({
  ArmadorTrabajo: require('../../models/ArmadorTrabajo'), ArmadorTarea: require('../../models/ArmadorTarea'),
  ArmadorConexion: require('../../models/ArmadorConexion'), ArmadorFuente: require('../../models/ArmadorFuente'),
  BancoImagen: require('../../models/BancoImagen'), Cuadernillo: require('../../models/Cuadernillo'),
  CuadernilloVersion: require('../../models/CuadernilloVersion'), DocumentoTexto: require('../../models/DocumentoTexto'),
  DcpTemario: require('../../models/DcpTemario'),
});

class Tope extends Error {}

async function correr(trabajo, { fetchImpl } = {}) {
  const M = modelos();
  const tarea = await M.ArmadorTarea.findById(trabajo.tarea);
  const conexion = tarea && await M.ArmadorConexion.findById(tarea.conexion);
  if (!tarea || !conexion) throw new T.Parar('La tarea o su conexión ya no existen.');
  const fuentes = [];
  for (const f of trabajo.fuentes) { const doc = await M.ArmadorFuente.findById(f.fuente).lean(); if (doc) fuentes.push({ doc, desde: f.desde || 1, hasta: f.hasta || doc.paginas || 1 }); }
  const precios = { entrada: tarea.precioEntrada, salida: tarea.precioSalida };
  let guardado = Promise.resolve();
  const guardar = () => { guardado = guardado.then(() => trabajo.save()).catch(() => {}); return guardado; };
  const ctx = {
    trabajo, tarea, fuentes, modelos: M, fetchImpl,
    extra: tarea.prompt && tarea.tipo !== 'libre' ? `\n\nIndicaciones del superadministrador para esta tarea (se suman a las reglas de arriba, no las cambian):\n${tarea.prompt}` : '',
    paso(texto) {
      trabajo.pasos.forEach(p => { if (p.estado === 'actual') p.estado = 'hecho'; });
      const p = trabajo.pasos.find(x => x.texto === texto && x.estado === 'pendiente');
      if (p) p.estado = 'actual'; else trabajo.pasos.push({ texto, estado: 'actual' });
      trabajo.markModified('pasos'); guardar();
    },
    agregarPasos(lista) { for (const texto of lista) if (!trabajo.pasos.some(p => p.texto === texto)) trabajo.pasos.push({ texto, estado: 'pendiente' }); trabajo.markModified('pasos'); },
    avance(n) { trabajo.avance = Math.max(trabajo.avance, Math.min(99, n)); guardar(); },
    check() { /* se lee el pedido de cancelar al guardar cada paso */ if (trabajo._cancelar) throw new T.Parar('Cancelado.'); },
    async ia(messages, o = {}) {
      // El máximo de la tarea es un piso: los pasos piden poco (p. ej. 2500 para el índice), pero un
      // modelo que razona gasta tokens pensando y con eso no llega a cerrar el JSON.
      let max = Math.max(o.maxTokens || 0, tarea.maxTokens || 0, ctx.maxAprendido || 0) || 4000;
      let r = await CL.chat(conexion, tarea.modelo, messages, { json: true, maxTokens: max, temperature: tarea.temperatura, precios, sesion: String(trabajo._id), fetchImpl });
      cuenta(r);
      // Si se cortó por largo, un reintento con el doble (hasta 32 000).
      if (!r.ok && r.cortado && max < 32000) {
        max = Math.min(32000, max * 2);
        r = await CL.chat(conexion, tarea.modelo, messages, { json: true, maxTokens: max, temperature: tarea.temperatura, precios, sesion: String(trabajo._id), fetchImpl });
        cuenta(r);
        if (r.ok) ctx.maxAprendido = max;   // los pasos siguientes ya piden ese máximo y no gastan un intento
      }
      if (!r.ok) { if (r.texto) trabajo.respuestaFallida = r.texto; throw new T.Parar(r.error); }
      return r.json;
    },
    // Para lotes (imágenes, páginas): un lote que falla se saltea; tres fallas seguidas cortan el trabajo.
    async iaSuave(messages, o) {
      try { const r = await ctx.ia(messages, o); ctx.fallas = 0; return r; } catch (e) {
        if (e instanceof Tope || trabajo._cancelar) throw e;
        ctx.fallas = (ctx.fallas || 0) + 1;
        if (ctx.fallas >= 3) throw e;
        return {};
      }
    },
    async iaTexto(messages) {
      const r = await CL.chat(conexion, tarea.modelo, messages, { json: false, maxTokens: tarea.maxTokens, temperature: tarea.temperatura, precios, sesion: String(trabajo._id), fetchImpl });
      cuenta(r);
      if (!r.ok) throw new T.Parar(r.error);
      return r.texto;
    },
  };
  function cuenta(r) {
    if (r.uso) { trabajo.tokensEntrada += r.uso.entrada; trabajo.tokensSalida += r.uso.salida; trabajo.costo = Math.round((trabajo.costo + (r.uso.costo || 0)) * 1e6) / 1e6; }
    if (tarea.topeUsd > 0 && trabajo.costo > tarea.topeUsd) throw new Tope(`Se llegó al tope de US$ ${tarea.topeUsd} de esta tarea.`);
  }
  // Pedido de cancelar: se mira en la base cada 5 s mientras corre.
  const vig = setInterval(async () => { const x = await M.ArmadorTrabajo.findById(trabajo._id).select('cancelar').lean().catch(() => null); if (x && x.cancelar) trabajo._cancelar = true; }, 5000);
  try {
    // El piloto puede pedirle a la tarea Redactor otra acción (completar lo que falta).
    // y cualquier tarea Redactor o Controlador puede sacar el temario del DCP de una materia.
    const pedida = trabajo.parametros && trabajo.parametros.accion;
    const accion = pedida === 'completar' || pedida === 'temario' ? pedida : tarea.tipo;
    const fn = T[accion];
    if (!fn) throw new T.Parar('Tipo de tarea desconocido.');
    await fn(ctx);
    trabajo.pasos.forEach(p => { if (p.estado !== 'error') p.estado = 'hecho'; });
    trabajo.estado = 'listo'; trabajo.avance = 100;
  } catch (e) {
    trabajo.pasos.forEach(p => { if (p.estado === 'actual') p.estado = 'error'; });
    trabajo.estado = trabajo._cancelar ? 'cancelado' : 'error';
    trabajo.error = e instanceof T.Parar || e instanceof Tope ? e.message : 'Error interno: ' + e.message;
    // Lo que ya se guardó (imágenes del banco) queda: el resultado parcial sirve.
    if (trabajo.resultado.imagenes.length) trabajo.resultado.texto = `${trabajo.resultado.imagenes.length} imágenes guardadas antes de cortar.`;
    if (!(e instanceof T.Parar) && !(e instanceof Tope)) logger.warn(`armador: ${e.stack || e.message}`);
  } finally {
    clearInterval(vig);
    await guardado;
    trabajo.fin = new Date(); trabajo.markModified('resultado');
    await trabajo.save();
  }
  return trabajo;
}

let ocupado = false, timer = null;
async function turno() {
  if (ocupado || mongoose.connection.readyState !== 1) return;
  ocupado = true;
  const { ArmadorTrabajo } = modelos();
  try {
    // Uno que quedó «corriendo» más de una hora es de un proceso que se reinició.
    await ArmadorTrabajo.updateMany({ estado: 'corriendo', inicio: { $lt: new Date(Date.now() - 60 * 60 * 1000) } }, { $set: { estado: 'error', error: 'Se interrumpió (el servidor se reinició). Volvé a lanzarlo.' } });
    for (let i = 0; i < 5; i++) {
      const tr = await ArmadorTrabajo.findOneAndUpdate({ estado: 'cola', cancelar: false }, { $set: { estado: 'corriendo', inicio: new Date() } }, { sort: { createdAt: 1 }, new: true });
      if (!tr) break;
      await correr(tr);
    }
  } catch (e) { logger.warn(`armador: ${e.message}`); } finally { ocupado = false; }
}
function despertar() { if (!ocupado) setImmediate(() => turno()); }
function iniciar() { if (timer) return; timer = setInterval(turno, 15000); timer.unref(); despertar(); }

module.exports = { iniciar, despertar, correr, turno };
