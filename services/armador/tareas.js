// Armador IA (specs/armador-ia.spec.md): qué hace cada tipo de tarea. Cada función recibe el trabajo y
// un contexto con la IA (`ia`) ya armada con la conexión, el modelo y los topes de la tarea.
//
// Reglas: el prompt del superadmin se SUMA a las reglas fijas de cada tipo (nunca las reemplaza); lo
// que vuelve de la IA se valida (contrato de piezas, services/cuadernillo.js); nada de alumnos viaja.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const sharp = require('sharp');
const PDF = require('./pdf');
const { imagen: imgMsg } = require('./cliente');
const S = require('../cuadernillo');
const V = require('../cuadernilloVersiones');
const CI = require('../cuadernilloIA');
const PLAN = require('../../config/dcpMaterias');
const B = require('../../public/js/cuadernillo/banco');

const PUB = path.join(__dirname, '../../public');
// '/archivos/...' está en public/ (DCP, banco); 'archivos/armador/...' es privado (fuera de public/).
const rutaDe = (url) => (String(url).startsWith('/') ? path.join(PUB, url.replace(/^\/+/, '')) : path.join(__dirname, '../..', url));
const t = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n);
class Parar extends Error {}

// ── Utilidades ─────────────────────────────────────────────────────────────────────────────────
// Texto de los archivos elegidos (con tope de caracteres, repartido entre ellos).
async function textoFuentes(ctx, maxChars = 40000) {
  const partes = [];
  for (const f of ctx.fuentes) {
    let tx = '';
    try {
      if (f.doc.tipo === 'pdf') tx = await PDF.texto(rutaDe(f.doc.url), f.desde, f.hasta);
      else if (f.doc.tipo === 'texto') tx = fs.readFileSync(rutaDe(f.doc.url), 'utf8');
      else if (f.doc.tipo === 'office' || f.doc.tipo === 'planilla') { const E = require('../motor/extraer'); const r = await E.extraer(rutaDe(f.doc.url), { nombre: f.doc.nombre, mime: f.doc.mime }); tx = r.texto || ''; }
    } catch (e) { tx = ''; }
    partes.push({ nombre: f.doc.nombre, texto: tx });
  }
  const porUno = Math.floor(maxChars / Math.max(1, partes.length));
  return partes.map(p => `### ${p.nombre}\n${p.texto.slice(0, porUno)}`).join('\n\n').trim();
}

// Texto del DCP de una materia del plan (vive en temario.js; acá con la firma de siempre).
const TM = require('./temario');
const textoDcp = (ctx, planMateria, school) => TM.textoDcp(ctx.modelos, planMateria, school);

// Material del profe (specs/cuadernillo-fuentes.spec.md): lo que sale de un archivo traído de las actividades
// de un docente queda marcado en el banco, con su materia del plan y el nombre del docente para la cita.
const origenDe = (fuente) => (fuente && fuente.origen && fuente.origen.url
  ? { origen: 'docente', planMateria: fuente.origen.planMateria || '', autor: t(fuente.origen.autor, 80) }
  : { origen: 'libro', planMateria: '', autor: '' });

async function guardarImagen(ctx, buf, { tipo, titulo, descripcion, tags, fuente, pagina }) {
  const hash = crypto.createHash('sha1').update(buf).digest('hex');
  const ya = await ctx.modelos.BancoImagen.findOne({ hash }).select('_id').lean();
  if (ya) return null;
  const dir = path.join(PUB, 'archivos', 'banco');
  fs.mkdirSync(dir, { recursive: true });
  // Misma compresión que las imágenes que suben docentes y alumnos (services/imageOptimizer, preset «banco»).
  // Las figuras salen de pdfimages como PNG sin comprimir: el WebP las deja en una fracción.
  const plano = await sharp(buf).flatten({ background: '#ffffff' }).png().toBuffer();
  const opt = await require('../imageOptimizer').optimizar(plano, 'banco', 'figura.png', { tolerante: true });
  const nombre = crypto.randomUUID() + (opt.ext === '.webp' ? '.webp' : '.png');
  fs.writeFileSync(path.join(dir, nombre), opt.buffer);
  const meta = opt.width ? { width: opt.width, height: opt.height } : await sharp(opt.buffer).metadata();
  const doc = await ctx.modelos.BancoImagen.create({ url: `/archivos/banco/${nombre}`, ancho: meta.width, alto: meta.height, tipo, titulo: t(titulo, 140), descripcion: t(descripcion, 600),
    tags: (Array.isArray(tags) ? tags : []).map(x => t(x, 40).toLowerCase()).filter(Boolean).slice(0, 12), fuente: fuente ? { id: fuente._id, nombre: fuente.nombre, pagina: pagina || 0 } : { id: null, nombre: t(descripcion, 120), pagina: 0 },
    trabajo: ctx.trabajo._id, hash, creadoPor: ctx.trabajo.lanzadoPor, ...origenDe(fuente) });
  ctx.trabajo.resultado.imagenes.push(doc._id);
  return doc;
}

const recorte = async (png, r) => {
  const meta = await sharp(png).metadata();
  const c = (v) => Math.max(0, Math.min(1, Number(v) || 0));
  const left = Math.round(c(r.x) * meta.width), top = Math.round(c(r.y) * meta.height);
  const width = Math.min(meta.width - left, Math.round(c(r.w) * meta.width)), height = Math.min(meta.height - top, Math.round(c(r.h) * meta.height));
  if (width < 60 || height < 60) return null;
  return sharp(png).extract({ left, top, width, height }).png().toBuffer();
};

// ── 1. Extraer y etiquetar imágenes ────────────────────────────────────────────────────────────
const SIS_IMAGENES = `Sos un asistente que arma un banco de imágenes didácticas para escuelas técnicas secundarias de Mendoza.
Te muestro imágenes numeradas sacadas de un libro. Para cada una decidí si sirve para enseñar (esquemas, circuitos,
herramientas, máquinas, piezas, procesos, tablas claras) o no (logos, adornos, fotos de personas, fondos, texto suelto).
Respondé SOLO un JSON: {"imagenes":[{"n":1,"util":true,"titulo":"...","descripcion":"una o dos oraciones","tags":["tema","materia",...]}]}
Títulos y etiquetas en español, en minúscula las etiquetas. No inventes lo que no se ve.`;
// Las páginas se recorren de a TRAMO: un libro de 300 páginas no se carga entero en memoria, se corta
// apenas se llega a la cantidad pedida, y si un tramo (o un archivo) falla se sigue con el siguiente.
const TRAMO = 12;
const rangos = (lista) => {   // [3,4,5,9] → «3–5, 9»
  const r = []; for (const n of lista.sort((x, y) => x - y)) { const u = r[r.length - 1]; if (u && n === u[1] + 1) u[1] = n; else r.push([n, n]); }
  return r.map(([x, y]) => (x === y ? String(x) : `${x}–${y}`)).join(', ');
};
async function imagenes(ctx) {
  const max = Number(ctx.trabajo.parametros.cantidad) === 0 ? Infinity : Math.min(Number(ctx.trabajo.parametros.cantidad) || 40, 150);   // 0 = todo lo que encuentre
  let guardadas = 0, repetidas = 0;
  const problemas = [];
  for (const f of ctx.fuentes) {
    if (guardadas >= max) break;
    if (f.doc.tipo !== 'pdf' && f.doc.tipo !== 'imagen') continue;
    ctx.paso(`Buscar imágenes en «${f.doc.nombre}»`);
    try {
      const desde = f.desde || 1, hasta = f.hasta || f.doc.paginas || desde;
      const vistas = new Set(), malas = [];
      let encontradas = 0, seguidas = 0, roto = '';
      for (let p = desde; p <= (f.doc.tipo === 'imagen' ? desde : hasta) && guardadas < max; p += TRAMO) {
        ctx.check();
        let lista, error = '';
        if (f.doc.tipo === 'imagen') lista = [{ pagina: 0, buffer: fs.readFileSync(rutaDe(f.doc.url)) }];
        else ({ imagenes: lista, error } = await PDF.imagenesDe(rutaDe(f.doc.url), p, Math.min(hasta, p + TRAMO - 1)));
        if (error) { for (let n = p; n <= Math.min(hasta, p + TRAMO - 1); n++) if (!lista.some(x => x.pagina === n)) malas.push(n); }
        // Tres tramos seguidos sin nada que leer: el archivo está roto, se pasa al siguiente.
        seguidas = error && !lista.length ? seguidas + 1 : 0;
        if (seguidas >= 3) { roto = error; for (let n = p + TRAMO; n <= hasta; n++) malas.push(n); break; }
        // Se descartan las chicas (íconos, viñetas) y las repetidas.
        const cand = [];
        for (const im of lista) {
          try {
            const m = await sharp(im.buffer).metadata();
            if (m.width < 180 || m.height < 140) continue;
            const h = crypto.createHash('sha1').update(im.buffer).digest('hex');
            if (vistas.has(h)) continue; vistas.add(h);
            if (await ctx.modelos.BancoImagen.exists({ hash: h })) { repetidas++; continue; }   // ya está en el banco: no se le paga a la IA por verla
            cand.push({ ...im, jpg: await sharp(im.buffer).flatten({ background: '#fff' }).resize({ width: 768, height: 768, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 75 }).toBuffer() });
          } catch (e) { /* imagen rara: se saltea */ }
        }
        encontradas += cand.length;
        for (let i = 0; i < cand.length && guardadas < max; i += 4) {
          ctx.check();
          const lote = cand.slice(i, i + 4);
          const r = await ctx.iaSuave([{ role: 'system', content: SIS_IMAGENES + ctx.extra }, { role: 'user', content: [{ type: 'text', text: `Libro: «${f.doc.nombre}». Imágenes ${lote.map((_, k) => k + 1).join(', ')}.` }, ...lote.map(l => imgMsg(l.jpg))] }]);
          for (const x of (r.imagenes || [])) {
            const l = lote[(Number(x.n) || 0) - 1];
            if (!l || !x.util || guardadas >= max) continue;
            if (await guardarImagen(ctx, l.buffer, { tipo: 'imagen', ...x, fuente: f.doc, pagina: l.pagina })) guardadas++; else repetidas++;
          }
        }
        ctx.avance(Math.min(95, Math.round(Math.max(guardadas / max, (Math.min(hasta, p + TRAMO - 1) - desde + 1) / (hasta - desde + 1)) * 100)));
      }
      if (roto && !encontradas) { problemas.push(`«${f.doc.nombre}»: no se pudo leer el archivo (${roto}); se siguió con el resto`); continue; }
      if (malas.length) problemas.push(`«${f.doc.nombre}»: no se pudieron leer las imágenes de las páginas ${rangos(malas)}`);
      // PDF escaneado (sin imágenes adentro): la IA marca las regiones en cada página.
      if (!encontradas && f.doc.tipo === 'pdf' && guardadas < max) guardadas += await regiones(ctx, f, max - guardadas, 'imagen', problemas);
    } catch (e) {
      if (e instanceof Parar || ctx.trabajo._cancelar || (e && e.constructor && e.constructor.name === 'Tope')) throw e;   // cancelar, el tope o la IA caída cortan todo
      problemas.push(`«${f.doc.nombre}»: ${String(e.message || e).slice(0, 140)} (se siguió con el resto)`);
    }
  }
  ctx.trabajo.resultado.texto = `${guardadas} ${guardadas === 1 ? 'imagen guardada' : 'imágenes guardadas'} en el banco${repetidas ? ` (${repetidas} ya ${repetidas === 1 ? 'estaba' : 'estaban'})` : ''}.${problemas.length ? ' ' + problemas.join('. ') + '.' : ''}`;
}

