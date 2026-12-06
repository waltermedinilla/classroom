// Cuadernillos con IA (specs/cuadernillo-ia.spec.md, F3): las ayudas de la IA en el editor.
// Cada ayuda es un pedido chico: solo viaja la pieza que se cambia y un poco de contexto (título del
// cuadernillo y del capítulo, texto vecino). Nunca datos de alumnos ni imágenes.
const S = require('./cuadernillo');
const B = require('../public/js/cuadernillo/banco');

const SISTEMA = `Sos un asistente que escribe material didáctico para escuelas secundarias técnicas de Mendoza, Argentina.
Escribís en español rioplatense con voseo («leé», «resolvé»), claro y correcto, para alumnos adolescentes.
Respondés SOLO con un objeto JSON válido, sin texto antes ni después, sin HTML ni Markdown (solo se permite **negrita**).
Los ejercicios SIEMPRE incluyen sus respuestas en los campos indicados (la plataforma las oculta al alumno).
No inventes datos de personas reales ni cifras dudosas; si das valores numéricos para practicar, aclaralo.
Formas de los ejercicios (campo "items"):
- vf: [{"afirmacion": "...", "respuesta": true|false}]
- completar: [{"texto": "frase con ______ donde va la respuesta", "respuesta": "..."}]
- multiple: [{"pregunta": "...", "opciones": ["...", "...", "..."], "correcta": 0}]
- unir: [{"pares": [["concepto", "significado"], ...]}]  (un solo ítem con 4 a 6 pares)
- caso: [{"situacion": "...", "preguntas": ["...", "..."], "respuesta": "respuesta esperada"}]
- esquema: [{"dibujo": "${B.ESQUEMAS.join('|')}", "consigna": "..."}]
- ordenar: [{"consigna": "...", "pasos": ["primer paso", "segundo paso", ...]}]  (en el orden correcto)
- codigo: [{"codigo": "programa corto", "respuesta": "lo que muestra la pantalla"}]
- desarrollo: [{"pregunta": "...", "respuesta": "respuesta esperada o resolución"}]
Bloques posibles: texto {texto}, subtitulo {texto}, definicion {termino, texto}, clave {texto}, cuidado {texto}, dato {texto},
ejemplo {titulo, pasos: [...], resultado}, formula {expresion, donde: [[símbolo, significado]]}, tabla {titulo, columnas: [...], filas: [[...]]},
diagrama {id: uno de [${B.CATALOGO.map(c => c.id).join(', ')}], epigrafe},
columnas {titulo, items: [{titulo, texto}]} (2 o 3 tarjetas lado a lado: comparar, roles, antes y después),
linea {titulo, modo: "horizontal"|"vertical", hitos: [{fecha, titulo, texto}]} (línea de tiempo: horizontal para los pasos
de una clase o de un proceso, hasta 6 hitos cortos; vertical para una historia o una secuencia larga),
checklist {titulo, items: ["...", "..."]} (lista para tildar: controles antes de encender, materiales, «¡Lo logramos!»).
Usá columnas, línea de tiempo y checklist solo cuando el tema lo pida, no en todos los capítulos.`;

const ACCIONES_TEXTO = {
  simplificar: 'Reescribilo más simple y corto, con palabras de todos los días, sin perder lo importante.',
  ampliar: 'Ampliálo: explicá mejor, con más detalle y una aclaración útil (como máximo el doble de largo).',
  ejemplo: 'Agregale un ejemplo concreto y cercano a los alumnos (de la vida diaria, de la obra o del taller).',
  adaptar: 'Adaptalo para alumnos de un año más chico: más simple, oraciones cortas, con un ejemplo.',
  vinetas: 'Reorganizalo como pasos o ideas cortas, separadas por saltos de línea, cada una empezando con «• ».',
  ortografia: 'Corregí solo la ortografía, la puntuación y la gramática. No cambies el contenido.',
};
const TEXTUALES = ['texto', 'subtitulo', 'definicion', 'clave', 'cuidado', 'dato', 'ejemplo'];

const sinId = (o) => JSON.parse(JSON.stringify(o), (k, v) => (k === 'id' && typeof v === 'string' && /^[bce][0-9a-f]{10}$/.test(v) ? undefined : v));
const textoDe = (b) => !b ? '' : [b.titulo, b.termino, b.texto, b.epigrafe, ...(b.pasos || [])].filter(Boolean).join(' ');

