// Cuadernillos con IA (specs/cuadernillo-ia.spec.md): el contrato de piezas y las operaciones del
// editor. Puro (sin base de datos): lo usan las rutas, los tests y la importación.
//
// La IA (o Claude, cuando arma un cuadernillo para la biblioteca) NUNCA escribe HTML: devuelve
// piezas. Acá se validan, se les pone id y se descarta todo lo que no esté en el contrato.
const crypto = require('crypto');
const B = require('../public/js/cuadernillo/banco');

const str = (x) => (x == null ? '' : String(x));
const t = (x, n) => str(x).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, n);
const nuevoId = (pre = 'b') => pre + crypto.randomBytes(5).toString('hex');

const PLANTILLAS = { revista: 'Revista', simple: 'Simple (blanco y negro)', tecnica: 'Técnico (lámina de plano)' };
const COLORES = ['azul', 'rojo', 'amarillo', 'naranja', 'verde', 'violeta', 'gris'];
// 'nota': Nota para el docente (tiempos, orientaciones, materiales). Solo sale en la edición del docente.
// 'columnas': 2 o 3 tarjetas lado a lado; 'linea': línea de tiempo (horizontal o vertical); 'checklist': lista para tildar.
const TIPOS_BLOQUE = ['texto', 'subtitulo', 'definicion', 'clave', 'cuidado', 'dato', 'ejemplo', 'formula', 'tabla', 'conceptos', 'diagrama', 'actividad', 'imagen', 'separador', 'nota', 'columnas', 'linea', 'checklist', 'recorte', 'noticia'];
const RECUADROS = ['definicion', 'clave', 'cuidado', 'dato'];
const TIPOS_EJ = {
  vf: 'Verdadero o falso', completar: 'Completar', multiple: 'Opción múltiple', unir: 'Unir con flechas',
  caso: 'Análisis de caso', esquema: 'Esquema numerado', ordenar: 'Ordenar pasos', codigo: '¿Qué muestra la pantalla?', desarrollo: 'Desarrollo / cálculo',
};
const ICONOS_CONC = ['rigidez', 'resistencia', 'ductilidad', 'deformacion'];
const LIM = { capitulos: 14, bloques: 90, items: 14 };

// ── Ejercicios ────────────────────────────────────────────────────────────────────────────────
function normalizarItems(tipo, items) {
  items = (Array.isArray(items) ? items : []).slice(0, LIM.items);
  const map = {
    vf: i => ({ afirmacion: t(i.afirmacion, 300), respuesta: i.respuesta === true || i.respuesta === 'V' || i.respuesta === 'true' }),
    completar: i => ({ texto: t(i.texto, 300).replace(/_{2,}/g, '______'), respuesta: t(i.respuesta, 160) }),
    multiple: i => { const op = (Array.isArray(i.opciones) ? i.opciones : []).map(o => t(o, 160)).filter(Boolean).slice(0, 5); return { pregunta: t(i.pregunta, 300), opciones: op, correcta: Math.min(Math.max(0, parseInt(i.correcta, 10) || 0), Math.max(0, op.length - 1)) }; },
    unir: i => ({ pares: (Array.isArray(i.pares) ? i.pares : []).map(p => [t(p && p[0], 80), t(p && p[1], 140)]).filter(p => p[0] && p[1]).slice(0, 8) }),
    caso: i => ({ situacion: t(i.situacion, 1200), preguntas: (Array.isArray(i.preguntas) ? i.preguntas : []).map(p => t(p, 260)).filter(Boolean).slice(0, 6), respuesta: t(i.respuesta, 1200) }),
    esquema: i => { const d = B.ESQUEMAS.includes(i.dibujo) ? i.dibujo : 'placa'; return { dibujo: d, consigna: t(i.consigna, 200) || 'Escribí el nombre de cada parte numerada.' }; },
    ordenar: i => ({ consigna: t(i.consigna, 200) || 'Numerá los pasos en el orden correcto.', pasos: (Array.isArray(i.pasos) ? i.pasos : []).map(p => t(p, 200)).filter(Boolean).slice(0, 10) }),
    codigo: i => ({ codigo: str(i.codigo).slice(0, 1200), respuesta: t(i.respuesta, 300) }),
    desarrollo: i => ({ pregunta: t(i.pregunta, 600), respuesta: t(i.respuesta, 1200) }),
  };
  const ok = {
    vf: i => i.afirmacion, completar: i => i.texto, multiple: i => i.pregunta && i.opciones.length >= 2, unir: i => i.pares.length >= 2,
    caso: i => i.situacion, esquema: () => true, ordenar: i => i.pasos.length >= 2, codigo: i => i.codigo.trim(), desarrollo: i => i.pregunta,
  };
  return items.filter(i => i && typeof i === 'object').map(map[tipo]).filter(ok[tipo]);
}