// ── 2. Capturas de partes importantes (y respaldo para PDF escaneados) ────────────────────────
const SIS_CAPTURAS = `Sos un asistente que revisa páginas de un libro para docentes de escuelas técnicas de Mendoza.
Te muestro páginas numeradas. Marcá las PARTES que valga la pena guardar como captura según el pedido.
Para cada una dá la región como fracción de la página (x, y, ancho w, alto h, entre 0 y 1, desde arriba a la izquierda).
Respondé SOLO un JSON: {"capturas":[{"pagina":N,"x":0.1,"y":0.2,"w":0.8,"h":0.3,"titulo":"...","descripcion":"...","tags":["..."]}]}
Si en una página no hay nada importante, no la incluyas.`;
// Una página como imagen: de un PDF se dibuja; una foto (p. ej. de una hoja o del pizarrón) es su única página.
async function paginaDe(f, n, dpi) {
  if (f.doc.tipo === 'imagen') { if (n !== 1) throw new Error('una foto tiene una sola página'); return sharp(rutaDe(f.doc.url)).rotate().png().toBuffer(); }
  return PDF.pagina(rutaDe(f.doc.url), n, dpi);
}
async function regiones(ctx, f, max, tipo, problemas = []) {
  let guardadas = 0;
  const malas = [];
  // Con cantidad «todo» se recorre el rango entero; si no, como mucho 80 páginas por archivo.
  const desde = f.desde || 1, tope = f.doc.tipo === 'imagen' ? 1 : (f.hasta || f.doc.paginas || desde);
  const hasta = max === Infinity ? tope : Math.min(tope, desde + 79);
  for (let p = desde; p <= hasta && guardadas < max; p += 3) {
    ctx.check();
    const nums = [p, p + 1, p + 2].filter(n => n <= hasta);
    const imgs = [], ok = [];
    // Una página que no se puede dibujar se saltea (y se avisa al final); las demás siguen.
    for (const n of nums) { try { imgs.push(await sharp(await paginaDe(f, n, 70)).jpeg({ quality: 70 }).toBuffer()); ok.push(n); } catch (e) { malas.push(n); } }
    if (!ok.length) continue;
    const foco = ctx.trabajo.parametros && ctx.trabajo.parametros.foco ? `\nPedido: ${t(ctx.trabajo.parametros.foco, 600)}` : '';
    const r = await ctx.iaSuave([{ role: 'system', content: SIS_CAPTURAS + ctx.extra }, { role: 'user', content: [{ type: 'text', text: `Libro: «${f.doc.nombre}». Páginas: ${ok.join(', ')} (en ese orden).${foco}` }, ...imgs.map(b => imgMsg(b))] }]);
    for (const c of (r.capturas || [])) {
      if (guardadas >= max || !ok.includes(Number(c.pagina))) continue;
      let buf = null;
      try { buf = await recorte(await paginaDe(f, Number(c.pagina), 170), c); } catch (e) { continue; }
      if (buf && await guardarImagen(ctx, buf, { tipo, ...c, fuente: f.doc, pagina: Number(c.pagina) })) guardadas++;
    }
    ctx.avance(Math.min(95, Math.round((p - desde + 3) / (hasta - desde + 1) * 100)));
  }
  if (malas.length) problemas.push(`«${f.doc.nombre}»: no se pudieron leer las páginas ${rangos(malas)}`);
  return guardadas;
}
async function capturas(ctx) {
  const max = Number(ctx.trabajo.parametros.cantidad) === 0 ? Infinity : Math.min(Number(ctx.trabajo.parametros.cantidad) || 30, 120);   // 0 = todo lo que encuentre
  let n = 0;
  const problemas = [];
  for (const f of ctx.fuentes) {
    if (!['pdf', 'imagen'].includes(f.doc.tipo) || n >= max) continue;
    ctx.paso(`Revisar «${f.doc.nombre}» (págs. ${f.desde || 1}–${f.hasta || f.doc.paginas || 1})`);
    // Si un archivo falla, se sigue con el próximo.
    try { n += await regiones(ctx, f, max - n, 'captura', problemas); }
    catch (e) { if (e instanceof Parar || ctx.trabajo._cancelar || (e && e.constructor && e.constructor.name === 'Tope')) throw e; problemas.push(`«${f.doc.nombre}»: ${String(e.message || e).slice(0, 140)} (se siguió con el resto)`); }
  }
  ctx.trabajo.resultado.texto = `${n} ${n === 1 ? 'captura guardada' : 'capturas guardadas'} en el banco.${problemas.length ? ' ' + problemas.join('. ') + '.' : ''}`;
}

