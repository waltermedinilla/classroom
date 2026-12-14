// Armador IA — piloto automático (specs/armador-ia.spec.md, «Piloto automático»).
//
// Cada minuto mira si le toca trabajar (encendido, horario, días, topes) y avanza UNA materia a la
// vez por estos pasos, lanzando trabajos en la cola de siempre (services/armador/cola):
//
//   fila → (¿ya hay uno en otra escuela? se copia: «reusado») → armando → controlando
//        → (cubre menos del mínimo y quedan vueltas) completando → controlando … → revisar
//
// Nunca toca lo que ya está en la biblioteca de la escuela: esa materia queda «salteada».
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const logger = require('../../config/logger');
const PLAN = require('../../config/dcpMaterias');
const L = require('../libroTemas');

const M = () => ({
  Piloto: require('../../models/ArmadorPiloto'), Trabajo: require('../../models/ArmadorTrabajo'), Tarea: require('../../models/ArmadorTarea'),
  Conexion: require('../../models/ArmadorConexion'), Cuadernillo: require('../../models/Cuadernillo'), School: require('../../models/School'),
});
const PUB = path.join(__dirname, '../../public');
const MAX_ERRORES = 3;

async function piloto() {
  const { Piloto } = M();
  return (await Piloto.findOne({ clave: 'global' })) || Piloto.create({ clave: 'global' });
}

// Hora y día en Mendoza.
function ahoraEscuela(ahora = new Date()) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: process.env.SCHOOL_TZ || 'America/Argentina/Buenos_Aires', hour: 'numeric', hourCycle: 'h23', weekday: 'short' }).formatToParts(ahora);
  const hora = Number(f.find(x => x.type === 'hour').value);
  const dia = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(f.find(x => x.type === 'weekday').value);
  return { hora, dia };
}
function enHorario(p, ahora = new Date()) {
  const { hora, dia } = ahoraEscuela(ahora);
  if (p.dias && p.dias.length && !p.dias.includes(dia)) return false;
  if (p.horaDesde === p.horaHasta) return true;
  return p.horaDesde < p.horaHasta ? hora >= p.horaDesde && hora < p.horaHasta : hora >= p.horaDesde || hora < p.horaHasta;   // cruza medianoche
}
const inicioDia = (ahora = new Date()) => new Date(`${L.hoyEscuela(ahora)}T03:00:00.000Z`);
const inicioMes = (ahora = new Date()) => new Date(`${L.hoyEscuela(ahora).slice(0, 7)}-01T03:00:00.000Z`);
const manana = (ahora = new Date()) => new Date(inicioDia(ahora).getTime() + 86400000);

async function gastado(desde) {
  const { Trabajo } = M();
  const r = await Trabajo.aggregate([{ $match: { piloto: true, createdAt: { $gte: desde } } }, { $group: { _id: null, c: { $sum: '$costo' } } }]);
  return r[0] ? r[0].c : 0;
}

// Materias del plan de la escuela (por sector), ordenadas: «en preparación» primero, después por año.
async function materiasDe(p) {
  const { School } = M();
  const s = await School.findById(p.school).select('modules.ideas').lean();
  const ideas = (s && s.modules && s.modules.ideas) || {};
  const sectores = (p.sectores && p.sectores.length ? p.sectores : ideas.sectores || []).filter(x => PLAN.SECTORES[x]);
  const prep = new Set(ideas.cuadernilloPreparando || []);
  const lista = [];
  for (const sec of sectores) for (const m of PLAN.SECTORES[sec].materias) lista.push(m);
  return lista.sort((a, b) => (prep.has(b.id) - prep.has(a.id)) || (a.anio - b.anio) || a.nombre.localeCompare(b.nombre)).map(m => m.id);
}

// Arma (o completa) la fila con las materias del plan que no están todavía.
async function armarFila(p) {
  const ids = await materiasDe(p);
  const ya = new Set(p.cola.map(x => x.planMateria));
  let orden = p.cola.reduce((a, x) => Math.max(a, x.orden), 0);
  for (const id of ids) if (!ya.has(id)) p.cola.push({ planMateria: id, orden: ++orden });
  // Lo que salió del plan (cambió el sector) y no empezó, se va.
  p.cola = p.cola.filter(x => ids.includes(x.planMateria) || x.estado !== 'fila');
}

async function lanzar(p, item, tareaId, { destino, parametros }) {
  const { Trabajo, Tarea, Conexion } = M();
  const t = await Tarea.findById(tareaId).lean();
  if (!t || !t.activa) throw new Error('La tarea elegida para el piloto no existe o está pausada.');
  const c = await Conexion.findById(t.conexion).lean();
  if (!c || !c.claveCifrada) throw new Error('La conexión de la tarea no tiene clave.');
  const tr = await Trabajo.create({ tarea: t._id, tareaFoto: { nombre: t.nombre, tipo: parametros.accion || t.tipo, modelo: t.modelo, conexion: c.nombre },
    destino, parametros, piloto: true });
  item.trabajo = tr._id;
  require('./cola').despertar();
  return tr;
}

