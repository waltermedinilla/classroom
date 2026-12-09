// Notas de actualidad para los cuadernillos (specs/cuadernillo-fuentes.spec.md, fase C2).
//
// 1. Buscar: canales RSS (D1). Un buscador de noticias por RSS, limitado con «site:» a los sitios de
//    confianza, más el canal propio de cada sitio si lo tiene. Todo resultado se vuelve a filtrar acá
//    por dominio: nunca entra una nota de un sitio que no está en la lista.
// 2. Leer: se respeta robots.txt y no se saltean muros de pago. De la página se toma SOLO el título,
//    la bajada y el primer párrafo (derecho de cita, Ley 11.723 art. 10), con fuente, fecha y enlace.
//    La foto, solo si el sitio es público o de licencia abierta.
// 3. Nada más viejo que 12 meses.
// No hace falta un navegador en el servidor: el recorte se dibuja en el cuadernillo con esos datos.

const UA = 'Mozilla/5.0 (compatible; EscuelaSiteBot/1.0; +https://sanjose.escuela.site) recortes educativos con cita';
const MAX_BYTES = 1500000;
const DOCE_MESES = 366 * 24 * 3600 * 1000;

// D2 · lista inicial (el superadmin la cambia en el banco → «Notas de actualidad»).
const SITIOS_INICIALES = [
  { dominio: 'educ.ar', nombre: 'educ.ar', abierto: true },
  { dominio: 'conicet.gov.ar', nombre: 'CONICET', abierto: true },
  { dominio: 'indec.gob.ar', nombre: 'INDEC', abierto: true },
  { dominio: 'inpres.gob.ar', nombre: 'INPRES', abierto: true },
  { dominio: 'argentina.gob.ar', nombre: 'Argentina.gob.ar', abierto: true },
  { dominio: 'losandes.com.ar', nombre: 'Los Andes', abierto: false },
  { dominio: 'infobae.com', nombre: 'Infobae', abierto: false },
  { dominio: 'pagina12.com.ar', nombre: 'Página/12', abierto: false },
  { dominio: 'lanacion.com.ar', nombre: 'La Nación', abierto: false },
  { dominio: 'clarin.com', nombre: 'Clarín', abierto: false },
];

const t = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);

// ── Texto y HTML ─────────────────────────────────────────────────────────────────────────────
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', ndash: '–', mdash: '—', hellip: '…',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú',
  ntilde: 'ñ', Ntilde: 'Ñ', uuml: 'ü', iexcl: '¡', iquest: '¿', ordm: 'º', ordf: 'ª', deg: '°', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’' };
