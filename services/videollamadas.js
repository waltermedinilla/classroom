// Cuentas de la solapa Videollamadas (specs/monitor-videollamadas.spec.md). Puras: reciben lo
// que ya se leyó de la base o del proceso de video y arman lo que pinta la página.

const { comoTermino } = require('./transmision');
const { GRACIA_MS } = require('../config/transmision');

const PROBLEMAS = ['error', 'desconexion', 'caida'];
const esProblema = (t) => PROBLEMAS.includes(t.cerradaPor);
const segundosDe = (t, ahora) => Math.max(0, Math.round(((t.terminadaAt ? new Date(t.terminadaAt) : ahora) - new Date(t.iniciadaAt)) / 1000));
// Para los totales y el ranking, una transmisión cuenta como mucho 4 horas: ninguna clase dura
// más, y una que quedó colgada (como las fantasma de antes del 28/11) no puede inflar las horas
// ni encabezar el ranking. La lista sí muestra la duración real.
const TOPE_SEG = 4 * 60 * 60;
const materiaDe = (c) => [c && c.name, c && c.division && c.division.name].filter(Boolean).join(' · ');

// MV-01 a MV-03.
function resumenPeriodo(lista = [], { ahora = new Date() } = {}) {
  const r = {
    total: lista.length, segundos: 0, docentes: 0, problemas: 0, pico: 0,
    porMotivo: { docente: 0, 'cierre-sala': 0, desconexion: 0, error: 0, caida: 0, enCurso: 0 },
    errores: {}, equipos: { computadora: { total: 0, problemas: 0 }, celular: { total: 0, problemas: 0 }, sinDato: { total: 0, problemas: 0 } },
    navegadores: {}, aviso: '', ranking: [],
  };
  const porDocente = new Map();
  for (const t of lista) {
    const seg = Math.min(TOPE_SEG, segundosDe(t, ahora));
    r.segundos += seg;
    r.pico = Math.max(r.pico, t.picoEspectadores || 0);
    const prob = esProblema(t);
    if (prob) r.problemas++;
    if (!t.terminadaAt) r.porMotivo.enCurso++;
    else if (t.cerradaPor in r.porMotivo) r.porMotivo[t.cerradaPor]++;
    if (t.cerradaPor === 'error') { const n = (t.error && t.error.nombre) || 'otro'; r.errores[n] = (r.errores[n] || 0) + 1; }
    const tipo = (t.equipo && t.equipo.tipo) || 'sinDato';
    const eq = r.equipos[tipo] || r.equipos.sinDato;
    eq.total++; if (prob) eq.problemas++;
    if (t.equipo && t.equipo.navegador) r.navegadores[t.equipo.navegador] = (r.navegadores[t.equipo.navegador] || 0) + 1;

    const id = String(t.docente || t.docenteNombre || '');
    const d = porDocente.get(id) || { nombre: t.docenteNombre || '—', veces: 0, segundos: 0, pico: 0, problemas: 0, sumaEstrellas: 0, valoradas: 0 };
    d.veces++; d.segundos += seg; d.pico = Math.max(d.pico, t.picoEspectadores || 0); if (prob) d.problemas++;
    if (t.valoracion && t.valoracion.estrellas) { d.sumaEstrellas += t.valoracion.estrellas; d.valoradas++; }
    porDocente.set(id, d);
  }
  r.docentes = porDocente.size;
  r.ranking = [...porDocente.values()]
    .map(({ sumaEstrellas, valoradas, ...d }) => ({ ...d, estrellas: valoradas ? Math.round(sumaEstrellas / valoradas * 10) / 10 : null }))
    .sort((a, b) => b.segundos - a.segundos || b.veces - a.veces);
  // MV-03: un tipo de equipo que concentra más de la mitad de los problemas (con al menos 3).
  if (r.problemas >= 3) {
    for (const [tipo, nombre] of [['celular', 'El celular'], ['computadora', 'La computadora']]) {
      const p = r.equipos[tipo].problemas;
      if (p * 2 > r.problemas) r.aviso = `${nombre} concentra ${p} de los ${r.problemas} problemas.`;
    }
  }
  return r;
}

function filaDe(t, { ahora = new Date() } = {}) {
  const c = t.course || {};
  return {
    iniciadaAt: t.iniciadaAt, segundos: segundosDe(t, ahora), enCurso: !t.terminadaAt,
    docente: t.docenteNombre || '', materia: materiaDe(c), soloVoz: !!t.soloVoz,
    como: t.terminadaAt ? comoTermino(t) : 'en curso', problema: esProblema(t), motivo: t.cerradaPor || '',
    equipo: t.equipo && t.equipo.tipo ? `${t.equipo.tipo} (${t.equipo.navegador})` : '',
    pico: t.picoEspectadores || 0,
    estrellas: (t.valoracion && t.valoracion.estrellas) || null,
    enlace: c._id && t.session ? `/courses/${c._id}/sala/clases/${t.session}` : '',
  };
}

// "Ahora": las clases al aire según la base, con lo que sabe el proceso de video de cada una.
function clasesAhora(sesiones = [], abiertas = [], video = null, cupo = null, ahora = new Date()) {
  const porSesion = new Map(abiertas.map(t => [String(t.session), t]));
  const capas = new Map(((cupo && cupo.clases) || []).map(c => [String(c.id), c.capa]));
  const gracia = (video && video.enGracia) || {};
  return sesiones.map(s => {
    const id = String(s._id), t = s.transmision || {}, reg = porSesion.get(id) || {};
    const sala = (video && video.salas && video.salas[id]) || null;
    const desde = gracia[id] ? Number(gracia[id]) : null;
    return {
      docente: reg.docenteNombre || '', materia: materiaDe(reg.course || s.course),
      desde: t.iniciadaAt, minutos: t.iniciadaAt ? Math.round((ahora - new Date(t.iniciadaAt)) / 60000) : 0,
      mirando: sala ? sala.espectadores : 0, soloVoz: !!t.soloVoz,
      // Cámaras de los alumnos prendidas (specs/camaras-alumnos.spec.md).
      camarasAlumnos: sala ? (sala.mosaicos || 0) : 0, modoCamaras: t.camaras || 'apagadas',
      fuentes: { micro: !!t.micro, pantalla: !!t.pantalla, camara: !!t.camara },
      capa: t.soloVoz ? 'voz' : (capas.get(id) || t.capaMax || '360p'),
      reconectando: desde ? { quedanSeg: Math.max(0, Math.round((desde + GRACIA_MS - ahora.getTime()) / 1000)) } : null,
      sinVideo: !!video && !sala && !desde,
      equipo: reg.equipo && reg.equipo.tipo ? `${reg.equipo.tipo} (${reg.equipo.navegador})` : '',
      enlace: s.course ? `/courses/${(s.course._id || s.course)}/sala/clases/${id}` : '',
    };
  });
}

// RN-5: no se guardan ceros repetidos a la noche.
function hayQueGuardar(muestra, anterior) {
  const vacia = (m) => !m || (!m.alAire && !m.mirando && !m.espera);
  return !(vacia(muestra) && vacia(anterior));
}

module.exports = { TOPE_SEG, resumenPeriodo, filaDe, clasesAhora, hayQueGuardar, esProblema, PROBLEMAS };
