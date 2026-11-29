// Transmisión fantasma — D4 de specs/transmision-reconexion.spec.md.
//
// La base puede creer que una clase está transmitiendo cuando el docente ya no está: cerró la
// pestaña, se le apagó el equipo, se le cortó el WiFi y no volvió, o se reinició el proceso de
// video. Este barrido compara lo que cree la base con lo que sabe el proceso de video y, pasada
// la gracia, cierra la transmisión. Corre en UN solo worker del cluster (server.js).

const { GRACIA_MS } = require('../config/transmision');

// Pura. `video` es lo que contesta GET /estado del proceso de video (o null si no contestó).
// Devuelve { accion: 'nada' | 'marcar' | 'desmarcar' | 'cerrar', cerradaPor? }.
function decidir(sesion, video, ahora = new Date(), graciaMs = GRACIA_MS) {
  const t = (sesion && sesion.transmision) || {};
  if (!t.activa) return { accion: 'nada' };
  // RN-5: sin respuesta del proceso de video no se sabe nada; no se toca.
  if (!video || video.arriba === false) return { accion: 'nada' };

  const sala = (video.salas || {})[String(sesion._id)];
  const hayEmisor = !!(sala && sala.emisor);
  const marcada = t.sinEmisorDesde ? new Date(t.sinEmisorDesde).getTime() : 0;

  if (hayEmisor) return marcada ? { accion: 'desmarcar' } : { accion: 'nada' };
  if (!marcada) return { accion: 'marcar' };
  if (ahora.getTime() - marcada < graciaMs) return { accion: 'nada' };

  // RC-03: si el proceso de video arrancó después de que empezó la transmisión, lo que se cortó
  // fue él (un deploy); si no, fue la conexión del docente.
  const inicio = t.iniciadaAt ? new Date(t.iniciadaAt).getTime() : 0;
  const reinicio = video.arrancoAt && inicio && Number(video.arrancoAt) > inicio;
  return { accion: 'cerrar', cerradaPor: reinicio ? 'caida' : 'desconexion' };
}

// El barrido. Escribe solo cuando algo cambia (RN-4) y cada escritura es condicional, así que
// dos workers que lo corrieran a la vez no harían nada dos veces.
async function barrer({ ahora = new Date() } = {}) {
  const RoomSession = require('../models/RoomSession');
  const tx = require('./transmision');
  const live = require('./liveRoom');
  const medios = require('./mediaClient');

  const activas = await RoomSession.find({ closedAt: null, 'transmision.activa': true })
    .select('_id course school transmision').lean();
  if (!activas.length) return { revisadas: 0, cerradas: 0 };

  medios.olvidar();
  const video = await medios.estado();
  let cerradas = 0;

  for (const s of activas) {
    const d = decidir(s, video, ahora);
    if (d.accion === 'marcar') {
      await RoomSession.updateOne({ _id: s._id, 'transmision.activa': true, 'transmision.sinEmisorDesde': null },
        { $set: { 'transmision.sinEmisorDesde': ahora } });
    } else if (d.accion === 'desmarcar') {
      await RoomSession.updateOne({ _id: s._id }, { $set: { 'transmision.sinEmisorDesde': null } });
    } else if (d.accion === 'cerrar') {
      // Condicional: si otro (el docente tocando "Terminar", el cierre de la sala) llegó antes,
      // no hay nada que cerrar.
      const sigue = await RoomSession.findOneAndUpdate(
        { _id: s._id, 'transmision.activa': true, 'transmision.sinEmisorDesde': s.transmision.sinEmisorDesde },
        { $set: { lastActivityAt: ahora } }, { new: true });
      if (!sigue) continue;
      let datos = null;
      try { datos = await medios.datosDeSala(s._id); } catch (e) { datos = null; }
      await tx.cerrar(sigue, { cerradaPor: d.cerradaPor, metricas: tx.metricasDeMedios(datos) });
      try { await medios.cerrarSala(s._id); } catch (e) { /* mejor esfuerzo */ }
      await live.systemMessage(sigue, d.cerradaPor === 'caida'
        ? 'Se cortó la transmisión: se reinició el servidor de video.'
        : 'Se cortó la transmisión: el docente perdió la conexión.').catch(() => {});
      cerradas++;
    }
  }
  return { revisadas: activas.length, cerradas };
}

module.exports = { decidir, barrer };