function entidades(s) {
  return String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }
    return ENT[e] != null ? ENT[e] : m;
  });
}
const sinEtiquetas = (s) => entidades(String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

// ── Dominios ─────────────────────────────────────────────────────────────────────────────────
function hostDe(url) { try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch (e) { return ''; } }
function sitioDe(url, sitios) {
  const h = hostDe(url);
  if (!h) return null;
  return sitios.find(s => s.activo !== false && (h === s.dominio || h.endsWith('.' + s.dominio))) || null;
}
function urlValida(u) { try { const x = new URL(u); return (x.protocol === 'https:' || x.protocol === 'http:') && !x.username && !x.password; } catch (e) { return false; } }

// ── RSS / Atom ───────────────────────────────────────────────────────────────────────────────
function leerRss(xml) {
  const out = [];
  const s = String(xml || '');
  const bloques = s.match(/<item[\s>][\s\S]*?<\/item>/gi) || s.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  const campo = (b, tag) => { const m = b.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i')); return m ? sinEtiquetas(m[1]) : ''; };
  for (const b of bloques.slice(0, 100)) {
    let link = campo(b, 'link');
    if (!link) { const m = b.match(/<link[^>]*href="([^"]+)"/i); link = m ? entidades(m[1]) : ''; }
    link = desenvolver(link);
    const fechaTxt = campo(b, 'pubDate') || campo(b, 'published') || campo(b, 'updated') || campo(b, 'dc:date');
    const fecha = fechaTxt ? new Date(fechaTxt) : null;
    out.push({ titulo: campo(b, 'title'), url: link, resumen: t(campo(b, 'description') || campo(b, 'summary'), 400), fecha: fecha && !isNaN(fecha) ? fecha : null });
  }
  return out.filter(x => x.titulo && urlValida(x.url));
}
// Los buscadores devuelven un enlace propio con la nota adentro (…?url=https%3a%2f%2f…): se saca la de verdad.
function desenvolver(link) {
  try {
    const u = new URL(link);
    const dentro = u.searchParams.get('url');
    if (dentro && /^https?:\/\//i.test(dentro) && /bing\.com$|google\.com$/.test(u.hostname.replace(/^www\./, ''))) return dentro;
  } catch (e) { /* no era una URL */ }
  return link;
}

// ── robots.txt ──────────────────────────────────────────────────────────────────────────────
// Reglas del grupo «*» (o del nuestro): gana la coincidencia más larga; a igual largo, Allow.
function robotsPermite(robots, url) {
  let ruta; try { const u = new URL(url); ruta = u.pathname + u.search; } catch (e) { return false; }
  const grupos = []; let g = null, enReglas = false;
  for (const linea0 of String(robots || '').split(/\r?\n/)) {
    const linea = linea0.replace(/#.*/, '').trim(); if (!linea) continue;
    const m = linea.match(/^([a-z-]+)\s*:\s*(.*)$/i); if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'user-agent') { if (!g || enReglas) { g = { agentes: [], reglas: [] }; grupos.push(g); enReglas = false; } g.agentes.push(v.toLowerCase()); }
    else if ((k === 'allow' || k === 'disallow') && g) { enReglas = true; if (v || k === 'allow') g.reglas.push({ permite: k === 'allow', ruta: v }); }
  }
  const nuestro = grupos.filter(x => x.agentes.some(a => a !== '*' && 'escuelasitebot'.includes(a)));
  const aplica = nuestro.length ? nuestro : grupos.filter(x => x.agentes.includes('*'));
  let mejor = null;
  for (const r of aplica.flatMap(x => x.reglas)) {
    if (!r.ruta) continue;
    const re = new RegExp('^' + r.ruta.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
    if (re.test(ruta) && (!mejor || r.ruta.length > mejor.ruta.length || (r.ruta.length === mejor.ruta.length && r.permite))) mejor = r;
  }
  return !mejor || mejor.permite;
}

// ── La página de la nota ─────────────────────────────────────────────────────────────────────
const MURO = /(suscrib[ií]te para (seguir|continuar) leyendo|contenido exclusivo (para|de) suscriptores|nota exclusiva para suscriptores|para seguir leyendo,? suscrib|este contenido es exclusivo|ya sos suscriptor|class="[^"]*\bpaywall\b)/i;
function meta(html, nombre) {
  const re1 = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${nombre}["'][^>]*content=["']([^"']*)["']`, 'i');
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name|itemprop)=["']${nombre}["']`, 'i');
  const m = html.match(re1) || html.match(re2);
  return m ? entidades(m[1]).trim() : '';
}
function jsonLd(html) {
  const out = [];
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { const j = JSON.parse(m[1].trim()); (Array.isArray(j) ? j : (j['@graph'] || [j])).forEach(x => out.push(x)); } catch (e) { /* JSON roto */ }
  }
  return out;
}
function extraer(html, url) {
  html = String(html || '').slice(0, MAX_BYTES);
  const ld = jsonLd(html);
  const art = ld.find(x => /Article|Posting|Report/i.test([].concat(x['@type'] || []).join(' '))) || {};
  const libre = [art.isAccessibleForFree, ...ld.map(x => x.isAccessibleForFree)].find(v => v != null);
  const muro = String(libre).toLowerCase() === 'false' || MURO.test(html);
  const titulo = t(meta(html, 'og:title') || art.headline || sinEtiquetas((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1]) || sinEtiquetas((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]), 220);
  const bajada = t(meta(html, 'og:description') || meta(html, 'description') || art.description, 400);
  const fechaTxt = meta(html, 'article:published_time') || art.datePublished || meta(html, 'datePublished') || ((html.match(/<time[^>]+datetime=["']([^"']+)["']/i) || [])[1]) || '';
  const fecha = fechaTxt ? new Date(fechaTxt) : null;
  // Primer párrafo de verdad: dentro del <article> si hay, sin scripts, y que no sea la bajada repetida.
  const cuerpo = ((html.match(/<article[\s\S]*?<\/article>/i) || [])[0] || html).replace(/<(script|style|noscript|aside|figure|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ');
  let parrafo = '';
  for (const m of cuerpo.matchAll(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/gi)) {
    const x = sinEtiquetas(m[1]);
    if (x.length < 80 || /cookies|suscrib|newsletter|publicidad|©/i.test(x)) continue;
    if (bajada && x.slice(0, 60) === bajada.slice(0, 60)) continue;
    parrafo = x; break;
  }
  let imagen = meta(html, 'og:image');
  try { imagen = imagen ? new URL(imagen, url).href : ''; } catch (e) { imagen = ''; }
  return { titulo, bajada, parrafo: t(parrafo, 900), fecha: fecha && !isNaN(fecha) ? fecha : null, imagen, sitioNombre: t(meta(html, 'og:site_name'), 60), muro };
}

// ¿Esta nota se puede usar? (devuelve el motivo si no)
function descartar(n, ahora = Date.now()) {
  if (n.muro) return 'tiene muro de pago';
  if (!n.titulo) return 'no tiene título';
  if (!n.parrafo && !n.bajada) return 'no se pudo leer el primer párrafo';
  if (!n.fecha) return 'no tiene fecha';
  if (ahora - n.fecha.getTime() > DOCE_MESES) return 'tiene más de 12 meses';
  if (n.fecha.getTime() > ahora + 2 * 86400000) return 'tiene fecha futura';
  return '';
}

// ── Red ─────────────────────────────────────────────────────────────────────────────────────
async function traerTexto(url, { fetcher = fetch, ms = 10000 } = {}) {
  const ac = new AbortController(); const to = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetcher(url, { headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,application/rss+xml,application/xml;q=0.9,*/*;q=0.5', 'Accept-Language': 'es-AR,es;q=0.9' }, redirect: 'follow', signal: ac.signal });
    if (!r.ok) return { ok: false, status: r.status, url: r.url || url };
    const buf = Buffer.from(await r.arrayBuffer());
    return { ok: true, url: r.url || url, texto: buf.subarray(0, MAX_BYTES).toString('utf8') };
  } catch (e) { return { ok: false, status: 0, url }; } finally { clearTimeout(to); }
}

// Dirección del buscador por RSS ({q} = búsqueda ya codificada). Se puede cambiar con NOTAS_BUSCADOR_RSS.
const buscadorRss = () => process.env.NOTAS_BUSCADOR_RSS || 'https://www.bing.com/news/search?q={q}&format=rss&setlang=es-AR&cc=AR';

async function buscar(consulta, sitios, { fetcher = fetch, max = 8 } = {}) {
  const activos = sitios.filter(s => s.activo !== false);
  if (!activos.length || !t(consulta, 200)) return [];
  const q = `${t(consulta, 160)} (${activos.map(s => 'site:' + s.dominio).join(' OR ')})`;
  const canales = [buscadorRss().replace('{q}', encodeURIComponent(q)), ...activos.filter(s => s.rss).map(s => s.rss)];
  const palabras = t(consulta, 200).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/\W+/).filter(w => w.length > 3);
  const vistos = new Set(), out = [];
  for (let i = 0; i < canales.length; i++) {
    const r = await traerTexto(canales[i], { fetcher });
    if (!r.ok) continue;
    for (const it of leerRss(r.texto)) {
      const s = sitioDe(it.url, activos);
      if (!s || vistos.has(it.url)) continue;            // solo sitios de la lista
      if (i > 0) {                                        // canal propio: que hable del tema
        const txt = (it.titulo + ' ' + it.resumen).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
        if (!palabras.some(w => txt.includes(w))) continue;
      }
      if (it.fecha && Date.now() - it.fecha.getTime() > DOCE_MESES) continue;
      vistos.add(it.url); out.push({ ...it, sitio: s.dominio, sitioNombre: s.nombre, abierto: !!s.abierto });
    }
  }
  return out.slice(0, max);
}

const robotsCache = new Map();
async function puedeLeer(url, { fetcher = fetch } = {}) {
  let origen; try { origen = new URL(url).origin; } catch (e) { return false; }
  let txt = robotsCache.get(origen);
  if (txt == null) {
    const r = await traerTexto(origen + '/robots.txt', { fetcher, ms: 6000 });
    txt = r.ok ? r.texto : (r.status >= 500 || r.status === 0 ? 'User-agent: *\nDisallow: /' : '');   // caído: por las dudas, no
    robotsCache.set(origen, txt);
    if (robotsCache.size > 200) robotsCache.delete(robotsCache.keys().next().value);
  }
  return robotsPermite(txt, url);
}

// Lee una nota candidata y devuelve { nota } o { motivo } si no se puede usar.
async function leer(cand, sitios, { fetcher = fetch } = {}) {
  if (!urlValida(cand.url) || !sitioDe(cand.url, sitios)) return { motivo: 'no es de un sitio de la lista' };
  if (!(await puedeLeer(cand.url, { fetcher }))) return { motivo: 'el sitio no permite leerla (robots.txt)' };
  const r = await traerTexto(cand.url, { fetcher });
  if (!r.ok) return { motivo: 'no se pudo abrir' };
  const s = sitioDe(r.url, sitios);
  if (!s) return { motivo: 'redirige fuera de la lista' };
  const n = extraer(r.texto, r.url);
  if (!n.fecha && cand.fecha) n.fecha = cand.fecha;
  const motivo = descartar(n);
  if (motivo) return { motivo };
  return { nota: { url: r.url, sitio: s.dominio, sitioNombre: s.nombre || n.sitioNombre || s.dominio, titulo: n.titulo, bajada: n.bajada, parrafo: n.parrafo,
    fecha: n.fecha, imagen: s.abierto && urlValida(n.imagen) ? n.imagen : '' } };
}

// Foto de un sitio abierto, para el banco (como mucho 5 MB).
async function traerFoto(url, { fetcher = fetch } = {}) {
  const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 10000);
  try {
    const r = await fetcher(url, { headers: { 'User-Agent': UA }, signal: ac.signal });
    if (!r.ok || !/^image\//.test(r.headers.get('content-type') || '')) return null;
    const b = Buffer.from(await r.arrayBuffer());
    return b.length > 5e6 ? null : b;
  } catch (e) { return null; } finally { clearTimeout(to); }
}

async function sitios(NotaSitio) {
  if (!(await NotaSitio.estimatedDocumentCount())) await NotaSitio.insertMany(SITIOS_INICIALES, { ordered: false }).catch(() => {});
  return NotaSitio.find().sort({ abierto: -1, nombre: 1 }).lean();
}

module.exports = { SITIOS_INICIALES, entidades, sinEtiquetas, hostDe, sitioDe, leerRss, desenvolver, robotsPermite, extraer, descartar,
  buscar, puedeLeer, leer, traerFoto, sitios, buscadorRss, _robotsCache: robotsCache };