function normalizarEjercicio(e, idViejo) {
  if (!e || !TIPOS_EJ[e.tipo]) return null;
  const items = normalizarItems(e.tipo, e.items);
  if (!items.length) return null;
  return { id: idViejo || (typeof e.id === 'string' && /^e[0-9a-f]{10}$/.test(e.id) ? e.id : nuevoId('e')), tipo: e.tipo, items, ...(e.consigna ? { consigna: t(e.consigna, 200) } : {}) };
}

// ── Bloques ───────────────────────────────────────────────────────────────────────────────────
function opciones(b) {
  const o = {};
  if (['S', 'M', 'L'].includes(b.tamano)) o.tamano = b.tamano;
  else if (Number(b.tamano) >= 20 && Number(b.tamano) <= 100) o.tamano = Math.round(Number(b.tamano));
  if (['izq', 'centro', 'der'].includes(b.alinear)) o.alinear = b.alinear;
  if (COLORES.includes(b.color)) o.color = b.color;
  if (b.hojaNueva === true) o.hojaNueva = true;
  if (b.oculto === true) o.oculto = true;
  return o;
}

function normalizarBloque(b, { idViejo, imagenOk } = {}) {
  if (!b || typeof b !== 'object' || !TIPOS_BLOQUE.includes(b.tipo)) return null;
  const id = idViejo || (typeof b.id === 'string' && /^b[0-9a-f]{10}$/.test(b.id) ? b.id : nuevoId('b'));
  const base = { id, tipo: b.tipo, ...opciones(b) };
  switch (b.tipo) {
    case 'texto': case 'subtitulo': case 'clave': case 'cuidado': case 'dato': case 'nota': {
      const texto = t(b.texto, b.tipo === 'subtitulo' ? 140 : 2500);
      return texto ? { ...base, texto } : null;
    }
    case 'definicion': { const termino = t(b.termino, 120), texto = t(b.texto, 1500); return texto ? { ...base, termino, texto } : null; }
    case 'ejemplo': {
      const pasos = (Array.isArray(b.pasos) ? b.pasos : []).map(p => t(p, 600)).filter(Boolean).slice(0, 12);
      const tabla = normalizarTabla(b.tabla);
      if (!pasos.length && !tabla) return null;
      return { ...base, titulo: t(b.titulo, 140) || 'Ejemplo resuelto', pasos, ...(tabla ? { tabla } : {}), resultado: t(b.resultado, 800) };
    }
    case 'formula': {
      const expresion = t(b.expresion, 160);
      return expresion ? { ...base, expresion, donde: (Array.isArray(b.donde) ? b.donde : []).map(d => [t(d && d[0], 20), t(d && d[1], 240)]).filter(d => d[0]).slice(0, 8) } : null;
    }
    case 'tabla': { const tb = normalizarTabla(b); return tb ? { ...base, titulo: t(b.titulo, 160), ...tb } : null; }
    case 'conceptos': {
      const items = (Array.isArray(b.items) ? b.items : []).map(i => ({ icono: ICONOS_CONC.includes(i && i.icono) ? i.icono : '', termino: t(i && i.termino, 80), texto: t(i && i.texto, 400) })).filter(i => i.termino).slice(0, 6);
      return items.length ? { ...base, items } : null;
    }
    case 'columnas': {
      const items = (Array.isArray(b.items) ? b.items : []).map(i => ({ titulo: t(i && i.titulo, 80), texto: t(i && i.texto, 400) })).filter(i => i.titulo || i.texto).slice(0, 3);
      return items.length >= 2 ? { ...base, titulo: t(b.titulo, 140), items } : null;
    }
    case 'linea': {
      const hitos = (Array.isArray(b.hitos) ? b.hitos : []).map(h => ({ fecha: t(h && h.fecha, 40), titulo: t(h && h.titulo, 100), texto: t(h && h.texto, 300) })).filter(h => h.fecha || h.titulo).slice(0, 8);
      return hitos.length >= 2 ? { ...base, titulo: t(b.titulo, 140), modo: b.modo === 'vertical' ? 'vertical' : 'horizontal', hitos } : null;
    }
    case 'checklist': {
      const items = (Array.isArray(b.items) ? b.items : []).map(x => t(typeof x === 'string' ? x : x && x.texto, 200)).filter(Boolean).slice(0, 12);
      return items.length ? { ...base, titulo: t(b.titulo, 140), items } : null;
    }
    case 'diagrama': {
      // En el contrato el dibujo viene en `id` (así lo escribe la IA); acá pasa a `dibujo` y el id es del bloque.
      const esIdBloque = typeof b.id === 'string' && /^b[0-9a-f]{10}$/.test(b.id);
      let dibujo = t(b.dibujo || (!esIdBloque ? b.id : ''), 60);
      if (!B.existe(dibujo)) dibujo = '';
      const datos = normalizarDatos(b.datos);
      return { ...base, id: idViejo || (esIdBloque ? b.id : nuevoId('b')), dibujo, ...(datos ? { datos } : {}), epigrafe: t(b.epigrafe, 240) };
    }
    case 'imagen': {
      const url = str(b.url);
      // Imágenes propias del cuadernillo o del banco de imágenes del Armador IA.
      if (!/^\/archivos\/([0-9a-f]{24}\/cuadernillos\/[0-9a-f]{24}|banco)\/[\w.-]+\.(webp|png|jpe?g)$/.test(url) || (imagenOk && !imagenOk(url))) return null;
      return { ...base, url, epigrafe: t(b.epigrafe, 240), ancho: Number(b.ancho) || 0, alto: Number(b.alto) || 0 };
    }
    case 'noticia': {
      // Nota de actualidad (specs/cuadernillo-fuentes.spec.md, C2): solo título, bajada y primer párrafo,
      // siempre con fuente, fecha y enlace (derecho de cita). La foto, solo del banco (sitios abiertos).
      let url = ''; try { const u = new URL(str(b.url)); if (u.protocol === 'https:' || u.protocol === 'http:') url = u.href; } catch (e) { url = ''; }
      const titulo = t(b.titulo, 220);
      if (!url || !titulo) return null;
      const f = b.fecha ? new Date(b.fecha) : null;
      const img = str(b.imagen);
      return { ...base, url, titulo, bajada: t(b.bajada, 400), parrafo: t(b.parrafo, 900), sitio: t(b.sitio, 80) || new URL(url).hostname.replace(/^www\./, ''),
        fecha: f && !isNaN(f) ? f.toISOString().slice(0, 10) : '', pregunta: t(b.pregunta, 400), nota: /^[0-9a-f]{24}$/.test(str(b.nota)) ? str(b.nota) : '',
        imagen: /^\/archivos\/banco\/[\w.-]+\.(webp|png|jpe?g)$/.test(img) && (!imagenOk || imagenOk(img)) ? img : '' };
    }
    case 'recorte': {
      // Un ejercicio o figura del material que dio el profe, tal cual (specs/cuadernillo-fuentes.spec.md), con su cita.
      const url = str(b.url);
      if (!/^\/archivos\/banco\/[\w.-]+\.(webp|png|jpe?g)$/.test(url) || (imagenOk && !imagenOk(url))) return null;
      return { ...base, url, titulo: t(b.titulo, 80) || 'Del material de tu profe', consigna: t(b.consigna, 600), cita: t(b.cita, 200), ancho: Number(b.ancho) || 0, alto: Number(b.alto) || 0 };
    }
    case 'separador': return { ...base, estilo: ['linea', 'puntos', 'espacio'].includes(b.estilo) ? b.estilo : 'linea' };
    case 'actividad': {
      const ejercicios = (Array.isArray(b.ejercicios) ? b.ejercicios : []).map(e => normalizarEjercicio(e)).filter(Boolean).slice(0, 10);
      return { ...base, titulo: t(b.titulo, 160) || 'Actividad', ejercicios };
    }
  }
  return null;
}