// Copia un cuadernillo de la biblioteca de otra escuela (B: «una escuela por vez, que lo reutilice»).
// Las imágenes propias del original se copian a la carpeta del nuevo; las del banco son de todos.
async function copiar(orig, school) {
  const { Cuadernillo } = M();
  const nuevo = new Cuadernillo({ school, course: null, owner: null, estado: 'revision', materiaClave: orig.materiaClave, planMateria: orig.planMateria,
    titulo: orig.titulo, plantilla: orig.plantilla, piezas: orig.piezas, base: orig._id });
  let json = JSON.stringify(orig.piezas);
  const prefijo = `/archivos/${orig.school}/cuadernillos/${orig._id}/`;
  if (json.includes(prefijo)) {
    const desde = path.join(PUB, prefijo), hasta = path.join(PUB, `archivos/${school}/cuadernillos/${nuevo._id}/`);
    if (fs.existsSync(desde)) { fs.mkdirSync(hasta, { recursive: true }); for (const f of fs.readdirSync(desde)) fs.copyFileSync(path.join(desde, f), path.join(hasta, f)); }
    json = json.split(prefijo).join(`/archivos/${school}/cuadernillos/${nuevo._id}/`);
    nuevo.piezas = JSON.parse(json);
  }
  if (orig.controlDcp) nuevo.controlDcp = orig.controlDcp;
  await nuevo.save();
  await require('../cuadernilloVersiones').registrar(nuevo, { origen: 'copia', resumen: 'Copiado de la biblioteca de otra escuela' });
  return nuevo;
}

// Un paso de una materia. Devuelve true si hizo algo.
async function avanzar(p, item, ahora) {
  const { Trabajo, Cuadernillo } = M();
  const m = PLAN.MATERIAS[item.planMateria];
  if (!m) { item.estado = 'salteada'; item.mensaje = 'Ya no está en el plan.'; return true; }

  // ¿Hay un trabajo corriendo para esta materia?
  if (item.trabajo) {
    const tr = await Trabajo.findById(item.trabajo).lean();
    if (tr && ['cola', 'corriendo'].includes(tr.estado)) return false;   // sigue esperando
    item.trabajo = null;
    item.costo = Math.round(((item.costo || 0) + ((tr && tr.costo) || 0)) * 1e6) / 1e6;
    if (!tr || tr.estado !== 'listo') {
      const msg = tr ? tr.error || tr.estado : 'El trabajo se perdió.';
      if (/tope/i.test(msg)) { p.pausadoHasta = manana(ahora); p.estadoTexto = 'Pausado hasta mañana: se llegó al tope de una tarea.'; }
      // Límite de uso del proveedor (OpenCode Go: 5 horas, semana, mes): no es culpa de la materia.
      // Se pausa hasta que se renueve y la materia se reintenta igual, sin contarle el error.
      if (/límite de uso/i.test(msg)) {
        p.pausadoHasta = hastaQueRenueve(msg, ahora);
        p.estadoTexto = `Pausado: ${msg.slice(0, 160)} Sigue solo cuando se renueve.`;
        item.mensaje = msg.slice(0, 200);
        return true;
      }
      item.errores += 1; item.mensaje = msg.slice(0, 200);
      if (item.errores >= MAX_ERRORES) { item.estado = 'frenada'; item.mensaje = `Frenada: ${MAX_ERRORES} errores seguidos (${msg.slice(0, 140)})`; }
      return true;   // se reintenta el mismo paso en el próximo turno
    }
    item.errores = 0;
    if (item.estado === 'armando') { item.cuadernillo = tr.resultado.cuadernillo; item.estado = 'controlando'; item.mensaje = ''; }
    else if (item.estado === 'controlando') {
      item.dcp = tr.resultado.informe ? tr.resultado.informe.porcentaje : null;
      if (item.dcp != null && item.dcp < p.coberturaMin && item.vueltas < p.maxVueltas) item.estado = 'completando';
      else { item.estado = 'revisar'; item.terminadoEl = ahora; item.mensaje = item.dcp != null && item.dcp < p.coberturaMin ? `Cubre ${item.dcp} % (no llegó al ${p.coberturaMin} %).` : ''; return true; }
    } else if (item.estado === 'completando') { item.vueltas += 1; item.estado = 'controlando'; }
  }

  // Lanzar lo que corresponde al estado. «armando» sin trabajo es un armado que falló o que se mandó a
  // reintentar: se vuelve a lanzar el Redactor (antes quedaba ahí para siempre sin hacer nada).
  if (item.estado === 'fila' || item.estado === 'armando') {
    // ¿La escuela ya lo tiene (en la biblioteca o en revisión)? No se toca.
    const propio = await Cuadernillo.findOne({ school: p.school, course: null, planMateria: m.id }).select('_id estado').lean();
    if (propio && item.estado === 'armando' && propio.estado === 'revision') {
      // El armado anterior llegó a dejar el cuadernillo: se sigue con el control en vez de armarlo de nuevo.
      item.cuadernillo = propio._id; item.estado = 'controlando';
      await lanzar(p, item, p.tareaControl, { destino: { school: p.school, cuadernillo: item.cuadernillo }, parametros: {} });
      return true;
    }
    if (propio) { item.estado = 'salteada'; item.cuadernillo = propio._id; item.mensaje = propio.estado === 'biblioteca' ? 'Ya tiene en la biblioteca.' : 'Ya hay uno en revisión.'; return true; }
    // ¿Otra escuela ya lo tiene? Se copia (gratis).
    if (p.reusar && item.estado === 'fila') {
      const otro = await Cuadernillo.findOne({ course: null, planMateria: m.id, school: { $ne: p.school }, estado: { $in: ['biblioteca', 'revision'] } }).sort({ estado: 1, updatedAt: -1 }).lean();
      if (otro) {
        const c = await copiar(otro, p.school);
        const esc = await M().School.findById(otro.school).select('name').lean();
        Object.assign(item, { estado: 'reusado', cuadernillo: c._id, dcp: otro.controlDcp ? otro.controlDcp.porcentaje : null, terminadoEl: ahora,
          mensaje: `Copiado de ${esc ? esc.name : 'otra escuela'} (sin gasto).` });
        return true;
      }
    }
    await lanzar(p, item, p.tareaRedactor, { destino: { school: p.school, planMateria: m.id }, parametros: { paginas: p.paginas, plantilla: p.plantilla, enfoque: 'equilibrado' } });
    item.estado = 'armando';
    return true;
  }
  if (item.estado === 'controlando') { await lanzar(p, item, p.tareaControl, { destino: { school: p.school, cuadernillo: item.cuadernillo }, parametros: {} }); return true; }
  if (item.estado === 'completando') { await lanzar(p, item, p.tareaRedactor, { destino: { school: p.school, cuadernillo: item.cuadernillo }, parametros: { accion: 'completar' } }); return true; }
  return false;
}

