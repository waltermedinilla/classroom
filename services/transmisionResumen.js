// Resumen de cómo terminaron las transmisiones — D4 de specs/transmision-como-termino.spec.md.
// Pura: recibe las transmisiones ya leídas (con course poblado) y arma lo del Monitor.

const { comoTermino } = require('./transmision');

const CORTA_SEG = 30;
const segundos = (t) => (t.terminadaAt ? Math.round((new Date(t.terminadaAt) - new Date(t.iniciadaAt)) / 1000) : null);

function resumenComoTermino(lista = []) {
  const r = {
    total: 0, cortas: 0, enCurso: 0,
    porMotivo: { docente: 0, error: 0, desconexion: 0, 'cierre-sala': 0, caida: 0, '': 0 },
    errores: {},                                   // nombre → cuántas
    porEquipo: { celular: { total: 0, cortas: 0, error: 0 }, computadora: { total: 0, cortas: 0, error: 0 }, '': { total: 0, cortas: 0, error: 0 } },
  };
  for (const t of lista) {
    r.total++;
    const s = segundos(t);
    if (s == null) { r.enCurso++; continue; }
    const corta = s < CORTA_SEG;
    if (corta) r.cortas++;
    const m = t.cerradaPor in r.porMotivo ? t.cerradaPor : '';
    r.porMotivo[m]++;
    if (m === 'error') { const n = (t.error && t.error.nombre) || 'otro'; r.errores[n] = (r.errores[n] || 0) + 1; }
    const e = r.porEquipo[(t.equipo && t.equipo.tipo) || ''] || r.porEquipo[''];
    e.total++; if (corta) e.cortas++; if (m === 'error') e.error++;
  }
  return r;
}

function filaDeTransmision(t) {
  const c = t.course || {};
  return {
    iniciadaAt: t.iniciadaAt, segundos: segundos(t), docente: t.docenteNombre || '',
    materia: [c.name, c.division && c.division.name].filter(Boolean).join(' · '),
    soloVoz: !!t.soloVoz, como: comoTermino(t) || (t.terminadaAt ? '' : 'en curso'),
    falla: t.cerradaPor === 'error',
    equipo: t.equipo && t.equipo.tipo ? `${t.equipo.tipo} (${t.equipo.navegador})` : '',
  };
}

module.exports = { resumenComoTermino, filaDeTransmision, CORTA_SEG };