// ── 3. Armar un cuadernillo según el DCP ───────────────────────────────────────────────────────
const CONTRATO = `${CI.SISTEMA}
Además podés usar: subtitulo {texto}; conceptos {items:[{termino, texto}]} (2 a 4);
imagen del banco {tipo:"imagen", banco:"ID"} (solo con los ID que te paso, si vienen al caso);
recorte del material del profe {tipo:"recorte", banco:"ID"}: muestra TAL CUAL un ejercicio o una figura que dio la o el
docente de la materia (solo con los ID marcados «DEL MATERIAL DEL PROFE»); ponelo donde encaje, con una consigna tuya si hace falta;
nota de actualidad {tipo:"noticia", nota:"ID", pregunta:"..."}: un recuadro «En la actualidad» con una nota periodística (solo con
los ID de NOTA que te paso); la pregunta «Para pensar» la conecta con el tema del capítulo;
actividad {titulo, ejercicios:[{tipo, items:[...]}]} con 2 a 4 ejercicios variados y SUS RESPUESTAS.
Cada capítulo: empezá explicando, alterná texto con recuadros (definición, idea clave, cuidado, dato), incluí al menos
un ejemplo resuelto con números verificables y un dibujo del banco si hay uno que corresponda, y terminá con una actividad.
Una página A4 son unas 350 palabras o un dibujo grande y un párrafo.`;
async function cuadernillo(ctx) {
  const tr = ctx.trabajo, P = tr.parametros || {};
  const m = PLAN.MATERIAS[tr.destino.planMateria];
  if (!m) throw new Parar('Elegí la materia del plan.');
  const sector = PLAN.SECTORES[m.sector];
  // Temario del DCP: guardado una vez por materia (se saca acá si falta o si el DCP cambió). Con él, el
  // índice reparte los temas entre capítulos y el control mide contra la misma lista.
  ctx.agregarPasos(['Temario del DCP', 'Leer los archivos de apoyo', 'Proponer el índice', 'Buscar material para cada capítulo', ...(P.notas ? ['Buscar notas de actualidad'] : [])]);
  ctx.paso('Temario del DCP');
  const tem = await TM.obtener(ctx, m.id, tr.destino.school);
  const listaTem = TM.temas(tem);
  const dcp = tem ? '' : (await textoDcp(ctx, m.id, tr.destino.school)).slice(0, 14000);
  ctx.paso('Leer los archivos de apoyo');
  const fuentes = await textoFuentes(ctx, 30000);
  const paginas = Math.min(Math.max(Number(P.paginas) || 20, 8), 40), nCap = Math.max(3, Math.min(8, Math.round(paginas / 4)));
  const base = `Materia: ${m.nombre} (${sector.nombre}, ${m.anio}.° año, Educación Técnico Profesional de Mendoza).
${P.ejes ? `Ejes o temas a cubrir: ${P.ejes}\n` : ''}Enfoque: ${P.enfoque || 'equilibrado'} entre teoría y práctica. Páginas aproximadas: ${paginas}.
${P.observaciones ? `Observaciones: ${P.observaciones}\n` : ''}
${tem ? `Temario oficial del DCP (con códigos):\n${TM.texto(tem)}` : `DCP de la materia (texto oficial):\n${dcp || '(no se encontró el DCP: guiate por el nombre de la materia y los archivos)'}`}
${fuentes ? `\nArchivos de apoyo:\n${fuentes}` : ''}`;
  ctx.paso('Proponer el índice');
  const ind = await ctx.ia([{ role: 'system', content: CONTRATO + ctx.extra }, { role: 'user', content: tem
    ? `${base}\n\nProponé el índice de un cuadernillo de ${nCap} capítulos que cubra TODOS los temas del temario, en un orden que tenga sentido para enseñar. Cada capítulo dice qué códigos del temario cubre (cada código en un solo capítulo). Devolvé {"titulo":"atractivo y corto","subtitulo":"...","capitulos":[{"titulo":"...","intro":"dos oraciones","temas":["..."],"codigos":["1.1","1.2"]}]}.`
    : `${base}\n\nProponé el índice de un cuadernillo de ${nCap} capítulos. Devolvé {"titulo":"atractivo y corto","subtitulo":"...","capitulos":[{"titulo":"...","intro":"dos oraciones","temas":["..."]}],"dcp":["Eje: ..."]}.` }], { maxTokens: 2500 });
  const caps = (Array.isArray(ind.capitulos) ? ind.capitulos : []).slice(0, 8);
  if (!caps.length) throw new Parar('La IA no propuso un índice.');
  // Ningún tema del temario queda afuera: los que la IA no ubicó van al capítulo de su eje.
  const { asign, sueltos } = tem ? TM.repartir(tem, caps) : { asign: caps.map(() => []), sueltos: [] };
  const porCod = new Map(listaTem.map(x => [x.codigo, x]));

  // Material de cada capítulo: imágenes y capturas del banco, y fragmentos de la base de conocimiento,
  // buscados con el título y los temas de ESE capítulo (antes era una sola búsqueda para toda la materia).
  ctx.paso('Buscar material para cada capítulo');
  const material = [], usadas = new Set();
  let nImg = 0, nCapt = 0, nFrag = 0, nEj = 0, nProfe = 0;
  for (let i = 0; i < caps.length; i++) {
    const temasCap = asign[i].map(c => porCod.get(c).texto);
    const consulta = t([caps[i].titulo, ...(caps[i].temas || []), ...temasCap].join(' '), 400);
    const mat = await materialCapitulo(ctx, tr.destino.school, consulta, usadas, P.materialDocente ? tr.destino.planMateria : '');
    nImg += mat.imagenes; nCapt += mat.capturas; nFrag += mat.fragmentos; nEj += mat.nEjercicios; nProfe += mat.delProfe;
    material.push(mat);
  }
  const pl = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  const resumenMat = `${P.materialDocente ? `${pl(nProfe, 'recorte', 'recortes')} del material del profe, ` : ''}${pl(nImg, 'imagen', 'imágenes')}, ${pl(nCapt, 'captura', 'capturas')}, ${pl(nEj, 'ejercicio', 'ejercicios')} de los libros y ${pl(nFrag, 'fragmento', 'fragmentos')} de la base`;
  const pasoMat = tr.pasos.find(x => x.texto === 'Buscar material para cada capítulo');
  if (pasoMat) { pasoMat.texto = `Buscar material para cada capítulo: ${resumenMat}`; tr.markModified('pasos'); }
  tr.resultado.material = material.map((x, i) => ({ capitulo: i + 1, imagenes: x.imagenes, capturas: x.capturas, ejercicios: x.nEjercicios, fragmentos: x.fragmentos, delProfe: x.delProfe }));

  // Notas de actualidad (C2): búsquedas con los temas, solo sitios de confianza, hasta 3 notas.
  let nNotas = 0;
  if (P.notas) {
    ctx.paso('Buscar notas de actualidad');
    const elegidas = await notasDeActualidad(ctx, m, caps, asign.map(a => a.map(c => porCod.get(c).texto)));
    for (const e of elegidas) { material[e.capitulo].notas.push(e); nNotas++; }
    const pn = tr.pasos.find(x => x.texto === 'Buscar notas de actualidad');
    if (pn) { pn.texto = `Buscar notas de actualidad: ${pl(elegidas.candidatas || 0, 'encontrada', 'encontradas')}, ${nNotas ? pl(nNotas, 'elegida', 'elegidas') : 'ninguna sirvió'}${elegidas.descartes ? ` (descartadas: ${elegidas.descartes})` : ''}`; tr.markModified('pasos'); }
  }
  const pasosCap = caps.map((c, i) => `Capítulo ${i + 1} · ${t(c.titulo, 60)}`);
  ctx.agregarPasos([...pasosCap, 'Cierre: autoevaluación, glosario y mapa']);
  const capitulos = [];
  for (let i = 0; i < caps.length; i++) {
    ctx.check();
    ctx.paso(pasosCap[i]);
    const temasCap = asign[i].map(c => `${c} ${porCod.get(c).texto}`);
    const r = await ctx.ia([{ role: 'system', content: CONTRATO + ctx.extra }, { role: 'user', content: `${base}\n\nÍndice: ${caps.map((c, k) => `${k + 1}. ${c.titulo}`).join(' / ')}.
${temasCap.length ? `Temas del DCP que TIENE que cubrir este capítulo (todos, con ejemplos y actividad):\n${temasCap.map(x => '- ' + x).join('\n')}\n` : ''}${material[i].profe ? `MATERIAL QUE DIO EL PROFE DE LA MATERIA para estos temas: usalo PRIMERO (es lo que los chicos ya vieron en clase). Las figuras y ejercicios recortados mostralos con {tipo:"recorte", banco:"ID"}; los ejercicios transcriptos podés usarlos en la actividad:\n${material[i].profe}\n` : ''}${material[i].notas.length ? `NOTA DE ACTUALIDAD para este capítulo: ponela donde encaje con {tipo:"noticia", nota:"ID", pregunta:"…"} (la pregunta propuesta podés mejorarla):\n${material[i].notas.map(n => `NOTA ${n.id}: «${n.titulo}» (${n.sitio}, ${n.fecha}) — ${n.bajada}. Pregunta propuesta: ${n.pregunta}`).join('\n')}\n` : ''}${material[i].lista ? `Imágenes y capturas del banco que vienen al caso (ID: título [etiquetas]) — usá las que correspondan con {tipo:"imagen", banco:"ID"}:\n${material[i].lista}\n` : ''}${material[i].texto ? `\nMaterial de la base de conocimiento de la escuela para este capítulo (usalo como fuente, sin copiar textual):\n${material[i].texto}\n` : ''}${material[i].ejercicios ? `\nEjercicios de los libros sobre estos temas (podés usarlos en la actividad, tal cual o adaptados, con el mismo formato):\n${material[i].ejercicios}\n` : ''}
Escribí el capítulo ${i + 1}: «${caps[i].titulo}» (temas: ${(caps[i].temas || []).join(', ')}), unas ${Math.round(paginas / caps.length)} páginas. Devolvé {"bloques":[...]}.` }]);
    const bloques = (Array.isArray(r.bloques) ? r.bloques : []).map(b => (b && b.tipo === 'imagen' && b.banco ? { ...b, banco: String(b.banco) } : b));
    // Si la IA no puso la nota elegida para este capítulo, va igual antes de la actividad.
    for (const n of material[i].notas) if (!bloques.some(b => b && b.tipo === 'noticia' && String(b.nota) === n.id)) {
      const k = bloques.findIndex(b => b && b.tipo === 'actividad');
      bloques.splice(k < 0 ? bloques.length : k, 0, { tipo: 'noticia', nota: n.id, pregunta: n.pregunta });
    }
    capitulos.push({ titulo: caps[i].titulo, intro: caps[i].intro || '', bloques: await conImagenesDelBanco(ctx, bloques) });
    ctx.avance(Math.round((i + 1) / (caps.length + 1) * 90));
  }
  ctx.paso('Cierre: autoevaluación, glosario y mapa');
  const ci = await ctx.ia([{ role: 'system', content: CONTRATO + ctx.extra }, { role: 'user', content: `Cuadernillo «${ind.titulo}» de ${m.nombre}. Capítulos: ${caps.map(c => c.titulo).join(' / ')}.\nDevolvé {"autoevaluacion":["Puedo ..." (6 a 8)],"glosario":[["término","definición"] (10 a 14)],"mapa":{"centro":"...","ramas":[{"nombre":"...","hijos":["...","...","..."]}] (4 ramas)}}.` }], { maxTokens: 2500 });
  if (tem) ind.dcp = tem.ejes.map(e => `Eje ${e.codigo}: ${e.nombre}`);
  const piezas = S.normalizar({ materia: m.nombre, curso: `${m.anio}.° año`, sector: sector.nombre, titulo: ind.titulo, subtitulo: ind.subtitulo, dcp: ind.dcp,
    portada: { ilustracion: P.portada || '' }, capitulos, cierre: ci });
  const c = await ctx.modelos.Cuadernillo.create({ school: tr.destino.school, course: null, owner: null, estado: 'revision', materiaClave: m.nombre, planMateria: m.id,
    titulo: piezas.titulo, plantilla: ['revista', 'simple', 'tecnica'].includes(P.plantilla) ? P.plantilla : 'revista', piezas, importadoPor: tr.lanzadoPor,
    temario: tem ? { hash: tem.hash, firma: TM.firma(tem), mapa: asign } : null });
  await V.registrar(c, { user: tr.lanzadoPor, origen: 'armador', resumen: `Armado por el Armador IA (${piezas.capitulos.length} capítulos)` });
  tr.resultado.cuadernillo = c._id;
  tr.resultado.texto = `Borrador «${piezas.titulo}»: ${piezas.capitulos.length} capítulos${nNotas ? `, ${pl(nNotas, 'nota de actualidad', 'notas de actualidad')}` : ''}${tem ? `, con los ${listaTem.length} temas del DCP repartidos${sueltos.length ? ` (${sueltos.length === 1 ? '1 lo ubicó' : sueltos.length + ' los ubicó'} el sistema)` : ''}` : ''}; usó ${resumenMat}. Revisalo y pasalo a la biblioteca.`;
}

