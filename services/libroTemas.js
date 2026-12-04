// Libro de temas digital (specs/libro-de-temas.spec.md).
//
// Funciones PURAS: sin Mongo y sin req. Las rutas (routes/libro.js y la parte de revisión en
// routes/secretaria.js) juntan los documentos y llaman acá.
//
// La idea central: las filas PENDIENTES no se guardan. Se calculan cruzando el horario de la
// materia (Course.horarioClases) con la grilla de la escuela (Horario) y el calendario escolar
// (CalendarioEscolar). En Mongo solo vive lo que el docente completó (LibroTemaFila). Así, si
// la secretaria corrige el horario o carga un feriado, todos los libros se acomodan solos.

const grillaSvc = require('./recursos/horario');

const TZ = process.env.SCHOOL_TZ || 'America/Argentina/Buenos_Aires';
const F_ISO = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

const str = (x) => (x == null ? '' : String(x));
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;

// ── Fechas (siempre 'YYYY-MM-DD' de la escuela) ──────────────────────────────────────────────

const hoyEscuela = (ahora = new Date()) => F_ISO.format(ahora);
const fechaValida = (f) => {
  if (!FECHA_RE.test(str(f))) return false;
  const [y, m, d] = f.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};
const aUTC = (f) => { const [y, m, d] = f.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const deUTC = (dt) => dt.toISOString().slice(0, 10);
const sumarDias = (f, n) => { const dt = aUTC(f); dt.setUTCDate(dt.getUTCDate() + n); return deUTC(dt); };
// 1 = lunes … 6 = sábado, 7 = domingo (como Course.horarioClases).
const diaDeSemana = (f) => { const d = aUTC(f).getUTCDay(); return d === 0 ? 7 : d; };
const DIA_CORTO = { 1: 'lun', 2: 'mar', 3: 'mié', 4: 'jue', 5: 'vie', 6: 'sáb', 7: 'dom' };
const fechaCorta = (f) => `${DIA_CORTO[diaDeSemana(f)]} ${f.slice(8, 10)}/${f.slice(5, 7)}`;

// Inicio del ciclo por defecto: 1 de marzo del año de `hoy` (en Mendoza las clases arrancan a
// fines de febrero o principios de marzo). La secretaria lo puede cambiar en el calendario.
const inicioPorDefecto = (hoy) => `${hoy.slice(0, 4)}-03-01`;

// ── Reglas (sección 2 de la spec) ────────────────────────────────────────────────────────────

const LIMITES = { objetivo: 30, contenido: 90, actividades: 120 };
const TIPOS = ['clase', 'virtual', 'evaluacion', 'ausente', 'sinActividad'];
const ETIQUETA_TIPO = { clase: 'Clase', virtual: 'Virtual', evaluacion: 'Evaluación', ausente: 'Docente ausente', sinActividad: 'Sin actividad' };
// Los tipos que no piden objetivo/contenido/actividades.
const SIN_TEXTO = ['ausente', 'sinActividad'];

// El objetivo tiene que ser UNA palabra terminada en -ar/-er/-ir ("Identificar"). Devuelve el
// aviso (texto) o '' si está bien. Es un AVISO, no un bloqueo: el docente puede guardar igual
// (hay infinitivos con pronombre, "Conocerse", que la regla simple no contempla).
function avisoObjetivo(objetivo) {
  const o = str(objetivo).trim();
  if (!o) return '';
  if (/\s/.test(o)) return 'El objetivo va con un solo verbo en infinitivo (por ejemplo: "Identificar").';
  if (!/(ar|er|ir|ír)(se)?$/i.test(o)) return 'El objetivo tiene que ser un verbo en infinitivo (terminado en -ar, -er o -ir).';
  return '';
}

// Limpia y valida lo que manda el navegador para UNA fila. Devuelve { ok, fila | error }.
function validarFila(body = {}) {
  const tipo = TIPOS.includes(body.tipo) ? body.tipo : 'clase';
  const limpio = (k) => str(body[k]).replace(/\s+/g, ' ').trim();
  const fila = { tipo, objetivo: '', contenido: '', actividades: '' };
  if (!SIN_TEXTO.includes(tipo)) {
    for (const k of ['objetivo', 'contenido', 'actividades']) {
      const v = limpio(k);
      if (v.length > LIMITES[k]) return { ok: false, error: `El ${k === 'actividades' ? 'campo actividades' : k} supera los ${LIMITES[k]} caracteres.` };
      fila[k] = v;
    }
    // Objetivo con mayúscula inicial, como se escribe en el libro.
    if (fila.objetivo) fila.objetivo = fila.objetivo.charAt(0).toLocaleUpperCase('es-AR') + fila.objetivo.slice(1);
  } else {
    const nota = limpio('contenido');
    if (nota.length > LIMITES.contenido) return { ok: false, error: `La nota supera los ${LIMITES.contenido} caracteres.` };
    fila.contenido = nota;   // un motivo opcional ("Acto del 25 de Mayo")
  }
  return { ok: true, fila };
}

// ¿La fila guardada cuenta como COMPLETA?
function completa(f) {
  if (!f) return false;
  if (SIN_TEXTO.includes(f.tipo)) return true;
  return !!(str(f.objetivo).trim() && str(f.contenido).trim() && str(f.actividades).trim());
}

// ── Las filas esperadas (sección 1 y 3) ──────────────────────────────────────────────────────

// Clave única de una fila: fecha + módulo de la grilla.
const claveFila = (fecha, turno, orden) => `${fecha}|${turno}|${Number(orden)}`;

// Orden de los turnos dentro del día, según la grilla (mañana antes que tarde).
function ordenTurnos(grilla) {
  return new Map(((grilla && grilla.turnos) || []).map((t, i) => [t.id, i]));
}

// calendario: [{ fecha, tipo: 'feriado'|'sinClase'|'virtual'|'evento', nombre }]
// Devuelve las filas esperadas de la materia entre `desde` y `hasta` (inclusive), en orden:
//   [{ fecha, turno, orden, label, desde, hasta, n (1.. del día), dia, especial, tipoSugerido }]
// - feriado / sinClase → no hay filas ese día.
// - virtual → las filas vienen con tipoSugerido 'virtual' (Zonda con virtualidad).
// - evento  → las filas existen y llevan la nota (Escuela Abierta).
function filasEsperadas({ horarioClases = [], grilla, calendario = [], desde, hasta, maxDias = 400 }) {
  if (!grillaSvc.horarioCargado(grilla) || !fechaValida(desde) || !fechaValida(hasta) || desde > hasta) return [];
  const ot = ordenTurnos(grilla);
  const porDia = new Map();
  for (const e of horarioClases) {
    const f = grillaSvc.moduloDe(grilla, e.turno, e.orden);
    if (!f) continue;   // franja que ya no existe: se ignora (igual que la puntualidad)
    const d = Number(e.dia);
    if (!porDia.has(d)) porDia.set(d, []);
    porDia.get(d).push({ turno: e.turno, orden: Number(e.orden), label: f.label, desde: f.desde, hasta: f.hasta });
  }
  for (const l of porDia.values()) l.sort((a, b) => (ot.get(a.turno) ?? 99) - (ot.get(b.turno) ?? 99) || a.orden - b.orden);
  if (!porDia.size) return [];

  const cal = new Map();
  for (const c of calendario) if (fechaValida(c.fecha)) cal.set(c.fecha, c);

  const out = [];
  let f = desde, vueltas = 0;
  while (f <= hasta && vueltas++ < maxDias) {
    const mods = porDia.get(diaDeSemana(f));
    const c = cal.get(f);
    if (mods && !(c && (c.tipo === 'feriado' || c.tipo === 'sinClase'))) {
      mods.forEach((m, i) => out.push({
        fecha: f, dia: diaDeSemana(f), ...m, n: i + 1,
        especial: c ? { tipo: c.tipo, nombre: c.nombre || '' } : null,
        tipoSugerido: c && c.tipo === 'virtual' ? 'virtual' : 'clase',
      }));
    }
    f = sumarDias(f, 1);
  }
  return out;
}

// Junta lo esperado con lo guardado. Una fila guardada cuyo módulo ya no está en el horario
// (porque cambió) NO se pierde: se muestra igual, marcada `fueraDeHorario`.
// guardadas: [{ fecha, turno, orden, tipo, objetivo, contenido, actividades, observaciones, ... }]
// visadoHasta: 'YYYY-MM-DD' | null. hoy: 'YYYY-MM-DD'.
// desde/hasta (opcionales): lo guardado fuera del ciclo lectivo no se muestra (queda en la base).
function armarLibro({ esperadas = [], guardadas = [], visadoHasta = null, hoy, desde = null, hasta = null }) {
  const porClave = new Map(guardadas.map(g => [claveFila(g.fecha, g.turno, g.orden), g]));
  const usadas = new Set();
  const filas = esperadas.map(e => {
    const k = claveFila(e.fecha, e.turno, e.orden);
    const g = porClave.get(k) || null;
    if (g) usadas.add(k);
    return fila(e, g, false);
  });
  for (const [k, g] of porClave) {
    if (usadas.has(k)) continue;
    if ((desde && g.fecha < desde) || (hasta && g.fecha > hasta)) continue;
    filas.push(fila({ fecha: g.fecha, turno: g.turno, orden: Number(g.orden), label: g.label || `${g.orden}ª`, n: null,
      especial: null, tipoSugerido: 'clase', dia: diaDeSemana(g.fecha) }, g, true));
  }
  filas.sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.n ?? 99) - (b.n ?? 99) || a.orden - b.orden);

  function fila(e, g, fuera) {
    const pasada = e.fecha <= hoy;
    const esCompleta = completa(g);
    return {
      clave: claveFila(e.fecha, e.turno, e.orden),
      fecha: e.fecha, fechaCorta: fechaCorta(e.fecha), turno: e.turno, orden: e.orden, label: e.label, n: e.n,
      especial: e.especial, tipoSugerido: e.tipoSugerido, fueraDeHorario: fuera,
      tipo: g ? g.tipo : null,
      objetivo: g ? str(g.objetivo) : '', contenido: g ? str(g.contenido) : '', actividades: g ? str(g.actividades) : '',
      observaciones: g ? (g.observaciones || []) : [],
      completa: esCompleta,
      pendiente: pasada && !esCompleta,
      futura: !pasada,
      visada: !!(visadoHasta && e.fecha <= visadoHasta),
      aviso: g && !SIN_TEXTO.includes(g.tipo) ? avisoObjetivo(g.objetivo) : '',
    };
  }

  const pendientes = filas.filter(f => f.pendiente);
  const resumen = {
    total: filas.filter(f => !f.futura).length,
    completas: filas.filter(f => !f.futura && f.completa).length,
    pendientes: pendientes.length,
    primeraPendiente: pendientes.length ? pendientes[0].clave : null,
    sinLlenarDesde: pendientes.length ? pendientes[0].fecha : null,
    alDia: pendientes.length === 0,
  };
  return { filas, resumen };
}

