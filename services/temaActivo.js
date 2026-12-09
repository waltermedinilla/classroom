// ¿Qué tema de fecha está activo? (config/themes.js). La misma regla que views/partials/header.ejs:
// el tema tiene que estar aceptado por la escuela y la fecha de hoy (MM-DD, hora de Mendoza) dentro
// del período; un período que cruza el año (12-18 → 01-06) se respeta.
const School = require('../models/School');

function mmddHoy(ahora = new Date()) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Mendoza', month: '2-digit', day: '2-digit' }).formatToParts(ahora);
  return `${p.find(x => x.type === 'month').value}-${p.find(x => x.type === 'day').value}`;
}
function enRango(desde, hasta, mmdd) {
  if (!desde || !hasta) return false;
  return desde > hasta ? (mmdd >= desde || mmdd <= hasta) : (mmdd >= desde && mmdd <= hasta);
}
function activo(school, ahora = new Date()) {
  const mmdd = mmddHoy(ahora);
  return ((school && school.themes) || []).find(t => t.status === 'accepted' && enRango(t.startDate, t.endDate, mmdd)) || null;
}

// La pantalla de ingreso no sabe de qué escuela es la persona: el gorrito va en el logo si alguna
// escuela tiene Navidad activa con los gorritos prendidos. Se guarda 5 minutos para no consultar en cada visita.
let cache = { hasta: 0, valor: false };
async function navidadEnLogin(ahora = new Date()) {
  if (Date.now() < cache.hasta) return cache.valor;
  let valor = false;
  try {
    const escuelas = await School.find({ themes: { $elemMatch: { slug: 'navidad', status: 'accepted' } } }).select('themes').lean();
    valor = escuelas.some(s => { const t = activo(s, ahora); return t && t.slug === 'navidad' && !(t.config && t.config.gorritos && t.config.gorritos.enabled === false); });
  } catch (e) { valor = false; }
  cache = { hasta: Date.now() + 5 * 60 * 1000, valor };
  return valor;
}
const _limpiarCache = () => { cache = { hasta: 0, valor: false }; };

module.exports = { mmddHoy, enRango, activo, navidadEnLogin, _limpiarCache };