// «se renueva en 18h 13m» → esa hora (+5 min); si no dice, en una hora.
function hastaQueRenueve(msg, ahora) {
  const m = String(msg).match(/se renueva en ((?:(\d+)d\s*)?(?:(\d+)h\s*)?(?:(\d+)m)?)/i);
  const min = m ? (Number(m[2] || 0) * 1440 + Number(m[3] || 0) * 60 + Number(m[4] || 0)) : 0;
  return new Date(ahora.getTime() + ((min || 55) + 5) * 60000);
}

// Qué está haciendo ahora, para que se vea el avance: «Electrotecnia I · armando: Capítulo 3 · Ley de Ohm (45 %)».
async function progreso(item) {
  const nombre = PLAN.MATERIAS[item.planMateria] ? PLAN.MATERIAS[item.planMateria].nombre : item.planMateria;
  const tr = await M().Trabajo.findById(item.trabajo).select('estado avance pasos espera').lean();
  const fase = { armando: 'armando', controlando: 'controlando contra el DCP', completando: 'completando lo que falta' }[item.estado] || item.estado;
  if (!tr) return `${nombre} · ${fase}`;
  if (tr.estado === 'cola') return `${nombre} · ${fase}: esperando lugar en la cola${tr.espera && tr.espera.length ? ' (antes se procesa el material del profe)' : ''}`;
  const paso = (tr.pasos || []).find(x => x.estado === 'actual');
  return `${nombre} · ${fase}${paso ? `: ${paso.texto}` : ''} (${Math.round(tr.avance || 0)} %)`;
}