// Datos de un dibujo: filas de una línea de tiempo, una lista corta (colores de una resistencia),
// un número (la lectura de un calibre) o un objeto chico ({ eje: 'p6' }). Nada más.
function normalizarDatos(d) {
  if (typeof d === 'number') return Number.isFinite(d) && Math.abs(d) < 1e6 ? d : undefined;
  if (Array.isArray(d)) {
    if (d.length && Array.isArray(d[0])) return d.map(x => [t(x && x[0], 12), t(x && x[1], 40), t(x && x[2], 240)]).filter(x => x[0]).slice(0, 8);
    const l = d.filter(x => (typeof x === 'number' && Number.isFinite(x)) || (typeof x === 'string' && x.length <= 12)).slice(0, 8);
    return l.length ? l : undefined;
  }
  if (d && typeof d === 'object') {
    const o = {};
    Object.keys(d).slice(0, 5).forEach(k => { const v = d[k]; if (/^[a-z]{1,12}$/i.test(k) && (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= 20))) o[k] = v; });
    return Object.keys(o).length ? o : undefined;
  }
  return undefined;
}

function normalizarTabla(tb) {
  if (!tb || !Array.isArray(tb.columnas)) return null;
  const columnas = tb.columnas.map(c => t(c, 80)).slice(0, 6);
  const filas = (Array.isArray(tb.filas) ? tb.filas : []).map(f => (Array.isArray(f) ? f : []).slice(0, columnas.length).map(c => t(c, 300))).filter(f => f.some(Boolean)).slice(0, 14);
  return columnas.length && filas.length ? { columnas, filas } : null;
}

