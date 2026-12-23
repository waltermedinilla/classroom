// El horario de cada materia, para mostrarlo a docentes y alumnos (specs/encuesta-etapa1.spec.md, E1-B).
//
// Funciones puras. La fuente es Course.horarioClases ({ dia, turno, orden }), que apunta a una franja
// de la grilla de la escuela (models/Horario.js). La HORA se lee de la grilla, igual que la puntualidad
// de Secretaría: si se corre la primera hora, todas las materias se actualizan solas.
const grillaSvc = require('./recursos/horario');

const DIAS = { 1: 'Lun', 2: 'Mar', 3: 'Mié', 4: 'Jue', 5: 'Vie', 6: 'Sáb' };

// [{ dia, desde, hasta }] ordenado. Módulos seguidos del mismo día (uno termina cuando empieza el otro)
// se unen en un solo tramo; con un recreo en medio quedan separados. Lo que no está en la grilla se ignora.
function tramosDeMateria(horarioClases = [], grilla) {
  if (!grillaSvc.horarioCargado(grilla) || !Array.isArray(horarioClases)) return [];
  const mods = [];
  const vistos = new Set();
  for (const e of horarioClases) {
    const f = grillaSvc.moduloDe(grilla, e.turno, e.orden);
    const dia = Number(e.dia);
    if (!f || !DIAS[dia]) continue;
    const k = `${dia}|${f.desde}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    mods.push({ dia, desde: f.desde, hasta: f.hasta });
  }
  mods.sort((a, b) => a.dia - b.dia || grillaSvc.aMinutos(a.desde) - grillaSvc.aMinutos(b.desde));
  const tramos = [];
  for (const m of mods) {
    const u = tramos[tramos.length - 1];
    if (u && u.dia === m.dia && u.hasta === m.desde) u.hasta = m.hasta;
    else tramos.push({ ...m });
  }
  return tramos;
}

// «Lun 08:00–09:20 · Mié 09:40–11:00»; '' sin horario.
function textoHorario(tramos = []) {
  return tramos.map(t => `${DIAS[t.dia]} ${t.desde}–${t.hasta}`).join(' · ');
}

// Las clases de hoy de una lista de materias, ordenadas por hora. `ahora` = está en curso en ahoraMin.
// materias: [{ id, name, division, docente, horarioClases }]
function clasesDeHoy({ materias = [], grilla, dia, ahoraMin = 0 }) {
  const out = [];
  for (const m of materias) {
    for (const t of tramosDeMateria(m.horarioClases, grilla)) {
      if (t.dia !== Number(dia)) continue;
      const d = grillaSvc.aMinutos(t.desde), h = grillaSvc.aMinutos(t.hasta);
      out.push({ id: String(m.id), name: m.name || '', division: m.division || '', docente: m.docente || '',
        desde: t.desde, hasta: t.hasta, ahora: ahoraMin >= d && ahoraMin < h });
    }
  }
  return out.sort((a, b) => grillaSvc.aMinutos(a.desde) - grillaSvc.aMinutos(b.desde) || a.name.localeCompare(b.name, 'es'));
}

module.exports = { DIAS, tramosDeMateria, textoHorario, clasesDeHoy };