// "Igual que el módulo anterior": la fila completa inmediatamente anterior (por fecha y orden)
// a `clave`. Devuelve los textos a copiar o null.
function anteriorDe(filas = [], clave) {
  const i = filas.findIndex(f => f.clave === clave);
  for (let j = i - 1; j >= 0; j--) {
    if (filas[j].completa && filas[j].tipo) {
      const f = filas[j];
      return { tipo: f.tipo, objetivo: f.objetivo, contenido: f.contenido, actividades: f.actividades };
    }
  }
  return null;
}

// Una clave de fila que manda el navegador, desarmada y validada contra las filas permitidas.
function parsearClave(clave) {
  const m = /^(\d{4}-\d{2}-\d{2})\|([A-Za-z0-9_-]{1,40})\|(\d{1,2})$/.exec(str(clave));
  if (!m || !fechaValida(m[1])) return null;
  return { fecha: m[1], turno: m[2], orden: Number(m[3]) };
}

// ── Calendario escolar ───────────────────────────────────────────────────────────────────────

const TIPOS_CALENDARIO = ['feriado', 'sinClase', 'virtual', 'evento'];
const ETIQUETA_CALENDARIO = { feriado: 'Feriado', sinClase: 'Sin clases', virtual: 'Clase virtual', evento: 'Evento' };

