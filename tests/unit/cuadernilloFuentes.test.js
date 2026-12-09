// Cuadernillos con el material del profe (specs/cuadernillo-fuentes.spec.md, fase C1).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const MD = require('../../services/armador/materialDocente');
const S = require('../../services/cuadernillo');
const R = require('../../public/js/cuadernillo/render');
const { conImagenesDelBanco } = require('../../services/armador/tareas');

test('CF-01 · qué adjuntos se pueden procesar como libro', () => {
  assert.strictEqual(MD.clase('TP 3.pdf', ''), 'pdf');
  assert.strictEqual(MD.clase('Guía.DOCX', ''), 'office');
  assert.strictEqual(MD.clase('clase.pptx', ''), 'office');
  assert.strictEqual(MD.clase('pizarrón.jpg', ''), 'imagen');
  assert.strictEqual(MD.clase('notas.xlsx', ''), null, 'una planilla no se recorta');
  assert.strictEqual(MD.clase('video.mp4', 'video/mp4'), null);
});

test('CF-02 · el curso se reconoce por el nombre de la materia del plan', () => {
  const id = 'construcciones:diseno-sismorresistente';
  assert.ok(MD.cursoEsDeMateria('Diseño Sismorresistente 6.° 1.ª', id), 'con tildes y división');
  assert.ok(MD.cursoEsDeMateria('DISEÑO SISMORRESISTENTE', id));
  assert.ok(!MD.cursoEsDeMateria('Matemática 3.° 1.ª', id));
  assert.ok(!MD.cursoEsDeMateria('Diseño', id), 'un nombre muy corto no alcanza');
  assert.ok(!MD.cursoEsDeMateria('Diseño Sismorresistente', 'no:existe'));
});

test('CF-03 · la evaluación de la IA se normaliza (sirve / descartado)', () => {
  const a = MD.normalizarEvaluacion({ sirve: true, motivo: 'Ejercicios del tema 2', codigos: ['2.1', '2.2'], calidad: 4 });
  assert.strictEqual(a.estado, 'util'); assert.deepStrictEqual(a.codigos, ['2.1', '2.2']); assert.strictEqual(a.calidad, 4);
  assert.strictEqual(MD.normalizarEvaluacion({ sirve: false }).estado, 'descartado');
  assert.strictEqual(MD.normalizarEvaluacion({ sirve: true, calidad: 1 }).estado, 'descartado', 'calidad 1 no entra');
  assert.strictEqual(MD.normalizarEvaluacion(null).estado, 'descartado', 'sin respuesta: no se recorta');
  assert.strictEqual(MD.normalizarEvaluacion({ sirve: true, calidad: 99 }).calidad, 5);
});

test('CF-04 · bloque recorte: solo imágenes del banco, con título por defecto y cita', () => {
  const ok = S.normalizarBloque({ tipo: 'recorte', url: '/archivos/banco/abc123.webp', cita: 'TP 3 · Prof. Medina · pág. 2', consigna: 'Resolvé.' });
  assert.ok(ok); assert.strictEqual(ok.titulo, 'Del material de tu profe'); assert.strictEqual(ok.cita, 'TP 3 · Prof. Medina · pág. 2');
  assert.strictEqual(S.normalizarBloque({ tipo: 'recorte', url: '/uploads/entrega-de-alumno.jpg' }), null, 'nunca una ruta fuera del banco');
  assert.strictEqual(S.normalizarBloque({ tipo: 'recorte', url: '/archivos/banco/../../x.png' }), null);
});

test('CF-05 · el recorte se dibuja con tijera, consigna y cita, escapando el texto', () => {
  const html = R.piezasHTML({ materia: 'M', titulo: 'T', capitulos: [{ id: 'c1', titulo: 'Cap', bloques: [{ id: 'b0000000001', tipo: 'recorte', url: '/archivos/banco/a.webp', titulo: 'Del material de tu profe', consigna: 'Resolvé <b>', cita: 'TP <3>' }] }], cierre: {} }, {});
  assert.match(html, /class="recorte"/); assert.match(html, /✂/); assert.match(html, /TP &lt;3&gt;/); assert.doesNotMatch(html, /<b>/);
});