// ── El cuadernillo entero ─────────────────────────────────────────────────────────────────────
function normalizar(j, ctx = {}) {
  j = j && typeof j === 'object' ? j : {};
  const capitulos = (Array.isArray(j.capitulos) ? j.capitulos : []).slice(0, LIM.capitulos).map(c => ({
    id: typeof c.id === 'string' && /^c[0-9a-f]{10}$/.test(c.id) ? c.id : nuevoId('c'),
    titulo: t(c.titulo, 140) || 'Capítulo',
    intro: t(c.intro, 700),
    bloques: (Array.isArray(c.bloques) ? c.bloques : []).slice(0, LIM.bloques).map(b => normalizarBloque(b, ctx)).filter(Boolean),
  }));
  const ci = j.cierre && typeof j.cierre === 'object' ? j.cierre : {};
  const mapa = ci.mapa && typeof ci.mapa === 'object' ? {
    centro: t(ci.mapa.centro, 60),
    ramas: (Array.isArray(ci.mapa.ramas) ? ci.mapa.ramas : []).map(r => ({ nombre: t(r && r.nombre, 40), hijos: (Array.isArray(r && r.hijos) ? r.hijos : []).map(h => t(h, 40)).filter(Boolean).slice(0, 4) })).filter(r => r.nombre).slice(0, 5),
  } : null;
  const ilu = t(j.portada && j.portada.ilustracion, 60);
  return {
    materia: t(j.materia, 120), curso: t(j.curso, 120), sector: t(j.sector, 120),
    titulo: t(j.titulo, 120) || 'Cuadernillo', subtitulo: t(j.subtitulo, 240),
    dcp: (Array.isArray(j.dcp) ? j.dcp : []).map(d => t(d, 200)).filter(Boolean).slice(0, 6),
    portada: { ilustracion: B.existe(ilu) ? ilu : '' },
    capitulos,
    cierre: {
      autoevaluacion: (Array.isArray(ci.autoevaluacion) ? ci.autoevaluacion : []).map(a => t(a, 200)).filter(Boolean).slice(0, 15),
      glosario: (Array.isArray(ci.glosario) ? ci.glosario : []).map(g => [t(g && g[0], 60), t(g && g[1], 300)]).filter(g => g[0] && g[1]).slice(0, 40),
      mapa: mapa && mapa.centro && mapa.ramas.length ? mapa : null,
    },
  };
}

