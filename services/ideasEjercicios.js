// Ideas con IA — tipos de actividad, diseños y ejercicios (specs/ideas-con-ia.spec.md,
// "Ampliación"). Funciones PURAS.

const str = (x) => (x == null ? '' : String(x));
const norm = (s) => str(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const TIPOS_ACTIVIDAD = {
  tp: 'Trabajo práctico', evaluacion: 'Evaluación', examen: 'Examen / integrador', tarea: 'Tarea',
  clase: 'Actividad de clase', proyecto: 'Proyecto', repaso: 'Repaso',
};
const DISENOS = {
  clasica: { nombre: 'Clásica', desc: 'Hoja institucional, lista para imprimir', icono: 'description' },
  visual: { nombre: 'Visual', desc: 'Colores, íconos y pasos numerados', icono: 'palette' },
  misiones: { nombre: 'Misiones', desc: 'Por niveles y puntos, tipo juego', icono: 'sports_esports' },
};
const PERIODOS = { '1': '1.er período', '2': '2.º período', integrador: 'Integrador', '': 'Todo el año' };
const TEMAS = { '1': 'Tema 1', '2': 'Tema 2', '': 'Un solo tema' };

// Tipos de ejercicio: nombre, ícono, color, puntos por ítem por defecto y qué pide a la IA.
const EJERCICIOS = {
  vf:        { nombre: 'Verdadero o falso', icono: 'rule', color: '#1a73e8', pts: 0.5, max: 12,
               forma: '{"tipo":"vf","items":[{"afirmacion":"","respuesta":true}]}' },
  completar: { nombre: 'Completar', icono: 'edit_note', color: '#188038', pts: 0.5, max: 10,
               forma: '{"tipo":"completar","items":[{"texto":"frase con ____ donde va la palabra","respuesta":""}]}' },
  multiple:  { nombre: 'Opción múltiple', icono: 'checklist', color: '#e8710a', pts: 1, max: 8,
               forma: '{"tipo":"multiple","items":[{"pregunta":"","opciones":["","",""],"correcta":0}]}' },
  esquema:   { nombre: 'Esquema numerado', icono: 'schema', color: '#8430ce', pts: 2, max: 2,
               forma: '{"tipo":"esquema","items":[{"dibujo":"placa|gabinete|robot","consigna":""}]}' },
  unir:      { nombre: 'Unir con flechas', icono: 'swap_horiz', color: '#d01884', pts: 1, max: 3,
               forma: '{"tipo":"unir","items":[{"pares":[["término","definición"]]}]}' },
  caso:      { nombre: 'Análisis de caso', icono: 'search_insights', color: '#00897b', pts: 2, max: 3,
               forma: '{"tipo":"caso","items":[{"situacion":"","preguntas":[""],"respuesta":""}]}' },
  ordenar:   { nombre: 'Ordenar pasos', icono: 'format_list_numbered', color: '#5f6368', pts: 1, max: 3,
               forma: '{"tipo":"ordenar","items":[{"consigna":"","pasos":["en el orden CORRECTO"]}]}' },
  codigo:    { nombre: 'Completar el código', icono: 'code', color: '#3f51b5', pts: 1, max: 6,
               forma: '{"tipo":"codigo","items":[{"codigo":"código con ____","respuesta":""}]}' },
  desarrollo:{ nombre: 'Desarrollo', icono: 'notes', color: '#795548', pts: 2, max: 4,
               forma: '{"tipo":"desarrollo","items":[{"pregunta":"","respuesta":""}]}' },
};

// Esquemas dibujables: posiciones de los números (sobre un SVG de 360×230) y sus nombres
// correctos. La IA elige cuál usar; las etiquetas correctas son las del banco (no las inventa).
const ESQUEMAS = {
  placa:    { titulo: 'Placa madre', etiquetas: ['Zócalo del procesador', 'Ranuras de memoria RAM', 'Ranura PCI Express', 'Pila de la BIOS (CMOS)', 'Chipset', 'Conector de alimentación ATX'] },
  gabinete: { titulo: 'Gabinete de la PC', etiquetas: ['Fuente de alimentación', 'Placa madre', 'Placa de video', 'Disco / SSD', 'Ventilador (cooler)', 'Memoria RAM'] },
  robot:    { titulo: 'Robot de competencia', etiquetas: ['Sensor de distancia', 'Controlador (placa)', 'Motor', 'Rueda', 'Batería', 'Interruptor'] },
};

// La mezcla sugerida según la materia y el tipo (cantidades que suman 10 puntos).
function sugerirMezcla({ materia = '', tipo = 'evaluacion' }) {
  const m = norm(materia);
  if (['tp', 'proyecto', 'clase'].includes(tipo)) return [];   // consignas, sin ejercicios cerrados
  let mezcla;
  if (/program|algoritm|python|lenguaj/.test(m)) mezcla = { vf: 4, codigo: 2, multiple: 2, ordenar: 1, desarrollo: 1 };
  else if (/hardware|arquitect|computad|redes|electr/.test(m)) mezcla = { vf: 6, completar: 4, multiple: 2, esquema: 1, unir: 1 };
  else if (/robot/.test(m)) mezcla = { vf: 4, esquema: 1, multiple: 2, caso: 1, completar: 2 };
  else if (/ingl|english|lengua extranjera/.test(m)) mezcla = { completar: 6, unir: 2, multiple: 3, vf: 2 };
  else if (/matem/.test(m)) mezcla = { multiple: 2, completar: 4, caso: 2, desarrollo: 1 };
  else mezcla = { vf: 4, completar: 4, multiple: 2, unir: 1, caso: 1 };
  return ajustarA10(Object.entries(mezcla).map(([t, c]) => ({ tipo: t, cantidad: c, puntos: EJERCICIOS[t].pts })));
}

// Escala los puntos por ítem para que el total dé 10 (redondeo a 0,5).
function ajustarA10(lista) {
  const total = lista.reduce((a, e) => a + e.cantidad * e.puntos, 0);
  if (!total) return lista;
  const f = 10 / total;
  const out = lista.map(e => ({ ...e, puntos: Math.max(0.5, Math.round(e.puntos * f * 2) / 2) }));
  // Corrige el redondeo: primero un ejercicio de un solo ítem (el de más peso);
  // si no hay, uno cuya cantidad permita repartir la diferencia en medios puntos.
  const diff = Math.round((10 - out.reduce((a, e) => a + e.cantidad * e.puntos, 0)) * 2) / 2;
  if (diff) {
    const cands = out.filter(e => Number.isInteger(diff / e.cantidad / 0.5) && e.puntos + diff / e.cantidad >= 0.5)
      .sort((a, b) => a.cantidad - b.cantidad || b.cantidad * b.puntos - a.cantidad * a.puntos);
    if (cands.length) cands[0].puntos += diff / cands[0].cantidad;
  }
  return out;
}

function validarEjercicios(lista) {
  if (!Array.isArray(lista)) return [];
  const vistos = new Set();
  return lista.map(e => ({ tipo: str(e && e.tipo), cantidad: Math.round(Number(e && e.cantidad)), puntos: Number(e && e.puntos) }))
    .filter(e => EJERCICIOS[e.tipo] && !vistos.has(e.tipo) && vistos.add(e.tipo) && e.cantidad >= 1)
    .map(e => ({ ...e, cantidad: Math.min(EJERCICIOS[e.tipo].max, e.cantidad),
      puntos: Number.isFinite(e.puntos) && e.puntos > 0 && e.puntos <= 10 ? Math.round(e.puntos * 2) / 2 : EJERCICIOS[e.tipo].pts }))
    .slice(0, 8);
}

// Lo que se le pide a la IA para las secciones de ejercicios.
function instruccionEjercicios(ejercicios) {
  if (!ejercicios.length) return '';
  return 'Además incluí "secciones": un array con un objeto por tipo de ejercicio, EN ESTE ORDEN, con exactamente la cantidad '
    + 'de ítems pedida: ' + ejercicios.map(e => `${EJERCICIOS[e.tipo].nombre} (${e.cantidad} ítems, forma ${EJERCICIOS[e.tipo].forma})`).join('; ')
    + '. En "esquema" elegí "dibujo" entre placa, gabinete o robot. En "multiple" la "correcta" es el índice (0, 1 o 2). '
    + 'Mezclá verdaderas y falsas. Todo sobre los temas indicados, a nivel secundario técnico.';
}

// Normaliza las secciones que devuelve la IA (y les pone los puntos pedidos).
function normalizarSecciones(secs, ejercicios) {
  const t = (x, n) => str(x).replace(/\s+/g, ' ').trim().slice(0, n);
  const out = [];
  for (const e of ejercicios) {
    const s = (Array.isArray(secs) ? secs : []).find(x => x && x.tipo === e.tipo) || { items: [] };
    let items = (Array.isArray(s.items) ? s.items : []).slice(0, e.cantidad);
    if (e.tipo === 'vf') items = items.map(i => ({ afirmacion: t(i.afirmacion, 300), respuesta: i.respuesta === true || i.respuesta === 'V' || i.respuesta === 'true' })).filter(i => i.afirmacion);
    if (e.tipo === 'completar') items = items.map(i => ({ texto: t(i.texto, 300).replace(/_{2,}/g, '______'), respuesta: t(i.respuesta, 120) })).filter(i => i.texto);
    if (e.tipo === 'multiple') items = items.map(i => ({ pregunta: t(i.pregunta, 300), opciones: (i.opciones || []).map(o => t(o, 160)).filter(Boolean).slice(0, 4), correcta: Number(i.correcta) || 0 })).filter(i => i.pregunta && i.opciones.length >= 2);
    if (e.tipo === 'esquema') items = items.map(i => ({ dibujo: ESQUEMAS[i.dibujo] ? i.dibujo : 'placa', consigna: t(i.consigna, 200) || 'Escribí el nombre de cada parte numerada.' }));
    if (e.tipo === 'unir') items = items.map(i => ({ pares: (i.pares || []).map(p => [t(p && p[0], 80), t(p && p[1], 120)]).filter(p => p[0] && p[1]).slice(0, 6) })).filter(i => i.pares.length >= 2);
    if (e.tipo === 'caso') items = items.map(i => ({ situacion: t(i.situacion, 800), preguntas: (i.preguntas || []).map(p => t(p, 240)).filter(Boolean).slice(0, 4), respuesta: t(i.respuesta, 800) })).filter(i => i.situacion);
    if (e.tipo === 'ordenar') items = items.map(i => ({ consigna: t(i.consigna, 200), pasos: (i.pasos || []).map(p => t(p, 160)).filter(Boolean).slice(0, 8) })).filter(i => i.pasos.length >= 2);
    if (e.tipo === 'codigo') items = items.map(i => ({ codigo: str(i.codigo).slice(0, 800).replace(/_{2,}/g, '______'), respuesta: t(i.respuesta, 200) })).filter(i => i.codigo.trim());
    if (e.tipo === 'desarrollo') items = items.map(i => ({ pregunta: t(i.pregunta, 400), respuesta: t(i.respuesta, 800) })).filter(i => i.pregunta);
    if (items.length) out.push({ tipo: e.tipo, nombre: EJERCICIOS[e.tipo].nombre, puntosItem: e.puntos, puntos: Math.round(e.puntos * items.length * 2) / 2, items });
  }
  return out;
}

// Mezcla determinística (para "unir" y "ordenar": la hoja muestra desordenado, la clave en orden).
function mezclar(lista, semilla = 7) {
  const a = lista.map((x, i) => ({ x, k: ((i + 1) * 9301 + semilla * 49297) % 233280 }));
  a.sort((p, q) => p.k - q.k);
  const r = a.map(p => p.x);
  return r.length > 1 && r.every((x, i) => x === lista[i]) ? [...r.slice(1), r[0]] : r;
}

module.exports = { TIPOS_ACTIVIDAD, DISENOS, PERIODOS, TEMAS, EJERCICIOS, ESQUEMAS, sugerirMezcla, ajustarA10,
  validarEjercicios, instruccionEjercicios, normalizarSecciones, mezclar };