let ocupado = false, timer = null;
async function turno(ahora = new Date()) {
  if (ocupado || mongoose.connection.readyState !== 1) return;
  ocupado = true;
  let tomado = false;
  try {
    await piloto();
    // Los 2 procesos de PM2 corren este turno: solo uno a la vez toma el piloto (reclamo atómico).
    const { Piloto } = M();
    tomado = !!(await Piloto.findOneAndUpdate({ clave: 'global', encendido: true, $or: [{ bloqueoHasta: null }, { bloqueoHasta: { $lt: ahora } }] },
      { $set: { bloqueoHasta: new Date(ahora.getTime() + 55000) } }));
    if (!tomado) return;
    const p = await Piloto.findOne({ clave: 'global' });
    if (!p.encendido || !p.school) return;
    if (!p.tareaRedactor || !p.tareaControl) { p.estadoTexto = 'Elegí las tareas del piloto (Redactor y Controlador).'; await p.save(); return; }
    await armarFila(p);
    // Hasta «aLaVez» materias en paralelo (Walter, 2026-12-10: «dale dos a la vez»): primero se avanzan
    // las que están en curso y, si queda lugar y no hay tope que lo impida, se empiezan las siguientes.
    const EN_CURSO = ['armando', 'controlando', 'completando'];
    // Las frenadas por errores que este parche arregla (JSON roto, demora, límite de uso) vuelven a la fila
    // una sola vez (si vuelven a frenarse, quedan frenadas: ahí hay que mirarlas).
    for (const it of p.cola) if (it.estado === 'frenada' && !it.reintentoAuto && /JSON válido|tardó demasiado|429|límite de uso|usage limit/i.test(it.mensaje || '')) {
      it.estado = 'fila'; it.errores = 0; it.reintentoAuto = true; it.mensaje = 'Vuelve a la fila (arreglado el error que la frenó).'; p.markModified('cola');
    }
    const aLaVez = Math.max(1, Math.min(3, p.aLaVez || 1));
    for (const it of p.cola.filter(x => EN_CURSO.includes(x.estado)).sort((a, b) => a.orden - b.orden)) {
      if (await avanzar(p, it, ahora)) p.markModified('cola');
    }
    const enCurso = () => p.cola.filter(x => EN_CURSO.includes(x.estado)).sort((a, b) => a.orden - b.orden);
    let motivo = '';
    // Para empezar una nueva: pausa, horario, máximo por día y topes de gasto.
    if (enCurso().length < aLaVez) {
      const hechosHoy = p.cola.filter(x => x.terminadoEl && x.terminadoEl >= inicioDia(ahora) && x.estado === 'revisar').length;
      const [dia, mes] = await Promise.all([gastado(inicioDia(ahora)), gastado(inicioMes(ahora))]);
      if (p.pausadoHasta && p.pausadoHasta > ahora) motivo = p.estadoTexto && /^Pausado|^Tope/.test(p.estadoTexto) ? p.estadoTexto : 'Pausado hasta mañana.';
      else if (!enHorario(p, ahora)) motivo = 'Esperando su horario.';
      else if (hechosHoy + enCurso().length >= p.maxDia) motivo = `Ya armó ${hechosHoy} hoy (máximo ${p.maxDia}). Sigue mañana.`;
      else if (dia >= p.topeDiaUsd) { p.pausadoHasta = manana(ahora); motivo = `Tope del día (US$ ${p.topeDiaUsd}). Sigue mañana.`; }
      else if (mes >= p.topeMesUsd) motivo = `Tope del mes (US$ ${p.topeMesUsd}). Subilo o esperá al mes que viene.`;
      else {
        // Las que se saltean o se copian de otra escuela no ocupan lugar: se sigue con la próxima.
        for (let n = 0; n < 15 && enCurso().length < aLaVez; n++) {
          const sig = p.cola.filter(x => x.estado === 'fila').sort((a, b) => a.orden - b.orden)[0];
          if (!sig) { if (!enCurso().length) motivo = 'Terminó: no quedan materias en la fila.'; break; }
          await avanzar(p, sig, ahora);
          p.markModified('cola');
        }
      }
    }
    const textos = [];
    for (const it of enCurso()) textos.push(it.trabajo ? await progreso(it) : `${PLAN.MATERIAS[it.planMateria] ? PLAN.MATERIAS[it.planMateria].nombre : it.planMateria} · ${it.estado}`);
    p.estadoTexto = (textos.length ? textos.join(' — ') : motivo || p.estadoTexto).slice(0, 600);
    await p.save();
  } catch (e) {
    logger.warn(`piloto: ${e.message}`);
    try { await M().Piloto.updateOne({ clave: 'global' }, { $set: { estadoTexto: 'Error: ' + e.message.slice(0, 160) } }); } catch (e2) { /* nada */ }
  } finally {
    if (tomado) await M().Piloto.updateOne({ clave: 'global' }, { $set: { bloqueoHasta: null } }).catch(() => {});
    ocupado = false;
  }
}
function iniciar() { if (timer) return; timer = setInterval(() => turno(), Number(process.env.ARMADOR_PILOTO_MS) || 60 * 1000); timer.unref(); }

module.exports = { piloto, turno, iniciar, avanzar, armarFila, materiasDe, enHorario, ahoraEscuela, copiar, MAX_ERRORES, hastaQueRenueve };