// ── Buscar y operar (editor) ──────────────────────────────────────────────────────────────────
// Devuelve dónde está un id: capítulo, bloque o ejercicio dentro de una actividad.
function buscar(C, id) {
  for (let ci = 0; ci < C.capitulos.length; ci++) {
    const cap = C.capitulos[ci];
    if (cap.id === id) return { tipo: 'capitulo', ci, cap };
    for (let bi = 0; bi < cap.bloques.length; bi++) {
      const b = cap.bloques[bi];
      if (b.id === id) return { tipo: 'bloque', ci, bi, cap, bloque: b };
      if (b.tipo === 'actividad') {
        const ei = b.ejercicios.findIndex(e => e.id === id);
        if (ei >= 0) return { tipo: 'ejercicio', ci, bi, ei, cap, bloque: b, ejercicio: b.ejercicios[ei] };
      }
    }
  }
  return null;
}

class ErrorEditor extends Error {}
const falla = (m) => { throw new ErrorEditor(m); };

// Reemplaza el contenido de un bloque, ejercicio o capítulo (conserva el id).
function reemplazar(C, id, nuevo, ctx) {
  const x = buscar(C, id) || falla('No se encontró esa parte del cuadernillo.');
  if (x.tipo === 'capitulo') { x.cap.titulo = t(nuevo.titulo, 140) || x.cap.titulo; x.cap.intro = t(nuevo.intro, 700); return x.cap; }
  if (x.tipo === 'ejercicio') {
    const e = normalizarEjercicio(nuevo, id) || falla('El ejercicio quedó vacío o no es válido.');
    x.bloque.ejercicios[x.ei] = e; return e;
  }
  const b = normalizarBloque({ ...nuevo, tipo: nuevo.tipo || x.bloque.tipo }, { ...ctx, idViejo: id }) || falla('El bloque quedó vacío o no es válido.');
  if (b.tipo === 'actividad' && nuevo.ejercicios === undefined) b.ejercicios = x.bloque.ejercicios;   // editar solo el título
  x.cap.bloques[x.bi] = b; return b;
}

// Agrega un bloque (o un ejercicio, si `despuesDe` es un ejercicio o la actividad y el nuevo es ejercicio).
function agregar(C, { despuesDe, capitulo, bloque, ejercicio }, ctx) {
  if (ejercicio) {
    const x = buscar(C, despuesDe) || falla('No se encontró dónde agregarlo.');
    const act = x.tipo === 'ejercicio' || (x.tipo === 'bloque' && x.bloque.tipo === 'actividad') ? x.bloque : falla('Los ejercicios van dentro de una actividad.');
    const e = normalizarEjercicio(ejercicio) || falla('El ejercicio no es válido.');
    act.ejercicios.splice(x.tipo === 'ejercicio' ? x.ei + 1 : 0, 0, e);
    return e;
  }
  const b = normalizarBloque(bloque, ctx) || falla('El bloque no es válido.');
  if (despuesDe) {
    const x = buscar(C, despuesDe) || falla('No se encontró dónde agregarlo.');
    if (x.tipo === 'capitulo') x.cap.bloques.unshift(b); else x.cap.bloques.splice(x.bi + 1, 0, b);
  } else {
    const cap = C.capitulos.find(c => c.id === capitulo) || C.capitulos[0] || falla('El cuadernillo no tiene capítulos.');
    cap.bloques.unshift(b);
  }
  return b;
}