// body: { desde, hasta?, tipo, nombre }. Un rango carga un día por fecha (máximo 31).
function validarDiaCalendario(body = {}) {
  const desde = str(body.desde || body.fecha).trim();
  const hasta = str(body.hasta).trim() || desde;
  if (!fechaValida(desde) || !fechaValida(hasta)) return { ok: false, error: 'Fecha inválida.' };
  if (hasta < desde) return { ok: false, error: 'La fecha final es anterior a la inicial.' };
  const tipo = str(body.tipo);
  if (!TIPOS_CALENDARIO.includes(tipo)) return { ok: false, error: 'Tipo de día inválido.' };
  const nombre = str(body.nombre).replace(/\s+/g, ' ').trim().slice(0, 80);
  const fechas = [];
  for (let f = desde; f <= hasta && fechas.length <= 31; f = sumarDias(f, 1)) fechas.push(f);
  if (fechas.length > 31) return { ok: false, error: 'Un rango puede tener como máximo 31 días.' };
  return { ok: true, fechas, tipo, nombre };
}

// ── Estado de varias materias (revisión, sección 4) ──────────────────────────────────────────

// Para la lista de la secretaria/directivo: cuántos pendientes y desde cuándo.
function estadoMateria({ horarioClases, grilla, calendario, guardadas, visadoHasta, desde, hoy }) {
  if (!(horarioClases || []).length) return { sinHorario: true };
  const esperadas = filasEsperadas({ horarioClases, grilla, calendario, desde, hasta: hoy });
  const { resumen } = armarLibro({ esperadas, guardadas, visadoHasta, hoy, desde, hasta: hoy });
  return { sinHorario: false, ...resumen, visadoHasta };
}