// Texto vecino para dar contexto (hasta ~700 caracteres alrededor).
function vecinos(C, x) {
  const l = x.cap.bloques, i = x.bi == null ? 0 : x.bi;
  return [l[i - 2], l[i - 1], l[i + 1], l[i + 2]].map(textoDe).filter(Boolean).join(' ').slice(0, 700);
}

function armarPedido(C, { accion, id, cantidad = 0, tipo = '', texto = '', materia = '' }) {
  const x = S.buscar(C, id);
  if (!x || x.tipo === 'capitulo') return { error: 'Elegí un bloque o un ejercicio.' };
  const ctx = `Materia: ${materia || C.materia}. Cuadernillo: «${C.titulo}». Capítulo: «${x.cap.titulo}».\nTexto cercano: ${vecinos(C, x) || '(ninguno)'}`;
  const extra = texto ? `\nIndicaciones del docente: ${texto}` : '';
  let pedido, resumen;
  if (accion === 'rehacer') {
    if (x.tipo === 'ejercicio') { pedido = `Rehacé este ejercicio con el mismo tipo y la misma cantidad de ítems, distinto pero sobre el mismo tema:\n${JSON.stringify(sinId(x.ejercicio))}\nDevolvé {"ejercicio": {"tipo": "${x.ejercicio.tipo}", "items": [...]}}.`; }
    else if (x.bloque.tipo === 'imagen') return { error: 'Las imágenes no se rehacen con IA: podés reemplazarla o pedir el epígrafe.' };
    else { pedido = `Rehacé este bloque (mismo tipo «${x.bloque.tipo}»), mejor escrito y sobre el mismo tema:\n${JSON.stringify(sinId(x.bloque))}\nDevolvé {"bloque": {...}} con "tipo": "${x.bloque.tipo}".`; }
    resumen = 'Rehacer ' + (x.tipo === 'ejercicio' ? S.TIPOS_EJ[x.ejercicio.tipo] : x.bloque.tipo);
  } else if (accion === 'sumar') {
    if (x.tipo !== 'ejercicio') return { error: 'Elegí un ejercicio.' };
    const n = Math.min(Math.max(1, cantidad || 1), 6);
    pedido = `Agregá ${n} ítem(s) nuevos a este ejercicio de tipo «${x.ejercicio.tipo}», sin repetir los que ya están:\n${JSON.stringify(sinId(x.ejercicio))}\nDevolvé {"items": [...]} solo con los nuevos.`;
    resumen = `Sumar ${n} a ${S.TIPOS_EJ[x.ejercicio.tipo]}`;
  } else if (accion === 'tipo') {
    if (x.tipo !== 'ejercicio' || !S.TIPOS_EJ[tipo]) return { error: 'Elegí el tipo nuevo.' };
    pedido = `Convertí este ejercicio en uno de tipo «${tipo}» (${S.TIPOS_EJ[tipo]}) sobre el mismo tema y con una cantidad parecida de preguntas:\n${JSON.stringify(sinId(x.ejercicio))}\nDevolvé {"ejercicio": {"tipo": "${tipo}", "items": [...]}}.`;
    resumen = `Cambiar a ${S.TIPOS_EJ[tipo]}`;
  } else if (ACCIONES_TEXTO[accion]) {
    if (x.tipo !== 'bloque' || !TEXTUALES.includes(x.bloque.tipo)) return { error: 'Esa ayuda es para textos y recuadros.' };
    pedido = `${ACCIONES_TEXTO[accion]}\nBloque:\n${JSON.stringify(sinId(x.bloque))}\nDevolvé {"bloque": {...}} con "tipo": "${x.bloque.tipo}".`;
    resumen = 'Texto: ' + accion;
  } else if (accion === 'epigrafe') {
    if (x.tipo !== 'bloque' || !['imagen', 'diagrama'].includes(x.bloque.tipo)) return { error: 'El epígrafe es para imágenes y dibujos.' };
    pedido = `Escribí un epígrafe corto (máximo 25 palabras) para ${x.bloque.tipo === 'imagen' ? 'una imagen que subió el docente' : `el dibujo «${(B.CATALOGO.find(c => c.id === x.bloque.dibujo) || {}).nombre || x.bloque.dibujo}»`}, según el texto cercano.${x.bloque.epigrafe ? ` Epígrafe actual: «${x.bloque.epigrafe}».` : ''}\nDevolvé {"epigrafe": "..."}.`;
    resumen = 'Epígrafe';
  } else if (accion === 'ejercicio') {
    if (!S.TIPOS_EJ[tipo]) return { error: 'Elegí el tipo de ejercicio.' };
    pedido = `Escribí un ejercicio nuevo de tipo «${tipo}» (${S.TIPOS_EJ[tipo]}) para este capítulo, con 3 a 6 ítems (salvo unir, caso, esquema y ordenar: uno).\nDevolvé {"ejercicio": {"tipo": "${tipo}", "items": [...]}}.`;
    resumen = `Nuevo ejercicio: ${S.TIPOS_EJ[tipo]}`;
  } else if (accion === 'libre') {
    if (!texto) return { error: 'Escribí qué querés que agregue.' };
    pedido = `El docente pide agregar contenido en este lugar del capítulo. Escribí de 1 a 3 bloques.\nDevolvé {"bloques": [...]}.`;
    resumen = 'Pedido libre';
  } else return { error: 'Ayuda desconocida.' };
  return { accion, id, tipo, resumen, mensajes: [{ role: 'system', content: SISTEMA }, { role: 'user', content: `${ctx}${extra}\n\n${pedido}` }] };
}

