// La línea del día de UNA persona (specs/presentismo.spec.md): la arma server.js para el header
// en las pantallas de entrada. Devuelve null cuando no hay nada que decir (no le corresponde y
// no vino), para no ocupar lugar.
const D = require('./presentismoDatos');
const P = require('./presentismo');
const L = require('./libroTemas');

async function lineaDe(user, school) {
  if (!school || !user) return null;
  const hoy = L.hoyEscuela();
  const m = await D.estados({ school: school._id, personas: [user], desde: hoy, hasta: hoy, hoy });
  const e = (m.get(String(user._id)) || [])[0];
  if (!e || (e.estado === 'noCorresponde' && !e.entrada)) return null;
  const aviso = (e.avisos || []).slice(-1)[0] || null;
  return {
    ...e, etiqueta: P.ETIQUETA_ESTADO[e.estado], fechaCorta: L.fechaCorta(hoy),
    licenciaTexto: e.licencia ? P.ETIQUETA_LICENCIA[e.licencia.tipo] : '',
    avisado: aviso ? aviso.texto : '',
  };
}

module.exports = { lineaDe };