test('CF-06 · del banco: recorte del profe con cita armada; de un libro, queda imagen común', async () => {
  const docs = { a1a1a1a1a1a1a1a1a1a1a1a1: { _id: 'a1a1a1a1a1a1a1a1a1a1a1a1', url: '/archivos/banco/p.webp', ancho: 800, alto: 400, titulo: 'Ejercicio 4', origen: 'docente', autor: 'Medina', fuente: { nombre: 'TP 3', pagina: 2 } },
    b2b2b2b2b2b2b2b2b2b2b2b2: { _id: 'b2b2b2b2b2b2b2b2b2b2b2b2', url: '/archivos/banco/l.webp', ancho: 600, alto: 300, titulo: 'Figura', origen: 'libro', fuente: { nombre: 'Libro', pagina: 9 } } };
  const ctx = { modelos: { BancoImagen: { find: () => ({ select: () => ({ lean: async () => Object.values(docs) }) }) } } };
  const r = await conImagenesDelBanco(ctx, [{ tipo: 'recorte', banco: 'a1a1a1a1a1a1a1a1a1a1a1a1', consigna: 'Resolvé el a)' }, { tipo: 'recorte', banco: 'b2b2b2b2b2b2b2b2b2b2b2b2' }, { tipo: 'recorte', banco: 'c3c3c3c3c3c3c3c3c3c3c3c3' }]);
  assert.strictEqual(r.length, 2, 'un ID que no existe se descarta');
  assert.strictEqual(r[0].tipo, 'recorte'); assert.strictEqual(r[0].cita, 'TP 3 · Prof. Medina · pág. 2'); assert.strictEqual(r[0].consigna, 'Resolvé el a)');
  assert.strictEqual(r[1].tipo, 'imagen', 'lo de un libro no se presenta como material del profe');
});

test('CF-07 · la cola no toma un trabajo que espera a otro, y al terminar se libera', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../services/armador/cola.js'), 'utf8');
  assert.match(src, /estado: 'cola', cancelar: false, \$or: \[\{ espera: \{ \$exists: false \} \}, \{ espera: \{ \$size: 0 \} \}\]/);
  assert.match(src, /\$pull: \{ espera: trabajo\._id \}/);
  assert.match(src, /Esperas colgadas/, 'huérfanos limpia las esperas de trabajos que ya no existen');
});

test('CF-08 · privacidad: solo adjuntos de actividades; el material del profe no sale a otras escuelas', () => {
  const md = fs.readFileSync(path.join(__dirname, '../../services/armador/materialDocente.js'), 'utf8');
  assert.doesNotMatch(md, /Submission|Entrega/, 'nunca lee entregas de alumnos');
  assert.match(md, /permitidos\.get\(url\)/, 'traer solo acepta URLs de la lista de adjuntos de la materia');
  const cu = fs.readFileSync(path.join(__dirname, '../../routes/cuadernillos.js'), 'utf8');
  assert.match(cu, /filtro\.origen = \{ \$ne: 'docente' \}/, 'el buscador del editor no ofrece recortes de profes');
  const ta = fs.readFileSync(path.join(__dirname, '../../services/armador/tareas.js'), 'utf8');
  assert.match(ta, /\$text: \{ \$search: consulta \}, origen: \{ \$ne: 'docente' \}/, 'como «libro» general no entra el material de un profe');
});

// ── Fase C2 · Notas de actualidad ────────────────────────────────────────────────────────────
const NW = require('../../services/armador/notasWeb');
const SITIOS = [{ dominio: 'losandes.com.ar', nombre: 'Los Andes', abierto: false }, { dominio: 'conicet.gov.ar', nombre: 'CONICET', abierto: true }, { dominio: 'apagado.com', nombre: 'X', activo: false }];
const hace = (dias) => new Date(Date.now() - dias * 86400000);
const respuesta = (cuerpo, { status = 200, url, tipo = 'text/html' } = {}) => ({ ok: status < 400, status, url, headers: { get: () => tipo }, arrayBuffer: async () => Buffer.from(cuerpo) });

test('CF-09 · RSS y Atom; el enlace del buscador se desenvuelve', () => {
  const rss = `<rss><channel><item><title><![CDATA[Sismo en Mendoza]]></title><link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=https%3a%2f%2fwww.losandes.com.ar%2fsociedad%2fsismo-n1&amp;c=1</link><pubDate>${hace(3).toUTCString()}</pubDate><description>El INPRES&#243; informó</description></item></channel></rss>`;
  const a = NW.leerRss(rss);
  assert.strictEqual(a.length, 1); assert.strictEqual(a[0].url, 'https://www.losandes.com.ar/sociedad/sismo-n1'); assert.strictEqual(a[0].titulo, 'Sismo en Mendoza'); assert.ok(a[0].fecha);
  const atom = '<feed><entry><title>Nota</title><link href="https://conicet.gov.ar/x"/><updated>2026-11-01T00:00:00Z</updated></entry></feed>';
  assert.strictEqual(NW.leerRss(atom)[0].url, 'https://conicet.gov.ar/x');
  assert.strictEqual(NW.leerRss('<item><title>x</title><link>javascript:alert(1)</link></item>').length, 0);
});