// Aplica la respuesta de la IA sobre las piezas (ya normalizadas). Lanza ErrorEditor si no sirve.
function aplicar(C, a, j, ctx) {
  j = j && typeof j === 'object' ? j : {};
  const x = S.buscar(C, a.id);
  if (!x) throw new S.ErrorEditor('La parte del cuadernillo ya no existe.');
  if (a.accion === 'rehacer' || a.accion === 'tipo') {
    if (x.tipo === 'ejercicio') return S.reemplazar(C, a.id, { ...(j.ejercicio || {}), tipo: a.accion === 'tipo' ? a.tipo : x.ejercicio.tipo }, ctx);
    const nb = { ...(j.bloque || {}), tipo: x.bloque.tipo };
    for (const k of ['tamano', 'alinear', 'color', 'hojaNueva', 'oculto']) if (x.bloque[k] !== undefined) nb[k] = x.bloque[k];
    if (x.bloque.tipo === 'diagrama' && !nb.id) nb.dibujo = x.bloque.dibujo;
    return S.reemplazar(C, a.id, nb, ctx);
  }
  if (a.accion === 'sumar') {
    const nuevos = S.normalizarItems(x.ejercicio.tipo, j.items);
    if (!nuevos.length) throw new S.ErrorEditor('Sin ítems nuevos');
    x.ejercicio.items = x.ejercicio.items.concat(nuevos).slice(0, S.LIM.items);
    return x.ejercicio;
  }
  if (ACCIONES_TEXTO[a.accion]) {
    const nb = { ...(j.bloque || {}), tipo: x.bloque.tipo };
    for (const k of ['tamano', 'alinear', 'color', 'hojaNueva', 'oculto']) if (x.bloque[k] !== undefined) nb[k] = x.bloque[k];
    return S.reemplazar(C, a.id, nb, ctx);
  }
  if (a.accion === 'epigrafe') {
    const e = String(j.epigrafe || '').replace(/\s+/g, ' ').trim().slice(0, 240);
    if (!e) throw new S.ErrorEditor('Sin epígrafe');
    x.bloque.epigrafe = e; return x.bloque;
  }
  if (a.accion === 'ejercicio') {
    const ej = { ...(j.ejercicio || {}), tipo: a.tipo };
    if (x.tipo === 'ejercicio' || x.bloque.tipo === 'actividad') return S.agregar(C, { despuesDe: a.id, ejercicio: ej }, ctx);
    // Fuera de una actividad: se crea una actividad nueva con ese ejercicio.
    const e = S.normalizarEjercicio(ej) || (() => { throw new S.ErrorEditor('Ejercicio inválido'); })();
    return S.agregar(C, { despuesDe: a.id, bloque: { tipo: 'actividad', titulo: 'Actividad', ejercicios: [e] } }, ctx);
  }
  if (a.accion === 'libre') {
    const bloques = (Array.isArray(j.bloques) ? j.bloques : []).slice(0, 3).map(b => S.normalizarBloque(b, ctx)).filter(b => b && b.tipo !== 'imagen' && b.tipo !== 'actividad');
    if (!bloques.length) throw new S.ErrorEditor('Sin bloques');
    let despues = x.tipo === 'ejercicio' ? x.bloque.id : a.id, primero = null;
    for (const b of bloques) { const nb = S.agregar(C, { despuesDe: despues, bloque: b }, ctx); despues = nb.id; primero = primero || nb; }
    return primero;
  }
  throw new S.ErrorEditor('Ayuda desconocida');
}

module.exports = { SISTEMA, ACCIONES_TEXTO, TEXTUALES, armarPedido, aplicar };