// ── Notas de actualidad (specs/cuadernillo-fuentes.spec.md, C2) ──────────────────────────────
// 1) la IA propone búsquedas con los temas; 2) se buscan por RSS solo en sitios de confianza; 3) se lee
// cada candidata (robots.txt, sin muro de pago, ≤ 12 meses, solo título/bajada/primer párrafo); 4) la IA
// elige hasta 3 y propone la pregunta «Para pensar». Devuelve [{ id, capitulo, titulo, … , pregunta }].
async function notasDeActualidad(ctx, m, caps, temasPorCap) {
  const NW = require('./notasWeb');
  const NotaWeb = ctx.modelos.NotaWeb || require('../../models/NotaWeb');
  const sitios = (await NW.sitios(ctx.modelos.NotaSitio || require('../../models/NotaSitio'))).filter(s => s.activo !== false);
  if (!sitios.length) return [];
  const fetcher = ctx.fetch || fetch;
  const indice = caps.map((c, i) => `${i + 1}. ${c.titulo}: ${[...(c.temas || []), ...(temasPorCap[i] || [])].slice(0, 6).join(', ')}`).join('\n');
  const b = await ctx.iaSuave([{ role: 'user', content: `Cuadernillo de ${m.nombre} (${m.anio}.° año, escuela técnica de Mendoza). Índice:\n${indice}\n\nProponé hasta 4 búsquedas cortas (2 a 4 palabras, en castellano) para encontrar noticias ACTUALES de Argentina que conecten esos temas con la realidad (obras, ciencia, tecnología, datos, Mendoza). Cada una dice a qué capítulo sirve. Respondé SOLO JSON: {"busquedas":[{"capitulo":1,"q":"..."}]}` }], { maxTokens: 600 });
  const busq = (Array.isArray(b && b.busquedas) ? b.busquedas : []).map(x => ({ cap: Math.min(caps.length, Math.max(1, Number(x.capitulo) || 1)) - 1, q: t(x.q, 80) })).filter(x => x.q).slice(0, 4);
  const cand = [], vistos = new Set();
  for (const x of busq) {
    ctx.check();
    for (const c of await NW.buscar(x.q, sitios, { fetcher, max: 5 }).catch(() => [])) if (!vistos.has(c.url)) { vistos.add(c.url); cand.push({ ...c, cap: x.cap }); }
  }
  const leidas = [], motivos = {};
  for (const c of cand.slice(0, 10)) {
    ctx.check();
    const ya = await NotaWeb.findOne({ url: c.url }).lean();
    if (ya) { if (ya.estado === 'ok') leidas.push({ ...ya, cap: c.cap }); else motivos.quitada = (motivos.quitada || 0) + 1; continue; }
    const r = await NW.leer(c, sitios, { fetcher }).catch(() => ({ motivo: 'no se pudo abrir' }));
    if (r.nota) leidas.push({ ...r.nota, cap: c.cap }); else motivos[r.motivo] = (motivos[r.motivo] || 0) + 1;
  }
  const descartes = Object.entries(motivos).map(([k, v]) => `${v} ${k}`).join(', ');
  if (!leidas.length) return Object.assign([], { descartes, candidatas: cand.length });
  const e = await ctx.iaSuave([{ role: 'user', content: `Cuadernillo de ${m.nombre}. Índice:\n${indice}\n\nNotas encontradas:\n${leidas.map((n, k) => `${k + 1}. «${n.titulo}» (${n.sitioNombre || n.sitio}, ${new Date(n.fecha).toISOString().slice(0, 10)}): ${n.bajada} ${t(n.parrafo, 300)}`).join('\n')}\n\nElegí hasta 3 que sirvan DE VERDAD para enseñar algún capítulo (no fuerces: si ninguna sirve, devolvé una lista vacía), y para cada una escribí una pregunta «Para pensar» que la conecte con el tema. Respondé SOLO JSON: {"notas":[{"n":1,"capitulo":1,"pregunta":"..."}]}` }], { maxTokens: 800 });
  const out = Object.assign([], { descartes, candidatas: cand.length }), usadas = new Set();
  for (const x of (Array.isArray(e && e.notas) ? e.notas : []).slice(0, 3)) {
    const n = leidas[(Number(x.n) || 0) - 1];
    if (!n || usadas.has(n.url)) continue;
    usadas.add(n.url);
    let doc = n._id ? n : null;
    if (!doc) {
      let imagen = '';
      if (n.imagen) {   // solo sitios abiertos (NW.leer ya lo filtró)
        const buf = await NW.traerFoto(n.imagen, { fetcher });
        let g = buf ? await guardarImagen(ctx, buf, { tipo: 'subida', titulo: t(n.titulo, 120), descripcion: `Foto de ${n.sitioNombre} (${n.url})`, tags: ['actualidad', n.sitio], fuente: null }).catch(() => null) : null;
        if (g) await ctx.modelos.BancoImagen.updateOne({ _id: g._id }, { $set: { origen: 'web', planMateria: m.id, autor: n.sitioNombre } });
        // La misma foto ya estaba en el banco (otra nota del mismo sitio): se reutiliza.
        else if (buf) g = await ctx.modelos.BancoImagen.findOne({ hash: crypto.createHash('sha1').update(buf).digest('hex') }).select('url').lean();
        if (g) imagen = g.url;
      }
      doc = await NotaWeb.findOneAndUpdate({ url: n.url }, { $setOnInsert: { ...n, cap: undefined, imagen, temas: (caps[n.cap].temas || []).slice(0, 6).map(x => t(x, 60)), planMateria: m.id, trabajo: ctx.trabajo._id, creadoPor: ctx.trabajo.lanzadoPor } }, { upsert: true, new: true }).lean();
      if (doc.estado !== 'ok') continue;
    }
    const cap = Number(x.capitulo) >= 1 && Number(x.capitulo) <= caps.length ? Number(x.capitulo) - 1 : n.cap;
    out.push({ id: String(doc._id), capitulo: cap, titulo: doc.titulo, bajada: t(doc.bajada, 240), sitio: doc.sitioNombre || doc.sitio, fecha: doc.fecha ? new Date(doc.fecha).toISOString().slice(0, 10) : '', pregunta: t(x.pregunta, 400) });
  }
  return out;
}