// ── Sugerencias desde la plataforma (F2) ─────────────────────────────────────────────────────

// actividades: [{ title, type }] publicadas ese día en la materia; salas: [{ title }] clases en
// la sala en vivo. Devuelve propuestas para la fila, de la más útil a la menos.
function sugerenciasDelDia({ actividades = [], salas = [] }) {
  const out = [];
  // "TP: …" o "Evaluación: …", salvo que el título ya lo diga.
  const prefijo = (a) => {
    const t = str(a.title).trim();
    if (a.type === 'tp') return /^t\.?\s?p\b|trabajo pr[aá]ctico/i.test(t) ? '' : 'TP: ';
    if (a.type === 'evaluacion') return /evaluaci[oó]n|examen|prueba/i.test(t) ? '' : 'Evaluación: ';
    return 'Actividad en la plataforma: ';
  };
  const corta = (t, n) => { t = str(t).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
  for (const a of actividades) {
    const evaluacion = a.type === 'evaluacion' || a.type === 'tp';
    out.push({
      origen: 'actividad',
      texto: `Publicaste "${corta(a.title, 60)}"`,
      fila: {
        tipo: evaluacion ? 'evaluacion' : 'clase',
        objetivo: evaluacion ? 'Evaluar' : '',
        contenido: corta(a.title, LIMITES.contenido),
        actividades: corta(prefijo(a) + a.title, LIMITES.actividades),
      },
    });
  }
  for (const s of salas) {
    const t = str(s.title).trim();
    out.push({
      origen: 'sala',
      texto: t ? `Diste clase en la sala en vivo: "${corta(t, 60)}"` : 'Diste clase en la sala en vivo',
      fila: { tipo: 'clase', objetivo: '', contenido: t ? corta(t, LIMITES.contenido) : '', actividades: 'Clase en la sala en vivo' },
    });
  }
  return out;
}

module.exports = {
  sugerenciasDelDia,
  hoyEscuela, fechaValida, sumarDias, diaDeSemana, fechaCorta, inicioPorDefecto,
  LIMITES, TIPOS, ETIQUETA_TIPO, SIN_TEXTO, avisoObjetivo, validarFila, completa,
  claveFila, parsearClave, filasEsperadas, armarLibro, anteriorDe,
  TIPOS_CALENDARIO, ETIQUETA_CALENDARIO, validarDiaCalendario, estadoMateria,
};