test('CF-10 · solo sitios de la lista (y activos): sin trampas de dominio', () => {
  assert.ok(NW.sitioDe('https://www.losandes.com.ar/a', SITIOS));
  assert.ok(NW.sitioDe('https://ri.conicet.gov.ar/b', SITIOS), 'subdominio');
  assert.strictEqual(NW.sitioDe('https://losandes.com.ar.malo.com/a', SITIOS), null);
  assert.strictEqual(NW.sitioDe('https://nolosandes.com.ar/a', SITIOS), null);
  assert.strictEqual(NW.sitioDe('https://apagado.com/a', SITIOS), null, 'un sitio desactivado no cuenta');
});

test('CF-11 · robots.txt: se respeta Disallow, Allow más largo gana', () => {
  const r = 'User-agent: *\nDisallow: /suscriptores/\nAllow: /suscriptores/libre/\n';
  assert.ok(NW.robotsPermite(r, 'https://x.com/sociedad/a'));
  assert.ok(!NW.robotsPermite(r, 'https://x.com/suscriptores/a'));
  assert.ok(NW.robotsPermite(r, 'https://x.com/suscriptores/libre/a'));
  assert.ok(!NW.robotsPermite('User-agent: *\nDisallow: /', 'https://x.com/a'));
  assert.ok(NW.robotsPermite('', 'https://x.com/a'), 'sin robots.txt se puede');
});

test('CF-12 · de la página: título, bajada y primer párrafo; muro de pago y fecha', () => {
  const html = `<html><head><meta property="og:title" content="Obras antisísmicas en Mendoza"><meta property="og:description" content="Un relevamiento muestra el estado de las escuelas."><meta property="article:published_time" content="${hace(20).toISOString()}"><meta property="og:image" content="/foto.jpg"></head>
    <body><article><p>Suscribite al newsletter de la mañana para recibir todo.</p><p>Un relevamiento del gobierno provincial muestra que el 80 % de las escuelas de Mendoza cumple la norma sismorresistente.</p><p>Segundo párrafo que NO se guarda nunca porque excede la cita.</p></article></body></html>`;
  const n = NW.extraer(html, 'https://www.losandes.com.ar/a');
  assert.strictEqual(n.titulo, 'Obras antisísmicas en Mendoza'); assert.match(n.parrafo, /^Un relevamiento del gobierno/); assert.doesNotMatch(n.parrafo, /Segundo/);
  assert.strictEqual(n.imagen, 'https://www.losandes.com.ar/foto.jpg'); assert.strictEqual(NW.descartar(n), '');
  assert.strictEqual(NW.descartar(NW.extraer(html.replace('<head>', '<head><script type="application/ld+json">{"@type":"NewsArticle","isAccessibleForFree":false}</script>'), 'https://x')), 'tiene muro de pago');
  assert.strictEqual(NW.descartar(NW.extraer(html + '<div>Suscribite para seguir leyendo</div>', 'https://x')), 'tiene muro de pago');
  assert.strictEqual(NW.descartar({ ...n, fecha: hace(400) }), 'tiene más de 12 meses');
  assert.strictEqual(NW.descartar({ ...n, fecha: null }), 'no tiene fecha');
});

test('CF-13 · buscar: el resultado se vuelve a filtrar por la lista; el canal propio por tema', async () => {
  const pedidas = [];
  const fetcher = async (u) => { pedidas.push(u);
    if (/buscador/.test(u)) return respuesta(`<rss><item><title>A</title><link>https://www.losandes.com.ar/a</link><pubDate>${hace(2).toUTCString()}</pubDate></item><item><title>B</title><link>https://otro-diario.com/b</link><pubDate>${hace(2).toUTCString()}</pubDate></item><item><title>Vieja</title><link>https://losandes.com.ar/vieja</link><pubDate>${hace(500).toUTCString()}</pubDate></item></rss>`);
    if (/canal/.test(u)) return respuesta(`<rss><item><title>Becas para sismología</title><link>https://www.conicet.gov.ar/s</link><pubDate>${hace(5).toUTCString()}</pubDate></item><item><title>Otro tema</title><link>https://www.conicet.gov.ar/o</link><pubDate>${hace(5).toUTCString()}</pubDate></item></rss>`);
    return respuesta('', { status: 404 }); };
  process.env.NOTAS_BUSCADOR_RSS = 'https://buscador.test/rss?q={q}';
  try {
    const r = await NW.buscar('sismología Mendoza', [{ ...SITIOS[0] }, { ...SITIOS[1], rss: 'https://canal.test/rss' }], { fetcher });
    assert.deepStrictEqual(r.map(x => x.url), ['https://www.losandes.com.ar/a', 'https://www.conicet.gov.ar/s']);
    assert.match(decodeURIComponent(pedidas[0]), /site:losandes\.com\.ar OR site:conicet\.gov\.ar/);
  } finally { delete process.env.NOTAS_BUSCADOR_RSS; }
});

