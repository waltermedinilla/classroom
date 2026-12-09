// Inglés: las reglas del progreso (W5, W9) — XP con tope diario, racha con feriados, vidas que nunca
// se compran, palabras dominadas e insignias. Funciones puras; las usa routes/ingles.js.

const VIDAS = 5;
const TOPE_DIARIO = 150;
const DOMINADA = 3;   // aciertos para dar una palabra por dominada

// Días en hora de Argentina (UTC−3, sin horario de verano).
const dia = (d = new Date()) => new Date(new Date(d).getTime() - 3 * 3600e3).toISOString().slice(0, 10);
const sumarDias = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diaSemana = (s) => new Date(s + 'T12:00:00Z').getUTCDay();   // 0 domingo … 6 sábado
const lunes = (s) => sumarDias(s, -((diaSemana(s) + 6) % 7));

const aObj = (m) => (m instanceof Map ? Object.fromEntries(m) : (m || {}));

function xpSemana(dias, hoy = dia()) {
  const d = aObj(dias); const desde = lunes(hoy);
  return Object.entries(d).filter(([k]) => k >= desde && k <= hoy).reduce((s, [, v]) => s + (v || 0), 0);
}
function xpAnio(dias, hoy = dia()) {
  const d = aObj(dias); const y = hoy.slice(0, 4);
  return Object.entries(d).filter(([k]) => k.startsWith(y)).reduce((s, [, v]) => s + (v || 0), 0);
}

// XP de un nodo terminado.
function xpDe(tipo, aciertos, total, repetido = false) {
  let xp = 0;
  if (tipo === 'leccion' || tipo === 'repaso') xp = 10 + aciertos + (total > 0 && aciertos === total ? 5 : 0);
  else if (tipo === 'cofre') xp = 20 + aciertos;
  return repetido ? Math.floor(xp / 2) : xp;
}

// Cuánto de `xp` entra hoy sin pasar el tope diario.
function conTope(dias, hoy, xp) {
  const ya = aObj(dias)[hoy] || 0;
  return Math.max(0, Math.min(xp, TOPE_DIARIO - ya));
}

// Racha. `libre(diaStr)` dice si ese día no corta (fin de semana, feriado, sin clase).
function racha(r, hoy, libre = () => false) {
  const actual = { n: (r && r.n) || 0, ultimo: (r && r.ultimo) || '', mejor: (r && r.mejor) || 0 };
  if (actual.ultimo === hoy) return actual;
  let n = 1;
  if (actual.ultimo && actual.ultimo < hoy) {
    let corta = false;
    for (let d = sumarDias(actual.ultimo, 1); d < hoy; d = sumarDias(d, 1)) {
      if (!libre(d)) { corta = true; break; }
    }
    n = corta ? 1 : actual.n + 1;
  }
  return { n, ultimo: hoy, mejor: Math.max(actual.mejor, n) };
}

// La racha que se MUESTRA hoy: si ya se cortó (pasó un día hábil sin practicar), es 0.
function rachaVigente(r, hoy, libre = () => false) {
  if (!r || !r.ultimo) return 0;
  if (r.ultimo === hoy) return r.n;
  for (let d = sumarDias(r.ultimo, 1); d < hoy; d = sumarDias(d, 1)) if (!libre(d)) return 0;
  return r.n;
}

const finDeSemana = (d) => [0, 6].includes(diaSemana(d));
const libreCon = (diasSinClase = []) => { const s = new Set(diasSinClase); return (d) => finDeSemana(d) || s.has(d); };

// Vidas de hoy: al cambiar el día vuelven a estar todas.
const vidasHoy = (v, hoy) => (!v || v.dia !== hoy ? VIDAS : Math.max(0, Math.min(VIDAS, v.n)));

const INSIGNIAS = [
  { id: 'primera',   titulo: 'Primera lección',      icono: 'flag' },
  { id: 'perfecta',  titulo: 'Lección perfecta',     icono: 'verified' },
  { id: 'racha3',    titulo: '3 días seguidos',      icono: 'local_fire_department' },
  { id: 'racha7',    titulo: '7 días seguidos',      icono: 'local_fire_department' },
  { id: 'racha30',   titulo: '30 días seguidos',     icono: 'whatshot' },
  { id: 'unidad',    titulo: 'Unidad completa',      icono: 'workspace_premium' },
  { id: 'palabras25', titulo: '25 palabras dominadas', icono: 'spellcheck' },
  { id: 'palabras100', titulo: '100 palabras dominadas', icono: 'school' },
];
const INSIGNIA = Object.fromEntries(INSIGNIAS.map(i => [i.id, i]));

// Qué insignias se ganan con este estado (y no se tenían).
function insigniasNuevas(tiene, { lecciones = 0, perfecta = false, racha: n = 0, unidadCompleta = false, dominadas = 0 }) {
  const ya = new Set((tiene || []).map(x => x.id || x));
  const gana = [];
  const si = (cond, id) => { if (cond && !ya.has(id)) gana.push(id); };
  si(lecciones >= 1, 'primera');
  si(perfecta, 'perfecta');
  si(n >= 3, 'racha3'); si(n >= 7, 'racha7'); si(n >= 30, 'racha30');
  si(unidadCompleta, 'unidad');
  si(dominadas >= 25, 'palabras25'); si(dominadas >= 100, 'palabras100');
  return gana;
}

const dominadas = (palabras) => Object.values(aObj(palabras)).filter(x => (x && x.a) >= DOMINADA).length;

// Ranking: los 10 primeros y el propio. `filas` = [{ user, nombre, xp }].
function ranking(filas, yo) {
  const orden = filas.filter(f => f.xp > 0).sort((a, b) => b.xp - a.xp || String(a.nombre).localeCompare(String(b.nombre)));
  const conPuesto = orden.map((f, i) => ({ ...f, puesto: i + 1 }));
  const top = conPuesto.slice(0, 10);
  const propio = conPuesto.find(f => String(f.user) === String(yo)) || null;
  return { top, propio, total: filas.length };
}

module.exports = {
  VIDAS, TOPE_DIARIO, DOMINADA, dia, sumarDias, lunes, diaSemana, xpSemana, xpAnio, xpDe, conTope,
  racha, rachaVigente, finDeSemana, libreCon, vidasHoy, INSIGNIAS, INSIGNIA, insigniasNuevas, dominadas, ranking,
};