// Material para un capítulo: imágenes y capturas del banco que coinciden con sus temas (sin repetir las
// de capítulos anteriores) y fragmentos de la base de conocimiento de la escuela (specs/base-conocimiento).
async function materialCapitulo(ctx, school, consulta, usadas, planMateria = '') {
  const out = { lista: '', texto: '', ejercicios: '', profe: '', notas: [], imagenes: 0, capturas: 0, fragmentos: 0, nEjercicios: 0, delProfe: 0 };
  // Primero, el material del profe de ESTA materia (specs/cuadernillo-fuentes.spec.md): recortes y ejercicios.
  if (planMateria) {
    const filtro = { origen: 'docente', planMateria };
    const [rec, ejsP] = await Promise.all([
      ctx.modelos.BancoImagen.find({ ...filtro, $text: { $search: consulta }, _id: { $nin: [...usadas] } }, { score: { $meta: 'textScore' } })
        .select('titulo tags autor fuente').sort({ score: { $meta: 'textScore' } }).limit(3).lean().catch(() => []),
      ctx.modelos.BancoEjercicio.find({ ...filtro, $text: { $search: consulta } }, { score: { $meta: 'textScore' } }).select('ejercicio tema fuente autor')
        .sort({ score: { $meta: 'textScore' } }).limit(3).lean().catch(() => []),
    ]);
    // Si el texto no coincide, igual es material de ESTA materia: se ofrece lo que todavía no se usó.
    if (!rec.length) rec.push(...await ctx.modelos.BancoImagen.find({ ...filtro, _id: { $nin: [...usadas] } }).select('titulo tags autor fuente').sort({ createdAt: 1 }).limit(2).lean().catch(() => []));
    if (!ejsP.length) ejsP.push(...await ctx.modelos.BancoEjercicio.find(filtro).select('ejercicio tema fuente autor').sort({ createdAt: 1 }).limit(2).lean().catch(() => []));
    rec.forEach(i => usadas.add(i._id));
    out.delProfe = rec.length + ejsP.length;
    out.profe = [
      ...rec.map(i => `${i._id}: DEL MATERIAL DEL PROFE ${i.autor || ''} — ${i.titulo} («${i.fuente.nombre}», p. ${i.fuente.pagina}) [${(i.tags || []).join(', ')}]`),
      ...ejsP.map(e => `- Ejercicio del profe (de «${e.fuente.nombre}», p. ${e.fuente.pagina}): ${JSON.stringify({ tipo: e.ejercicio.tipo, consigna: e.ejercicio.consigna, items: e.ejercicio.items }).slice(0, 1200)}`),
    ].join('\n');
  }
  // Ejercicios que trajeron los libros (banco de ejercicios) sobre los temas del capítulo.
  // El material de un profe solo entra por su materia (arriba), nunca como «libro» de otra.
  const ejs = await ctx.modelos.BancoEjercicio.find({ $text: { $search: consulta }, origen: { $ne: 'docente' } }, { score: { $meta: 'textScore' } }).select('ejercicio tema fuente')
    .sort({ score: { $meta: 'textScore' } }).limit(4).lean().catch(() => []);
  out.nEjercicios = ejs.length;
  out.ejercicios = ejs.map(e => `- ${e.tema || e.ejercicio.tipo} (de «${e.fuente.nombre}», p. ${e.fuente.pagina}): ${JSON.stringify({ tipo: e.ejercicio.tipo, consigna: e.ejercicio.consigna, items: e.ejercicio.items }).slice(0, 1200)}`).join('\n');
  const imgs = await ctx.modelos.BancoImagen.find({ $text: { $search: consulta }, origen: { $ne: 'docente' }, _id: { $nin: [...usadas] } }, { score: { $meta: 'textScore' } })
    .select('titulo tags tipo').sort({ score: { $meta: 'textScore' } }).limit(8).lean().catch(() => []);
  imgs.forEach(i => { usadas.add(i._id); if (i.tipo === 'captura') out.capturas++; else out.imagenes++; });
  out.lista = imgs.map(i => `${i._id}: ${i.tipo === 'captura' ? '[captura] ' : ''}${i.titulo} [${(i.tags || []).join(', ')}]`).join('\n');
  if (school) {
    try {
      const BB = require('../base/buscar');
      const r = (await BB.buscar({ q: consulta.slice(0, 200), school, user: school, filtro: 'escuela', limite: 5, fetchImpl: ctx.fetchImpl })).filter(f => f.origen !== 'cuadernillo');
      out.fragmentos = r.length;
      out.texto = r.map(f => `### ${f.nombre}${f.pagina ? `, p. ${f.pagina}` : ''}\n${f.texto.slice(0, 1500)}`).join('\n\n').slice(0, 7000);
    } catch (e) { /* sin base: sigue sin fragmentos */ }
  }
  return out;
}

// {tipo:'imagen', banco:'<id>'} → bloque imagen con la URL del banco (si el id existe).
// {tipo:'recorte', banco:'<id>'} → bloque recorte (solo con material del profe), con la cita armada acá.
async function conImagenesDelBanco(ctx, bloques) {
  const ids = bloques.filter(b => b && (b.tipo === 'imagen' || b.tipo === 'recorte') && /^[0-9a-f]{24}$/.test(String(b.banco || ''))).map(b => b.banco);
  const docs = ids.length ? await ctx.modelos.BancoImagen.find({ _id: { $in: ids } }).select('url ancho alto titulo origen autor fuente').lean() : [];
  const por = new Map(docs.map(d => [String(d._id), d]));
  const idsN = bloques.filter(b => b && b.tipo === 'noticia' && /^[0-9a-f]{24}$/.test(String(b.nota || ''))).map(b => String(b.nota));
  const notas = idsN.length && ctx.modelos.NotaWeb ? await ctx.modelos.NotaWeb.find({ _id: { $in: idsN }, estado: 'ok' }).lean() : [];
  const porN = new Map(notas.map(n => [String(n._id), n]));
  return bloques.map(b => {
    if (b && b.tipo === 'noticia') {
      // Lo citado sale SIEMPRE de la nota guardada (nunca de lo que escriba la IA).
      const n = porN.get(String(b.nota || ''));
      if (!n) return null;
      return { tipo: 'noticia', nota: String(n._id), url: n.url, sitio: n.sitioNombre || n.sitio, titulo: n.titulo, bajada: n.bajada, parrafo: n.parrafo,
        fecha: n.fecha ? n.fecha.toISOString().slice(0, 10) : '', imagen: n.imagen, pregunta: t(b.pregunta, 400) };
    }
    if (b && b.tipo === 'recorte') {
      const d = por.get(String(b.banco || ''));
      if (!d) return null;
      if (d.origen !== 'docente') return { tipo: 'imagen', url: d.url, ancho: d.ancho, alto: d.alto, epigrafe: b.epigrafe || d.titulo, tamano: 'M' };
      const cita = [d.fuente && d.fuente.nombre, d.autor ? `Prof. ${d.autor}` : '', d.fuente && d.fuente.pagina ? `pág. ${d.fuente.pagina}` : ''].filter(Boolean).join(' · ');
      return { tipo: 'recorte', url: d.url, ancho: d.ancho, alto: d.alto, titulo: t(b.titulo, 80) || 'Del material de tu profe', consigna: t(b.consigna || b.texto, 600), cita };
    }
    if (!b || b.tipo !== 'imagen') return b;
    const d = por.get(String(b.banco || ''));
    return d ? { tipo: 'imagen', url: d.url, ancho: d.ancho, alto: d.alto, epigrafe: b.epigrafe || d.titulo, tamano: 'M' } : null;
  }).filter(Boolean);
}

