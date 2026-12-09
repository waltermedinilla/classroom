// Inglés, Ampliación V: el camino y los ejercicios visuales, armados de las palabras de la unidad SIN IA.
// Todo puro (sin base): se prueba en tests/unit/ingles.test.js.

const POR_LECCION = 4;
const MIN_PALABRAS = 4;

const sid = (x) => String((x && x._id) || x);

// Un generador con semilla, para poder repetir un armado en las pruebas.
function rng(semilla = Date.now()) {
  let s = (Number(semilla) >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const mezclar = (xs, r) => { const a = xs.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Las palabras en grupos de 4; un resto de 1 se suma al último grupo (una lección de 1 palabra no sirve).
function grupos(palabras) {
  const g = [];
  for (let i = 0; i < palabras.length; i += POR_LECCION) g.push(palabras.slice(i, i + POR_LECCION));
  if (g.length > 1 && g[g.length - 1].length < 2) g[g.length - 2].push(...g.pop());
  return g;
}

// Los nodos de UNA unidad: lección, lección, repaso, … y el cofre al final.
function nodosUnidad(unidad) {
  const palabras = (unidad.palabras || []).map(p => sid(p));
  if (palabras.length < MIN_PALABRAS) return [];
  const nodos = [];
  let lecciones = 0;
  let desdeRepaso = [];
  for (const g of grupos(palabras)) {
    lecciones++;
    nodos.push({ tipo: 'leccion', palabras: g, numero: lecciones });
    desdeRepaso.push(...g);
    if (lecciones % 2 === 0) { nodos.push({ tipo: 'repaso', palabras: desdeRepaso }); desdeRepaso = []; }
  }
  nodos.push({ tipo: 'cofre', palabras });
  return nodos.map((n, i) => ({ ...n, n: i }));
}

// El camino entero, en orden de unidades, con su estado. Se avanza en orden: el primer nodo sin
// hacer es el "actual"; los de después, bloqueados. `hechos` = ['<unidad>:<n>'].
function camino(unidades, hechos = []) {
  const h = new Set(hechos);
  let actualPuesto = false;
  return unidades.map(u => {
    const nodos = nodosUnidad(u).map(n => {
      const clave = `${sid(u)}:${n.n}`;
      let estado = 'bloqueado';
      if (h.has(clave)) estado = 'hecho';
      else if (!actualPuesto) { estado = 'actual'; actualPuesto = true; }
      return { ...n, clave, estado };
    });
    return { unidad: sid(u), titulo: u.titulo, nivel: u.nivel, nodos };
  });
}

function nodoDe(unidades, unidadId, n) {
  const u = unidades.find(x => sid(x) === String(unidadId));
  if (!u) return null;
  const nodo = nodosUnidad(u).find(x => x.n === Number(n));
  return nodo ? { unidad: u, nodo } : null;
}

// ── Ejercicios ───────────────────────────────────────────────────────────────────────────────

const limpio = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9'\s-]/g, ' ').replace(/\s+/g, ' ').trim();
const fichas = (frase) => String(frase || '').replace(/[.!?¡¿,;:]+/g, ' ').split(/\s+/).filter(Boolean);

// ¿La frase contiene la palabra tal cual (para completar el hueco)? Devuelve [antes, despues] o null.
function hueco(frase, en) {
  const f = String(frase || '');
  const esc = String(en || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!esc) return null;
  const m = new RegExp(`(^|[^A-Za-z])(${esc})(?=$|[^A-Za-z])`, 'i').exec(f);
  if (!m) return null;
  const ini = m.index + m[1].length;
  return [f.slice(0, ini), f.slice(ini + m[2].length)];
}

// Tres distractores distintos del objetivo (por el texto que se va a mostrar).
function distractores(objetivo, pool, r, clave, filtro = () => true) {
  const visto = new Set([limpio(clave(objetivo))]);
  const out = [];
  for (const p of mezclar(pool, r)) {
    if (sid(p) === sid(objetivo) || !filtro(p)) continue;
    const k = limpio(clave(p));
    if (!k || visto.has(k)) continue;
    visto.add(k); out.push(p);
    if (out.length === 3) break;
  }
  return out;
}

function opciones(objetivo, otros, r, mostrar) {
  const todas = mezclar([objetivo, ...otros], r);
  return { opciones: todas.map((p, i) => ({ id: i, ...mostrar(p) })), respuesta: todas.indexOf(objetivo) };
}

// Un ejercicio del tipo pedido para la palabra `p`, o null si no se puede (faltan imágenes o frase).
function ejercicio(tipo, p, ctx) {
  const { pool, r, unidad } = ctx;
  const base = { tipo, u: sid(unidad), p: sid(p) };
  if (tipo === 'imagen') {
    if (!p.imagen) return null;
    const otros = distractores(p, pool, r, x => x.en, x => !!x.imagen);
    if (otros.length < 3) return null;
    return { ...base, decir: p.en, texto: p.en, ...opciones(p, otros, r, x => ({ imagen: x.imagen })) };
  }
  if (tipo === 'escuchar') {
    const conFrase = p.frase && r() < 0.4;
    const clave = conFrase ? (x => x.frase) : (x => x.en);
    const otros = distractores(p, pool, r, clave, x => !!clave(x));
    if (otros.length < 3) return null;
    return { ...base, decir: clave(p), ...opciones(p, otros, r, x => ({ texto: clave(x) })) };
  }
  if (tipo === 'significado') {
    const otros = distractores(p, pool, r, x => x.es);
    if (otros.length < 3) return null;
    return { ...base, decir: p.en, texto: p.en, ...opciones(p, otros, r, x => ({ texto: x.es })) };
  }
  if (tipo === 'completar') {
    const h = hueco(p.frase, p.en);
    if (!h) return null;
    const otros = distractores(p, pool, r, x => x.en);
    if (otros.length < 3) return null;
    return { ...base, antes: h[0], despues: h[1], guia: p.fraseEs || '', decir: p.frase, ...opciones(p, otros, r, x => ({ texto: x.en })) };
  }
  if (tipo === 'ordenar') {
    const f = fichas(p.frase);
    if (f.length < 3 || f.length > 12) return null;
    // Una ficha de más, de otra frase, para que no alcance con poner todas.
    const extra = mezclar(pool.filter(x => sid(x) !== sid(p) && x.frase), r).map(x => fichas(x.frase)).flat()
      .find(w => !f.map(limpio).includes(limpio(w)));
    const todas = mezclar([...f, ...(extra ? [extra] : [])].map((t, i) => ({ t, k: i })), r);
    return { ...base, guia: p.fraseEs || '', decir: p.frase, fichas: todas.map((x, i) => ({ id: i, texto: x.t })), respuesta: f.join(' ') };
  }
  return null;
}

function pares(palabras, ctx) {
  const { r, unidad } = ctx;
  const elegidas = mezclar(palabras, r).filter((p, i, a) => a.findIndex(q => limpio(q.es) === limpio(p.es)) === i).slice(0, 4);
  if (elegidas.length < 3) return null;
  const izq = elegidas.map((p, i) => ({ id: i, texto: p.en, p: sid(p) }));
  const der = mezclar(elegidas.map((p, i) => ({ texto: p.es, de: i })), r).map((x, j) => ({ id: j, texto: x.texto, de: x.de }));
  return {
    tipo: 'pares', u: sid(unidad), p: '',
    izquierda: izq.map(({ id, texto }) => ({ id, texto })),
    derecha: der.map(({ id, texto }) => ({ id, texto })),
    respuesta: Object.fromEntries(der.map(x => [x.de, x.id])),   // izquierda → derecha
    palabras: izq.map(x => x.p),
  };
}

const TIPOS = ['imagen', 'escuchar', 'significado', 'completar', 'ordenar'];

// Los ejercicios de un nodo. `pool` = todas las palabras de la unidad (y de las otras, para que
// alcancen los distractores). `cantidad` 8 en lección y repaso, 10 en el cofre.
function armar({ unidad, palabras, pool, cantidad = 8, semilla, conPares = true }) {
  const r = rng(semilla);
  const ctx = { pool, r, unidad };
  const lista = [];
  const objetivos = mezclar(palabras, r);
  let vuelta = 0;
  while (lista.length < cantidad - (conPares ? 1 : 0) && vuelta < cantidad * 6) {
    const p = objetivos[vuelta % objetivos.length];
    const tipos = mezclar(TIPOS, r);
    // Se prefiere un tipo que todavía no se usó con esta palabra.
    const usados = new Set(lista.filter(e => e.p === sid(p)).map(e => e.tipo));
    tipos.sort((a, b) => usados.has(a) - usados.has(b));
    for (const t of tipos) { const e = ejercicio(t, p, ctx); if (e) { lista.push(e); break; } }
    vuelta++;
  }
  if (conPares) { const e = pares(palabras.length >= 3 ? palabras : pool, ctx); if (e) lista.splice(Math.floor(r() * (lista.length + 1)), 0, e); }
  return lista.slice(0, cantidad);
}

// Lo que ve el navegador: sin la respuesta.
function publico(e) {
  const { respuesta, palabras, ...resto } = e;   // eslint-disable-line no-unused-vars
  return resto;
}

// Corrige. `resp`: índice de opción; en ordenar, la lista de ids de fichas; en pares, { izq: der }.
function corregir(e, resp) {
  if (!e) return { ok: false, correcta: '' };
  if (e.tipo === 'ordenar') {
    const elegidas = (Array.isArray(resp) ? resp : []).map(i => (e.fichas.find(f => f.id === Number(i)) || {}).texto || '');
    return { ok: limpio(elegidas.join(' ')) === limpio(e.respuesta), correcta: e.respuesta };
  }
  if (e.tipo === 'pares') {
    const r = resp && typeof resp === 'object' ? resp : {};
    const ok = Object.keys(e.respuesta).every(k => Number(r[k]) === e.respuesta[k]);
    return { ok, correcta: e.izquierda.map(x => `${x.texto} = ${e.derecha.find(d => d.id === e.respuesta[x.id]).texto}`).join(' · '), respuesta: e.respuesta };
  }
  const op = (e.opciones || [])[e.respuesta] || {};
  return { ok: Number(resp) === e.respuesta, correcta: op.texto || e.texto || '', respuesta: e.respuesta };
}

module.exports = { POR_LECCION, MIN_PALABRAS, rng, mezclar, grupos, nodosUnidad, camino, nodoDe, hueco, fichas, armar, publico, corregir, TIPOS };