function borrar(C, id) {
  const x = buscar(C, id) || falla('No se encontró esa parte del cuadernillo.');
  if (x.tipo === 'capitulo') falla('Los capítulos no se borran desde acá.');
  if (x.tipo === 'ejercicio') x.bloque.ejercicios.splice(x.ei, 1); else x.cap.bloques.splice(x.bi, 1);
}

function duplicar(C, id) {
  const x = buscar(C, id) || falla('No se encontró esa parte del cuadernillo.');
  if (x.tipo === 'ejercicio') { const e = { ...JSON.parse(JSON.stringify(x.ejercicio)), id: nuevoId('e') }; x.bloque.ejercicios.splice(x.ei + 1, 0, e); return e; }
  if (x.tipo !== 'bloque') falla('Eso no se puede duplicar.');
  const b = JSON.parse(JSON.stringify(x.bloque)); b.id = nuevoId('b');
  if (b.tipo === 'actividad') b.ejercicios.forEach(e => { e.id = nuevoId('e'); });
  x.cap.bloques.splice(x.bi + 1, 0, b); return b;
}

// Mueve un bloque una posición (pasa al capítulo vecino en los bordes) o un ejercicio dentro de su actividad.
function mover(C, id, dir) {
  const x = buscar(C, id) || falla('No se encontró esa parte del cuadernillo.');
  dir = dir < 0 ? -1 : 1;
  if (x.tipo === 'ejercicio') {
    const l = x.bloque.ejercicios, j = x.ei + dir;
    if (j < 0 || j >= l.length) return false;
    [l[x.ei], l[j]] = [l[j], l[x.ei]]; return true;
  }
  if (x.tipo !== 'bloque') return false;
  const l = x.cap.bloques, j = x.bi + dir;
  if (j >= 0 && j < l.length) { [l[x.bi], l[j]] = [l[j], l[x.bi]]; return true; }
  const otro = C.capitulos[x.ci + dir];
  if (!otro) return false;
  l.splice(x.bi, 1);
  if (dir < 0) otro.bloques.push(x.bloque); else otro.bloques.unshift(x.bloque);
  return true;
}

// Opciones de cualquier bloque: tamaño, ubicación, color, hoja nueva, oculto.
function ajustar(C, id, o) {
  const x = buscar(C, id) || falla('No se encontró esa parte del cuadernillo.');
  if (x.tipo !== 'bloque') falla('Eso no tiene esas opciones.');
  const b = x.bloque;
  for (const k of ['tamano', 'alinear', 'color', 'hojaNueva', 'oculto']) if (k in o) delete b[k];
  Object.assign(b, opciones({ ...b, ...o }));
  if (RECUADROS.includes(b.tipo) && o.tipoRecuadro && RECUADROS.includes(o.tipoRecuadro)) b.tipo = o.tipoRecuadro;
  return b;
}

// La edición del alumno: sin bloques «Solo para el docente» ni notas para el docente (las
// respuestas las saca el render).
function paraAlumno(C) {
  const c = JSON.parse(JSON.stringify(C));
  c.capitulos.forEach(cap => { cap.bloques = cap.bloques.filter(b => !b.oculto && b.tipo !== 'nota'); });
  return c;
}

// Las URLs de imágenes que usa (para borrar las que ya no estén y para el espacio).
const imagenes = (C) => C.capitulos.flatMap(c => c.bloques.filter(b => b.tipo === 'imagen').map(b => b.url));

module.exports = {
  PLANTILLAS, COLORES, TIPOS_BLOQUE, TIPOS_EJ, RECUADROS, LIM, ErrorEditor,
  normalizar, normalizarBloque, normalizarEjercicio, normalizarItems, buscar, reemplazar, agregar, borrar, duplicar, mover, ajustar, paraAlumno, imagenes, nuevoId,
};