// ── 4. Ejercicios desde un documento ───────────────────────────────────────────────────────────
// Sin cuadernillo de destino: se SACAN los ejercicios que trae el libro y van al banco de ejercicios.
const SIS_EJ_LIBRO = `${CI.SISTEMA}
Ahora tu trabajo es otro: te paso un fragmento de un libro y tenés que TRANSCRIBIR los ejercicios, problemas y actividades
que el libro ya trae (no inventes ejercicios nuevos), pasándolos a uno de esos tipos. Si el libro no da la respuesta,
resolvelo vos con cuidado. Para cada uno agregá "tema" (corto), "etiquetas" (2 a 5, en minúscula) y "pagina" (la del
fragmento donde aparece, según las marcas «[Página N]»). Si un problema depende de una figura que no podés describir, salteálo.
Respondé SOLO JSON: {"ejercicios":[{"tipo":"...","consigna":"...","items":[...],"tema":"...","etiquetas":["..."],"pagina":N}]}`;
async function ejerciciosDeLibro(ctx) {
  const tr = ctx.trabajo, P = tr.parametros || {};
  const max = Number(P.cantidad) === 0 ? Infinity : Math.min(Math.max(Number(P.cantidad) || 40, 1), 500);
  const PASO = 8;
  let guardados = 0, repetidos = 0;
  const problemas = [];
  for (const f of ctx.fuentes) {
    if (guardados >= max) break;
    ctx.paso(`Buscar ejercicios en «${f.doc.nombre}»`);
    try {
      const desde = f.desde || 1, hasta = f.doc.tipo === 'pdf' ? (f.hasta || f.doc.paginas || desde) : desde;
      for (let p = desde; p <= hasta && guardados < max; p += PASO) {
        ctx.check();
        let tx = '';
        try {
          if (f.doc.tipo === 'pdf') { const fin = Math.min(hasta, p + PASO - 1); for (let n = p; n <= fin; n++) tx += `\n[Página ${n}]\n` + await PDF.texto(rutaDe(f.doc.url), n, n); }
          else tx = await textoFuentes({ fuentes: [f] }, 40000);
        } catch (e) { problemas.push(`«${f.doc.nombre}»: no se pudo leer el texto de las págs. ${p}–${Math.min(hasta, p + PASO - 1)}`); continue; }
        if (tx.replace(/\[Página \d+\]|\s/g, '').length < (f.doc.origen && f.doc.origen.url ? 60 : 200)) continue;   // página de imágenes o en blanco (un TP del profe puede ser corto)
        const r = await ctx.iaSuave([{ role: 'system', content: SIS_EJ_LIBRO + ctx.extra }, { role: 'user', content: `Libro: «${f.doc.nombre}».\n${tx.slice(0, 30000)}` }]);
        for (const e of (Array.isArray(r.ejercicios) ? r.ejercicios : [])) {
          if (guardados >= max) break;
          const ej = S.normalizarEjercicio(e);
          if (!ej) continue;
          const plano = [ej.consigna, ...ej.items.map(i => JSON.stringify(i))].join(' ');
          const hash = crypto.createHash('sha1').update(ej.tipo + plano).digest('hex');
          if (await ctx.modelos.BancoEjercicio.exists({ hash })) { repetidos++; continue; }
          await ctx.modelos.BancoEjercicio.create({ tipo: ej.tipo, ejercicio: ej, tema: t(e.tema, 140), tags: (Array.isArray(e.etiquetas) ? e.etiquetas : []).map(x => t(x, 40).toLowerCase()).filter(Boolean).slice(0, 6),
            texto: t(plano.replace(/[{}"[\]]/g, ' '), 3000), fuente: { id: f.doc._id, nombre: f.doc.nombre, pagina: Number(e.pagina) || p }, trabajo: tr._id, hash, ...origenDe(f.doc) });
          guardados++;
        }
        ctx.avance(Math.min(95, Math.round((Math.min(hasta, p + PASO - 1) - desde + 1) / (hasta - desde + 1) * 100)));
        if (f.doc.tipo !== 'pdf') break;
      }
    } catch (e) {
      if (e instanceof Parar || ctx.trabajo._cancelar || (e && e.constructor && e.constructor.name === 'Tope')) throw e;
      problemas.push(`«${f.doc.nombre}»: ${String(e.message || e).slice(0, 140)} (se siguió con el resto)`);
    }
  }
  tr.resultado.texto = `${guardados} ${guardados === 1 ? 'ejercicio guardado' : 'ejercicios guardados'} en el banco${repetidos ? ` (${repetidos} ya ${repetidos === 1 ? 'estaba' : 'estaban'})` : ''}.${problemas.length ? ' ' + problemas.join('. ') + '.' : ''}`;
}

async function ejercicios(ctx) {
  const tr = ctx.trabajo, P = tr.parametros || {};
  if (!tr.destino || !tr.destino.cuadernillo) return ejerciciosDeLibro(ctx);
  const c = await ctx.modelos.Cuadernillo.findById(tr.destino.cuadernillo);
  if (!c) throw new Parar('Elegí el cuadernillo de destino.');
  ctx.paso('Leer los documentos');
  const fuentes = await textoFuentes(ctx, 30000);
  if (!fuentes.trim()) throw new Parar('No se pudo leer el texto de los archivos elegidos.');
  const tipos = (Array.isArray(P.tipos) && P.tipos.length ? P.tipos : ['vf', 'multiple', 'completar', 'desarrollo']).filter(x => S.TIPOS_EJ[x]);
  const total = Number(P.cantidad) === 0 ? 40 * 6 : Math.min(Math.max(Number(P.cantidad) || 12, 2), 40);   // 0 = todo lo que se pueda
  const C = JSON.parse(JSON.stringify(c.piezas));
  const caps = P.capitulo != null && C.capitulos[P.capitulo] ? [Number(P.capitulo)] : C.capitulos.map((_, i) => i);
  const porCap = Math.max(1, Math.round(total / caps.length));
  ctx.agregarPasos(caps.map(i => `Ejercicios para el capítulo ${i + 1}`));
  const nombre = ctx.fuentes.map(f => f.doc.nombre).join(', ').slice(0, 80);
  let n = 0;
  for (const i of caps) {
    ctx.check();
    ctx.paso(`Ejercicios para el capítulo ${i + 1}`);
    const cap = C.capitulos[i];
    const resumen = cap.bloques.map(b => [b.texto, b.termino, b.titulo].filter(Boolean).join(' ')).join(' ').slice(0, 2500);
    const r = await ctx.ia([{ role: 'system', content: CI.SISTEMA + ctx.extra }, { role: 'user', content: `Cuadernillo «${C.titulo}» de ${C.materia}. Capítulo ${i + 1}: «${cap.titulo}».\nDe qué trata: ${resumen}\n\nDocumento de base:\n${fuentes}\n\nArmá ${porCap} ítems en total, repartidos en ejercicios de estos tipos: ${tipos.join(', ')}. Basate en el documento pero sin copiarlo textual, y solo sobre lo que corresponde a este capítulo. Devolvé {"ejercicios":[{"tipo":"...","items":[...]}]}.` }]);
    const ejs = (Array.isArray(r.ejercicios) ? r.ejercicios : []).map(e => S.normalizarEjercicio(e)).filter(e => e && tipos.includes(e.tipo));
    if (ejs.length) { cap.bloques.push(S.normalizarBloque({ tipo: 'actividad', titulo: `Más práctica · a partir de «${nombre}»`, ejercicios: ejs })); n += ejs.reduce((a, e) => a + e.items.length, 0); }
  }
  if (!n) throw new Parar('La IA no armó ejercicios válidos.');
  await ctx.modelos.CuadernilloVersion.create({ cuadernillo: c._id, piezas: c.piezas, accion: 'armador:ejercicios', user: tr.lanzadoPor });
  await V.asegurarInicial(c, tr.lanzadoPor);
  c.piezas = C; c.markModified('piezas'); c.version += 1; await c.save();
  await V.registrar(c, { user: tr.lanzadoPor, origen: 'documento', resumen: `+${n} ítems de ejercicio desde «${nombre}»` });
  tr.resultado.cuadernillo = c._id;
  tr.resultado.texto = `Se agregaron ${n} ítems de ejercicio a «${c.titulo}» (se puede deshacer desde el editor).`;
}

// ── 5. Control contra el DCP ───────────────────────────────────────────────────────────────────
async function controlDcp(ctx) {
  const tr = ctx.trabajo;
  const c = await ctx.modelos.Cuadernillo.findById(tr.destino.cuadernillo).lean();
  if (!c) throw new Parar('Elegí el cuadernillo.');
  const planMateria = c.planMateria || tr.destino.planMateria;
  ctx.agregarPasos(['Temario del DCP', 'Comparar con el cuadernillo']);
  ctx.paso('Temario del DCP');
  // Se mide contra el temario guardado (la misma lista siempre: el porcentaje es comparable entre
  // corridas). Sin temario (no hay DCP en PDF), como antes: con el texto del DCP.
  const tem = await TM.obtener(ctx, planMateria, c.school);
  const dcp = tem ? '' : await textoDcp(ctx, planMateria, c.school);
  if (!tem && !dcp) throw new Parar('No se encontró el DCP de la materia (subilo en «Diseño curricular» y asigná la materia del plan al cuadernillo).');
  ctx.paso('Comparar con el cuadernillo');
  const porCap = Math.max(1800, Math.floor(30000 / Math.max(1, c.piezas.capitulos.length)));
  const resumen = c.piezas.capitulos.map((cap, i) => `Capítulo ${i + 1}: ${cap.titulo}. ${cap.bloques.map(b => [b.titulo, b.termino, b.texto, b.expresion, ...(Array.isArray(b.items) ? b.items.map(x => typeof x === 'string' ? x : [x.termino, x.texto].filter(Boolean).join(' ')) : [])].filter(Boolean).join(' ')).join(' ').slice(0, porCap)}`).join('\n');
  let items;
  if (tem) {
    const lista = TM.temas(tem);
    const mapa = c.temario && Array.isArray(c.temario.mapa) ? c.temario.mapa : null;
    const plan = mapa ? `\nSegún el índice, cada capítulo debía cubrir: ${mapa.map((l, i) => `cap. ${i + 1}: ${l.join(', ') || '—'}`).join(' · ')}.` : '';
    const r = await ctx.ia([{ role: 'system', content: 'Sos un asesor pedagógico de escuelas técnicas de Mendoza. Respondé SOLO JSON.' + ctx.extra },
      { role: 'user', content: `Temario oficial del DCP (con códigos):\n${TM.texto(tem)}${plan}\n\nCuadernillo «${c.titulo}»:\n${resumen}\n\nPara CADA código del temario decí si el cuadernillo lo cubre (cubierto = se explica y se practica; parcial = se menciona o le falta práctica; falta = no está). Devolvé {"items":[{"codigo":"1.1","estado":"cubierto|parcial|falta","donde":"capítulo o explicación corta"}],"sugerencias":["..."]}.` }], { maxTokens: 6000 });
    const resp = new Map((Array.isArray(r.items) ? r.items : []).map(x => [String(x && x.codigo).trim(), x]));
    items = lista.map(x => { const y = resp.get(x.codigo) || {}; return { codigo: x.codigo, eje: t(x.eje, 160), aprendizaje: t(x.texto, 300), estado: ['cubierto', 'parcial', 'falta'].includes(y.estado) ? y.estado : 'falta', donde: t(y.donde, 200) }; });
    r.items = items; var sugerencias = r.sugerencias;
  } else {
    const r = await ctx.ia([{ role: 'system', content: 'Sos un asesor pedagógico de escuelas técnicas de Mendoza. Respondé SOLO JSON.' + ctx.extra },
      { role: 'user', content: `DCP de la materia:\n${dcp.slice(0, 12000)}\n\nCuadernillo «${c.titulo}»:\n${resumen}\n\nPara cada aprendizaje específico del DCP decí si el cuadernillo lo cubre. Devolvé {"items":[{"eje":"...","aprendizaje":"...","estado":"cubierto|parcial|falta","donde":"capítulo o explicación corta"}],"porcentaje":0-100,"sugerencias":["..."]}.` }], { maxTokens: 4000 });
    items = (Array.isArray(r.items) ? r.items : []).map(x => ({ eje: t(x.eje, 160), aprendizaje: t(x.aprendizaje, 300), estado: ['cubierto', 'parcial', 'falta'].includes(x.estado) ? x.estado : 'falta', donde: t(x.donde, 200) })).filter(x => x.aprendizaje).slice(0, 60);
    var sugerencias = r.sugerencias;
  }
  if (!items.length) throw new Parar('La IA no devolvió el control.');
  const pct = Math.round(items.reduce((a, x) => a + (x.estado === 'cubierto' ? 1 : x.estado === 'parcial' ? 0.5 : 0), 0) / items.length * 100);
  tr.resultado.informe = { items, porcentaje: pct, sugerencias: (Array.isArray(sugerencias) ? sugerencias : []).map(s => t(s, 300)).slice(0, 10), temarioFirma: tem ? TM.firma(tem) : null };
  await ctx.modelos.Cuadernillo.updateOne({ _id: c._id }, { $set: { controlDcp: { ...tr.resultado.informe, fecha: new Date() } } });
  tr.resultado.cuadernillo = c._id;
  tr.resultado.texto = `Cubre el ${pct} % de los aprendizajes del DCP.`;
}

// ── 5b. Completar lo que falta según el último control contra el DCP (lo usa el piloto) ─────────
async function completar(ctx) {
  const tr = ctx.trabajo;
  const c = await ctx.modelos.Cuadernillo.findById(tr.destino.cuadernillo);
  if (!c) throw new Parar('El cuadernillo ya no existe.');
  const falta = ((c.controlDcp && c.controlDcp.items) || []).filter(x => x.estado !== 'cubierto').slice(0, 16);
  if (!falta.length) { tr.resultado.cuadernillo = c._id; tr.resultado.texto = 'No había nada para completar.'; return; }
  ctx.paso('Leer el cuadernillo y lo que falta');
  const C = JSON.parse(JSON.stringify(c.piezas));
  const indice = C.capitulos.map((cap, i) => `${i + 1}. ${cap.titulo}`).join(' / ');
  const imgs = await ctx.modelos.BancoImagen.find({ $text: { $search: C.materia || c.titulo } }).select('titulo tags').limit(15).lean().catch(() => []);
  ctx.paso('Escribir lo que falta');
  const r = await ctx.ia([{ role: 'system', content: CONTRATO + ctx.extra }, { role: 'user', content: `Cuadernillo «${C.titulo}» de ${C.materia}. Índice: ${indice}.
Estos aprendizajes del DCP no están (o están a medias):\n${falta.map(x => `- ${x.codigo ? x.codigo + ' ' : ''}${x.aprendizaje}${x.estado === 'parcial' ? ' (a medias' + (x.donde ? ': ' + x.donde : '') + ')' : ''}`).join('\n')}
${imgs.length ? `Imágenes del banco que podés usar (ID: título):\n${imgs.map(i => `${i._id}: ${i.titulo}`).join('\n')}\n` : ''}
Para cada uno, escribí explicación, un ejemplo y una actividad, ubicándolos en el capítulo que corresponda (número del índice) o en uno nuevo si no encaja.
Devolvé {"agregados":[{"capitulo":N o null,"tituloNuevo":"si capitulo es null","bloques":[...]}]}.` }]);
  let n = 0;
  for (const a of (Array.isArray(r.agregados) ? r.agregados : []).slice(0, 12)) {
    const bloques = (await conImagenesDelBanco(ctx, Array.isArray(a.bloques) ? a.bloques : [])).map(b => S.normalizarBloque(b)).filter(Boolean);
    if (!bloques.length) continue;
    const i = Number(a.capitulo) - 1;
    if (C.capitulos[i]) C.capitulos[i].bloques.push(...bloques);
    else C.capitulos.push({ titulo: t(a.tituloNuevo, 80) || 'Para completar', intro: '', bloques });
    n += bloques.length;
  }
  if (!n) throw new Parar('La IA no devolvió bloques válidos.');
  const piezas = S.normalizar(C);
  await ctx.modelos.CuadernilloVersion.create({ cuadernillo: c._id, piezas: c.piezas, accion: 'armador:completar', user: tr.lanzadoPor });
  await V.asegurarInicial(c, tr.lanzadoPor);
  c.piezas = piezas; c.markModified('piezas'); c.version += 1; await c.save();
  await V.registrar(c, { user: tr.lanzadoPor, origen: 'dcp', resumen: `Completó ${falta.length} aprendizajes del DCP que faltaban (+${n} bloques)` });
  tr.resultado.cuadernillo = c._id;
  tr.resultado.texto = `Se agregaron ${n} bloques para ${falta.length} aprendizajes que faltaban.`;
}

// ── 6. Libre ──────────────────────────────────────────────────────────────────────────────────
async function libre(ctx) {
  ctx.paso('Leer los archivos');
  const fuentes = await textoFuentes(ctx, 40000);
  ctx.paso('Pedir a la IA');
  const r = await ctx.iaTexto([{ role: 'system', content: 'Sos un asistente para docentes de escuelas técnicas de Mendoza. Escribí en español rioplatense, claro.' + ctx.extra },
    { role: 'user', content: `${ctx.tarea.prompt || 'Resumí estos archivos.'}\n\n${fuentes || '(sin archivos)'}` }]);
  ctx.trabajo.resultado.texto = String(r).slice(0, 60000);
}

// ── Sacar el temario del DCP de una materia (Diseños curriculares → Temarios) ──────────────────
async function temario(ctx) {
  const tr = ctx.trabajo, pm = tr.destino.planMateria;
  if (!PLAN.MATERIAS[pm]) throw new Parar('Elegí la materia del plan.');
  ctx.agregarPasos(['Leer el DCP y sacar el temario']);
  ctx.paso('Leer el DCP y sacar el temario');
  if (!(await textoDcp(ctx, pm, tr.destino.school))) throw new Parar('No se encontró el DCP de la materia en PDF (subilo en «Diseños curriculares»).');
  const tem = await TM.obtener(ctx, pm, tr.destino.school, { forzar: !!(tr.parametros && tr.parametros.forzar) });
  const n = TM.temas(tem).length;
  tr.resultado.texto = `Temario de ${PLAN.nombreConEspecialidad(pm)}: ${tem.ejes.length} ejes y ${n} temas.`;
}

// ── Material del profe: evaluarlo antes de recortarlo (specs/cuadernillo-fuentes.spec.md) ───────
const SIS_EVALUAR = `Sos coordinador pedagógico de una escuela técnica de Mendoza. Te paso un archivo que una o un docente
usó en sus clases (guía, trabajo práctico, evaluación, apunte) y el temario oficial de la materia. Decidí si sirve como
material para el cuadernillo de la materia: tiene que ser legible, de ESTA materia y aportar consignas, ejercicios,
explicaciones o figuras útiles. Indicá con qué códigos del temario se relaciona y su calidad de 1 (mala) a 5 (muy buena).
Respondé SOLO JSON: {"sirve":true,"motivo":"una oración","codigos":["1.1"],"calidad":4,"tieneEjercicios":true,"tieneFiguras":false}`;
async function evaluar(ctx) {
  const MD = require('./materialDocente');
  const Fuente = require('../../models/ArmadorFuente');
  const P = ctx.trabajo.parametros || {};
  const lanzar = [];
  for (const f of ctx.fuentes) {
    ctx.check();
    ctx.paso(`Evaluar «${f.doc.nombre}»`);
    const pm = (f.doc.origen && f.doc.origen.planMateria) || ctx.trabajo.destino.planMateria;
    const m = PLAN.MATERIAS[pm];
    const tem = m ? await TM.obtener(ctx, pm, ctx.trabajo.destino.school || (f.doc.origen && f.doc.origen.school)).catch(() => null) : null;
    let tx = '';
    try { tx = await textoFuentes({ fuentes: [{ ...f, hasta: Math.min(f.hasta || f.doc.paginas || 1, 12) }] }, 14000); } catch (e) { tx = ''; }
    const sinTexto = tx.replace(/^###.*$/m, '').trim().length < 80;
    let r;
    if (sinTexto && ['pdf', 'imagen'].includes(f.doc.tipo)) {
      // Escaneo o foto: la evaluación se hace mirando la primera página.
      let img = null;
      try { img = await sharp(await paginaDe(f, 1, 80)).jpeg({ quality: 70 }).toBuffer(); } catch (e) { img = null; }
      r = img ? await ctx.iaSuave([{ role: 'system', content: SIS_EVALUAR }, { role: 'user', content: [{ type: 'text', text: `Materia: ${m ? m.nombre : pm}.\nTemario:\n${tem ? TM.texto(tem).slice(0, 6000) : '(sin temario)'}\nArchivo: «${f.doc.nombre}» (escaneo o foto, te muestro la primera página).` }, imgMsg(img)] }]) : { sirve: false, motivo: 'No se pudo leer el archivo.' };
    } else {
      r = await ctx.iaSuave([{ role: 'system', content: SIS_EVALUAR }, { role: 'user', content: `Materia: ${m ? m.nombre : pm}.\nTemario:\n${tem ? TM.texto(tem).slice(0, 6000) : '(sin temario)'}\nArchivo: «${f.doc.nombre}»${f.doc.origen && f.doc.origen.actividad ? ` (actividad «${f.doc.origen.actividad}»)` : ''}.\n${tx.slice(0, 14000)}` }], { maxTokens: 1200 });
    }
    const ev = MD.normalizarEvaluacion(r);
    await Fuente.updateOne({ _id: f.doc._id }, { $set: { 'origen.evaluacion': ev } });
    if (ev.estado === 'util') lanzar.push({ doc: f.doc, ev });
  }
  // Lo que sirve se recorta como un libro: capturas (ejercicios y figuras) y, si tiene texto, ejercicios.
  const nuevos = lanzar.length ? await MD.lanzarRecortes(lanzar.map(x => x.doc), { user: ctx.trabajo.lanzadoPor, school: ctx.trabajo.destino.school, planMateria: ctx.trabajo.destino.planMateria, para: P.para }) : [];
  const desc = ctx.fuentes.length - lanzar.length;
  ctx.trabajo.resultado.texto = `${lanzar.length} ${lanzar.length === 1 ? 'archivo sirve' : 'archivos sirven'}${desc ? `, ${desc} ${desc === 1 ? 'descartado' : 'descartados'}` : ''}.${nuevos.length ? ` Se mandaron a recortar (${nuevos.length} ${nuevos.length === 1 ? 'trabajo' : 'trabajos'}).` : ''}`;
}

// ── Ficha de un libro (Libros y archivos): de qué trata, etiquetas y especialidades ─────────────
async function ficha(ctx) {
  // Si falla, la ficha queda con error (y no «Etiquetando…» para siempre).
  try { await fichaCuerpo(ctx); }
  catch (e) { if (ctx.fuentes[0]) await require('../../models/ArmadorFuente').updateOne({ _id: ctx.fuentes[0].doc._id }, { $set: { 'ficha.estado': 'error', 'ficha.error': t(e.message, 200) } }).catch(() => {}); throw e; }
}
async function fichaCuerpo(ctx) {
  const FU = require('./fuentes');
  const f = ctx.fuentes[0];
  if (!f) throw new Parar('El archivo ya no existe.');
  const Fuente = require('../../models/ArmadorFuente');
  ctx.agregarPasos(['Leer el comienzo del libro', 'Armar la ficha']);
  ctx.paso('Leer el comienzo del libro');
  let tx = '', meta = { titulo: '', autor: '' };
  try {
    if (f.doc.tipo === 'pdf') { tx = await PDF.texto(rutaDe(f.doc.url), 1, Math.min(f.doc.paginas || 12, 12)); meta = await PDF.info(rutaDe(f.doc.url)); }
    else tx = await textoFuentes(ctx, 12000);
  } catch (e) { tx = ''; }
  ctx.paso('Armar la ficha');
  const r = await ctx.ia([{ role: 'system', content: FU.SISTEMA }, { role: 'user', content: `Archivo: «${f.doc.nombre}»${f.doc.paginas ? ` (${f.doc.paginas} páginas)` : ''}.${meta.titulo ? `\nTítulo en los datos del PDF: ${meta.titulo}` : ''}${meta.autor ? `\nAutor en los datos del PDF: ${meta.autor}` : ''}
${tx.trim() ? `\nComienzo del libro:\n${tx.slice(0, 12000)}` : '\n(No tiene texto: es un escaneo. Guiate por el nombre del archivo y decilo en el resumen.)'}` }], { maxTokens: 1500 });
  const datos = { estado: 'lista', titulo: t(r.titulo, 200) || FU.limpiarNombre(f.doc.nombre), autor: t(r.autor, 200), resumen: t(r.resumen, 400),
    etiquetas: (Array.isArray(r.etiquetas) ? r.etiquetas : []).map(x => t(x, 40).toLowerCase()).filter(Boolean).slice(0, 8),
    sectores: (Array.isArray(r.sectores) ? r.sectores : []).map(String).filter(x => PLAN.SECTORES[x]).slice(0, 6),
    materias: (Array.isArray(r.materias) ? r.materias : []).map(String).filter(x => PLAN.MATERIAS[x]).slice(0, 8), error: '', fecha: new Date() };
  await Fuente.updateOne({ _id: f.doc._id }, { $set: { ficha: datos } });
  // Con el título real a mano se busca otra vez si es el mismo libro que otro archivo.
  const yo = await Fuente.findById(f.doc._id).lean();
  const otros = await Fuente.find({ _id: { $ne: yo._id } }).select('nombre paginas ficha.titulo createdAt').lean();
  const igual = otros.filter(o => FU.parecido(yo, o)).sort((a, b) => a.createdAt - b.createdAt)[0];
  // Si es el mismo libro que otro, se saca el que sobra (services/armador/repetidos).
  const rep = igual ? await require('./repetidos').resolver(yo._id, igual._id) : null;
  if (!rep) await Fuente.updateOne({ _id: yo._id }, { $set: { parecidoA: igual ? igual._id : null } });
  ctx.trabajo.resultado.texto = `Ficha de «${datos.titulo}»: ${datos.etiquetas.join(', ') || 'sin etiquetas'}${rep ? `. Era el mismo libro que «${rep.queda}»: se sacó ${rep.sacadoId === String(yo._id) ? 'este archivo' : `«${rep.sacado}»`}` : igual ? `. Parece el mismo libro que «${(igual.ficha && igual.ficha.titulo) || igual.nombre}» (los dos ya se usaron: no se sacó ninguno)` : ''}.`;
}

module.exports = { ficha, evaluar, temario, imagenes, capturas, cuadernillo, ejercicios, control_dcp: controlDcp, completar, libre, Parar, textoDcp, textoFuentes, conImagenesDelBanco };
