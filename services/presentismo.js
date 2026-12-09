// Presentismo del personal (specs/presentismo.spec.md).
//
// Funciones PURAS: sin Mongo ni req. Las rutas juntan los documentos y llaman acá.
//
// Regla de fondo: la plataforma dice "presente" solo con una fuente real. Hoy (F1, sin reloj) la
// fuente presencial es la MARCA de la Secretaria; la virtual es la actividad en la plataforma, y
// solo cuenta si ese día es virtual (calendario escolar o asignación del directivo). Sin fuente,
// el estado es "Sin registro" (gris), NUNCA "Ausente" hasta que alguien lo confirma.

const grillaSvc = require('./recursos/horario');
const { TOLERANCIA_MIN } = require('./secretariaPuntualidad');
const L = require('./libroTemas');

const str = (x) => (x == null ? '' : String(x));
const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const horaValida = (h) => HORA_RE.test(str(h));
const aMin = (h) => grillaSvc.aMinutos(h);
const aHHMM = (m) => grillaSvc.aHHMM(m);

// La hora de la escuela (HH:MM) de un Date.
const TZ = process.env.SCHOOL_TZ || 'America/Argentina/Buenos_Aires';
const F_HORA = new Intl.DateTimeFormat('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const horaEscuela = (d = new Date()) => F_HORA.format(d);

// ── Licencias (D3) ───────────────────────────────────────────────────────────────────────────

const TIPOS_LICENCIA = ['enfermedad', 'articulo', 'capacitacion', 'comision', 'otra'];
const ETIQUETA_LICENCIA = { enfermedad: 'Enfermedad', articulo: 'Artículo', capacitacion: 'Capacitación', comision: 'Comisión', otra: 'Otra' };

function validarLicencia(body = {}) {
  const desde = str(body.desde), hasta = str(body.hasta) || desde;
  if (!L.fechaValida(desde) || !L.fechaValida(hasta)) return { ok: false, error: 'Fechas inválidas.' };
  if (hasta < desde) return { ok: false, error: 'La fecha final es anterior a la inicial.' };
  if (L.sumarDias(desde, 366) < hasta) return { ok: false, error: 'Una licencia puede durar como máximo un año.' };
  const tipo = str(body.tipo);
  if (!TIPOS_LICENCIA.includes(tipo)) return { ok: false, error: 'Elegí el tipo de licencia.' };
  const nota = str(body.nota).replace(/\s+/g, ' ').trim().slice(0, 200);
  return { ok: true, licencia: { desde, hasta, tipo, nota } };
}

const licenciaDelDia = (licencias = [], fecha) =>
  licencias.find(l => !l.anulada && l.desde <= fecha && fecha <= l.hasta) || null;

// ── Horario esperado del día ─────────────────────────────────────────────────────────────────

// horarioLaboral: { dias: [{ dia, entrada, salida }] } (personal sin materias, o para pisar el de
// un docente). materias: [{ horarioClases }] de las que dicta (incluidas las de suplencia).
// Devuelve { inicio, fin } en 'HH:MM', o null si ese día no le corresponde nada.
function horarioDelDia({ fecha, grilla, materias = [], horarioLaboral = null }) {
  const dia = L.diaDeSemana(fecha);
  if (horarioLaboral && (horarioLaboral.dias || []).length) {
    const d = horarioLaboral.dias.find(x => Number(x.dia) === dia);
    return d && horaValida(d.entrada) && horaValida(d.salida) ? { inicio: d.entrada, fin: d.salida } : null;
  }
  let ini = null, fin = null;
  for (const m of materias) {
    for (const e of m.horarioClases || []) {
      if (Number(e.dia) !== dia) continue;
      const f = grillaSvc.moduloDe(grilla, e.turno, e.orden);
      if (!f) continue;
      if (ini == null || aMin(f.desde) < ini) ini = aMin(f.desde);
      if (fin == null || aMin(f.hasta) > fin) fin = aMin(f.hasta);
    }
  }
  return ini == null ? null : { inicio: aHHMM(ini), fin: aHHMM(fin) };
}

function validarHorarioLaboral(dias) {
  if (!Array.isArray(dias)) return { ok: false, error: 'Horario inválido.' };
  const out = [];
  const vistos = new Set();
  for (const d of dias) {
    const dia = Number(d && d.dia);
    if (!Number.isInteger(dia) || dia < 1 || dia > 6) return { ok: false, error: 'Día inválido.' };
    if (vistos.has(dia)) continue;
    vistos.add(dia);
    const entrada = str(d.entrada), salida = str(d.salida);
    if (!entrada && !salida) continue;
    if (!horaValida(entrada) || !horaValida(salida)) return { ok: false, error: 'Escribí las horas como HH:MM.' };
    if (aMin(salida) <= aMin(entrada)) return { ok: false, error: 'La salida tiene que ser después de la entrada.' };
    out.push({ dia, entrada, salida });
  }
  out.sort((a, b) => a.dia - b.dia);
  return { ok: true, dias: out };
}

// ── El estado del día ────────────────────────────────────────────────────────────────────────
//
// Estados: 'establecimiento' | 'virtual' | 'licencia' | 'ausente' | 'sinRegistro' |
//          'todavia' (hoy, antes de su hora) | 'noCorresponde'
// marca: PresenciaDia del día ({ entrada, salida, ausente, motivo }) o null.
// ingreso: IngresoDiario del día ({ primeraVez, ultimaVez }) o null.
// diaVirtual: el calendario dice virtual, o el directivo le asignó virtual ese día.
// sinClases: feriado / sin clases en el calendario.
function estadoDelDia({ fecha, hoy, ahoraHHMM = '00:00', horario, marca = null, ingreso = null, licencia = null,
  diaVirtual = false, sinClases = false, tolerancia = TOLERANCIA_MIN }) {
  const base = { fecha, horario, entrada: null, salida: null, fuente: null, tardeMin: 0, licencia: null, motivo: '' };
  if (licencia) return { ...base, estado: 'licencia', licencia: { tipo: licencia.tipo, nota: licencia.nota || '' } };

  // Una marca manual vale aunque ese día "no le corresponda" (vino igual: se registra).
  if (marca && marca.entrada) {
    const tarde = horario ? Math.max(0, aMin(marca.entrada) - aMin(horario.inicio)) : 0;
    // fuente: 'reloj' si la entrada vino de la fichada (specs/control-personal-zkteco.spec.md), 'manual'
    // si la cargó o corrigió la Secretaria. relojEntrada/relojSalida: lo que marcó el reloj igual.
    return { ...base, estado: 'establecimiento', entrada: marca.entrada, salida: marca.salida || null, fuente: marca.fuente === 'reloj' ? 'reloj' : 'manual',
      relojEntrada: marca.relojEntrada || null, relojSalida: marca.relojSalida || null,
      tardeMin: tarde > tolerancia ? tarde : 0, motivo: marca.motivo || '' };
  }
  if (marca && marca.ausente) return { ...base, estado: 'ausente', motivo: marca.motivo || '' };
  if (sinClases || !horario) return { ...base, estado: 'noCorresponde' };

  if (diaVirtual && ingreso) {
    return { ...base, estado: 'virtual', entrada: horaEscuela(new Date(ingreso.primeraVez)),
      salida: ingreso.ultimaVez ? horaEscuela(new Date(ingreso.ultimaVez)) : null, fuente: 'virtual' };
  }
  if (fecha === hoy && aMin(ahoraHHMM) < aMin(horario.inicio)) return { ...base, estado: 'todavia' };
  if (fecha > hoy) return { ...base, estado: 'todavia' };
  return { ...base, estado: 'sinRegistro' };
}

const ETIQUETA_ESTADO = {
  establecimiento: 'En el establecimiento',
  virtual: 'Presente virtual',
  licencia: 'Licencia',
  ausente: 'Ausente',
  sinRegistro: 'Sin registro',
  todavia: 'Todavía no',
  noCorresponde: 'No le corresponde',
};

function resumen(estados = []) {
  const c = (e) => estados.filter(x => x.estado === e).length;
  return { establecimiento: c('establecimiento'), virtual: c('virtual'), licencia: c('licencia'),
    ausente: c('ausente'), sinRegistro: c('sinRegistro'), tarde: estados.filter(x => x.tardeMin > 0).length };
}

// ── Suplencias (D6) ──────────────────────────────────────────────────────────────────────────

function validarSuplencia(body = {}, licencia) {
  const desde = str(body.desde) || (licencia && licencia.desde);
  const hasta = str(body.hasta) || (licencia && licencia.hasta);
  if (!L.fechaValida(desde) || !L.fechaValida(hasta)) return { ok: false, error: 'Fechas inválidas.' };
  if (hasta < desde) return { ok: false, error: 'La fecha final es anterior a la inicial.' };
  if (L.sumarDias(desde, 366) < hasta) return { ok: false, error: 'Una suplencia puede durar como máximo un año.' };
  return { ok: true, desde, hasta };
}

// ¿Esta suplencia vale hoy?
const suplenciaActiva = (s, hoy) => !!s && !s.terminadaEl && s.desde <= hoy && hoy <= s.hasta;

// ── Mes de una persona (F3) ──────────────────────────────────────────────────────────────────

function diasDelMes(mes) {   // 'YYYY-MM'
  if (!/^\d{4}-\d{2}$/.test(str(mes))) return [];
  const out = [];
  for (let f = `${mes}-01`; f.slice(0, 7) === mes; f = L.sumarDias(f, 1)) out.push(f);
  return out;
}

function csvDelMes(nombre, filas = []) {
  const q = (s) => `"${str(s).replace(/"/g, '""')}"`;
  const lineas = [['Persona', 'Fecha', 'Horario', 'Entrada', 'Salida', 'Estado', 'Tarde (min)', 'Nota'].map(q).join(';')];
  for (const f of filas) {
    lineas.push([nombre, f.fecha, f.horario ? `${f.horario.inicio}-${f.horario.fin}` : '', f.entrada || '', f.salida || '',
      ETIQUETA_ESTADO[f.estado] || f.estado, f.tardeMin || '', f.licencia ? `${ETIQUETA_LICENCIA[f.licencia.tipo]} ${f.licencia.nota}`.trim() : f.motivo].map(q).join(';'));
  }
  return '﻿' + lineas.join('\r\n');
}

module.exports = {
  horaEscuela, horaValida, TIPOS_LICENCIA, ETIQUETA_LICENCIA, validarLicencia, licenciaDelDia,
  horarioDelDia, validarHorarioLaboral, estadoDelDia, ETIQUETA_ESTADO, resumen,
  validarSuplencia, suplenciaActiva, diasDelMes, csvDelMes,
};
