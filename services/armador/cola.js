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
  DcpTemario: require('../../models/DcpTemario'), BancoEjercicio: require('../../models/BancoEjercicio'),
  NotaWeb: require('../../models/NotaWeb'), NotaSitio: require('../../models/NotaSitio'),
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
    // Sin indicaciones propias, las de por defecto del tipo (config/armadorPrompts.js).
    extra: tarea.tipo !== 'libre' && (tarea.prompt || require('../../config/armadorPrompts')[tarea.tipo]) ? `\n\nIndicaciones del superadministrador para esta tarea (se suman a las reglas de arriba, no las cambian):\n${tarea.prompt || require('../../config/armadorPrompts')[tarea.tipo]}` : '',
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
      // Un JSON roto o una demora suelen ser de esa vez: un reintento (con un recordatorio) antes de rendirse.
      if (!r.ok && !r.limite && !r.cortado && (r.texto || /tardó demasiado/.test(r.error || ''))) {
        const otra = r.texto ? [...messages, { role: 'user', content: 'Tu respuesta anterior no era un JSON válido. Devolvé SOLO el JSON, con las comillas dentro de los textos escapadas (\\") o cambiadas por «».' }] : messages;
        const r2 = await CL.chat(conexion, tarea.modelo, otra, { json: true, maxTokens: max, temperature: tarea.temperatura, precios, sesion: String(trabajo._id), fetchImpl });
        cuenta(r2);
        if (r2.ok) r = r2;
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
  // Latido: con varios trabajos a la vez (y dos procesos), «corriendo hace mucho» no alcanza para saber
  // si el proceso que lo corría murió; el latido sí.
  const latir = () => M.ArmadorTrabajo.updateOne({ _id: trabajo._id }, { $set: { latido: new Date() } }).catch(() => {});
  latir();
  const lat = setInterval(latir, 60000);
  try {
    // El piloto puede pedirle a la tarea Redactor otra acción (completar lo que falta).
    // y cualquier tarea Redactor o Controlador puede sacar el temario del DCP de una materia.
    const pedida = trabajo.parametros && trabajo.parametros.accion;
    const accion = ['completar', 'temario', 'ficha', 'evaluar'].includes(pedida) ? pedida : tarea.tipo;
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
    clearInterval(vig); clearInterval(lat);
    await guardado;
    trabajo.fin = new Date(); trabajo.markModified('resultado');
    await trabajo.save();
    // Un trabajo que anduvo prueba que la conexión funciona (el «✓ conexiones funcionando» del Centro de IA
    // antes dependía solo del botón Probar, y daba fallas falsas).
    if (trabajo.estado === 'listo' && (trabajo.costo || 0) > 0) await M.ArmadorConexion.updateOne({ _id: conexion._id }, { $set: { probadoOk: true, probadoEn: new Date(), probadoMsg: `${tarea.modelo} anduvo en un trabajo` } }).catch(() => {});
    // Los que lo esperaban ya pueden correr (con o sin lo que este dejó).
    await M.ArmadorTrabajo.updateMany({ espera: trabajo._id }, { $pull: { espera: trabajo._id } }).catch(() => {});
    if (await M.ArmadorTrabajo.exists({ estado: 'cola' }).catch(() => false)) setImmediate(() => despertar());
  }
  return trabajo;
}

// Varios trabajos a la vez (p. ej. sacar imágenes de un libro mientras se arman cuadernillos): hasta
// ARMADOR_A_LA_VEZ en total entre todos los procesos (por defecto 3). Cada proceso toma trabajos de la
// cola mientras haya lugar; el total se controla en la base después de tomar uno (si se pasó, lo devuelve).
const A_LA_VEZ = () => Math.max(1, Math.min(8, Number(process.env.ARMADOR_A_LA_VEZ) || 3));
let enCurso = 0, buscando = false, timer = null;
async function turno() {
  if (buscando || mongoose.connection.readyState !== 1) return;
  buscando = true;
  const { ArmadorTrabajo } = modelos();
  try {
    await huerfanos();
    while (enCurso < A_LA_VEZ()) {
      const tr = await ArmadorTrabajo.findOneAndUpdate({ estado: 'cola', cancelar: false, $or: [{ espera: { $exists: false } }, { espera: { $size: 0 } }] }, { $set: { estado: 'corriendo', inicio: new Date(), latido: new Date() } }, { sort: { createdAt: 1 }, new: true });
      if (!tr) break;
      if (await ArmadorTrabajo.countDocuments({ estado: 'corriendo' }) > A_LA_VEZ()) {   // el otro proceso llenó el lugar
        await ArmadorTrabajo.updateOne({ _id: tr._id, estado: 'corriendo' }, { $set: { estado: 'cola', inicio: null, latido: null } });
        break;
      }
      enCurso++;
      correr(tr).catch(e => logger.warn(`armador: ${e.message}`)).finally(() => { enCurso--; despertar(); });
    }
  } catch (e) { logger.warn(`armador: ${e.message}`); } finally { buscando = false; }
}
// Un trabajo «corriendo» que no late hace 3 minutos quedó huérfano: el proceso que lo corría se reinició
// (cada subida de un parche recarga el servidor). Si lo habían mandado a cancelar, queda cancelado; si no,
// vuelve a la cola UNA vez para que arranque solo de nuevo; si ya se reintentó, queda con error.
async function huerfanos() {
  const { ArmadorTrabajo } = modelos();
  const viejo = new Date(Date.now() - 3 * 60 * 1000);
  const lista = await ArmadorTrabajo.find({ estado: 'corriendo', $or: [{ latido: { $lt: viejo } }, { latido: null, inicio: { $lt: viejo } }] }).select('cancelar reintentos').lean();
  for (const t of lista) {
    const filtro = { _id: t._id, estado: 'corriendo', $or: [{ latido: { $lt: viejo } }, { latido: null }] };
    if (t.cancelar) await ArmadorTrabajo.updateOne(filtro, { $set: { estado: 'cancelado', fin: new Date() } });
    else if (!(t.reintentos > 0)) await ArmadorTrabajo.updateOne(filtro, { $set: { estado: 'cola', inicio: null, latido: null, pasos: [], avance: 0, error: '' }, $inc: { reintentos: 1 } });
    else await ArmadorTrabajo.updateOne(filtro, { $set: { estado: 'error', error: 'Se interrumpió dos veces (el servidor se reinició). Reintentalo.', fin: new Date() } });
  }  // Esperas colgadas: un trabajo esperado que ya terminó (o se borró) no puede frenar a nadie.
  const esperando = await ArmadorTrabajo.find({ estado: 'cola', 'espera.0': { $exists: true } }).select('espera').lean();
  for (const t of esperando) {
    const vivos = new Set((await ArmadorTrabajo.find({ _id: { $in: t.espera }, estado: { $in: ['cola', 'corriendo'] } }).select('_id').lean()).map(x => String(x._id)));
    const muertos = t.espera.filter(id => !vivos.has(String(id)));
    if (muertos.length) await ArmadorTrabajo.updateOne({ _id: t._id }, { $pull: { espera: { $in: muertos } } });
  }
}
function despertar() { if (!buscando) setImmediate(() => turno()); }
function iniciar() { if (timer) return; timer = setInterval(turno, 15000); timer.unref(); despertar(); }
const ocupados = () => enCurso;

module.exports = { iniciar, despertar, correr, turno, ocupados, huerfanos, A_LA_VEZ };