test('CF-14 · leer: robots.txt, redirección fuera de la lista y foto solo de sitios abiertos', async () => {
  NW._robotsCache.clear();
  const pag = `<meta property="og:title" content="Nota"><meta property="og:image" content="https://img.test/f.jpg"><meta property="article:published_time" content="${hace(3).toISOString()}"><article><p>${'Texto de la nota con datos útiles para el aula. '.repeat(3)}</p></article>`;
  const fetcher = async (u) => {
    if (u.endsWith('/robots.txt')) return /losandes/.test(u) ? respuesta('User-agent: *\nDisallow: /bloqueada') : respuesta('', { status: 404 });
    if (/redirige/.test(u)) return respuesta(pag, { url: 'https://malo.com/x' });
    return respuesta(pag, { url: u });
  };
  assert.strictEqual((await NW.leer({ url: 'https://www.losandes.com.ar/bloqueada/1' }, SITIOS, { fetcher })).motivo, 'el sitio no permite leerla (robots.txt)');
  assert.strictEqual((await NW.leer({ url: 'https://www.losandes.com.ar/redirige' }, SITIOS, { fetcher })).motivo, 'redirige fuera de la lista');
  const diario = await NW.leer({ url: 'https://www.losandes.com.ar/ok' }, SITIOS, { fetcher });
  assert.ok(diario.nota); assert.strictEqual(diario.nota.imagen, '', 'de un diario, sin foto');
  const abierto = await NW.leer({ url: 'https://www.conicet.gov.ar/ok' }, SITIOS, { fetcher });
  assert.strictEqual(abierto.nota.imagen, 'https://img.test/f.jpg', 'de un sitio abierto, con foto');
  assert.strictEqual((await NW.leer({ url: 'https://otro.com/x' }, SITIOS, { fetcher })).motivo, 'no es de un sitio de la lista');
});

test('CF-15 · bloque noticia: enlace web válido, foto solo del banco, cita siempre visible', () => {
  const b = S.normalizarBloque({ tipo: 'noticia', url: 'https://www.losandes.com.ar/a', titulo: 'T', bajada: 'B', parrafo: 'P', sitio: 'Los Andes', fecha: '2026-11-20T10:00:00Z', pregunta: '¿Por qué?', imagen: 'https://otro.com/f.jpg' });
  assert.strictEqual(b.fecha, '2026-11-20'); assert.strictEqual(b.imagen, '', 'una foto de afuera no entra'); assert.strictEqual(b.sitio, 'Los Andes');
  assert.strictEqual(S.normalizarBloque({ tipo: 'noticia', url: 'javascript:alert(1)', titulo: 'T' }), null);
  assert.strictEqual(S.normalizarBloque({ tipo: 'noticia', url: 'https://x.com' }), null, 'sin título no va');
  const html = R.piezasHTML({ materia: 'M', titulo: 'T', capitulos: [{ id: 'c1', titulo: 'C', bloques: [{ id: 'b0000000002', ...b, titulo: 'Sismo <script>' }] }], cierre: {} }, {});
  assert.match(html, /En la actualidad/); assert.match(html, /Fuente: Los Andes, 20\/11\/2026/); assert.match(html, /href="https:\/\/www\.losandes\.com\.ar\/a"/);
  assert.match(html, /Para pensar/); assert.doesNotMatch(html, /<script>/);
});

test('CF-16 · lo citado sale de la nota guardada, nunca del texto de la IA; una quitada no entra', async () => {
  const ok = { _id: 'd4d4d4d4d4d4d4d4d4d4d4d4', url: 'https://losandes.com.ar/n', sitio: 'losandes.com.ar', sitioNombre: 'Los Andes', titulo: 'Real', bajada: 'B', parrafo: 'P', fecha: new Date('2026-11-01'), imagen: '', estado: 'ok' };
  const ctx = { modelos: { BancoImagen: { find: () => ({ select: () => ({ lean: async () => [] }) }) }, NotaWeb: { find: (f) => ({ lean: async () => (f.estado === 'ok' ? [ok] : []) }) } } };
  const r = await conImagenesDelBanco(ctx, [{ tipo: 'noticia', nota: ok._id, titulo: 'INVENTADO por la IA', pregunta: '¿Qué harías?' }, { tipo: 'noticia', nota: 'e5e5e5e5e5e5e5e5e5e5e5e5' }]);
  assert.strictEqual(r.length, 1); assert.strictEqual(r[0].titulo, 'Real'); assert.strictEqual(r[0].pregunta, '¿Qué harías?'); assert.strictEqual(r[0].fecha, '2026-11-01');
});
