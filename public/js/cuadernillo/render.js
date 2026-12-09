// Cuadernillos con IA (specs/cuadernillo-ia.spec.md): convierte las piezas en páginas A4.
// La misma función arma la vista del docente (editor), la impresión y el archivo publicado para el
// alumno. Sirve en el servidor (require) y en el navegador (window.CuadRender).
// Seguridad: todo el texto se escapa; lo único que se interpreta es **negrita**.
(function (raiz, fabrica) {
  if (typeof module !== 'undefined' && module.exports) module.exports = fabrica(require('./banco'));
  else raiz.CuadRender = fabrica(raiz.CuadBanco);
})(typeof self !== 'undefined' ? self : this, function (B) {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const md = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
  const COL = ['#c2410c', '#1d4ed8', '#15803d', '#7c3aed', '#0e7490', '#b45309', '#be123c'];
  const TAM = { S: 40, M: 65, L: 100 };
  function mezclar(a, semilla) { const r = a.slice(); let s = semilla * 9301 + 49297; for (let i = r.length - 1; i > 0; i--) { s = (s * 9301 + 49297) % 233280; const j = Math.floor(s / 233280 * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } if (r.join() === a.join() && r.length > 1) r.push(r.shift()); return r; }
  const semillaDe = (id) => String(id || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0) % 97 + 3;

  const ICON = {
    definicion: '<svg viewBox="0 0 24 24"><path d="M12 2a6 6 0 0 0-3 11.2V20l3 2 3-2v-6.8A6 6 0 0 0 12 2z" fill="currentColor"/></svg>',
    cuidado: '<svg viewBox="0 0 24 24"><path d="M12 2 1 21h22z" fill="currentColor"/><path d="M12 9v5M12 17v.5" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>',
    dato: '<svg viewBox="0 0 24 24"><path d="M12 2a7 7 0 0 0-4 12.7V18h8v-3.3A7 7 0 0 0 12 2z" fill="currentColor"/><rect x="9" y="19.5" width="6" height="2.5" rx="1" fill="currentColor"/></svg>',
    clave: '<svg viewBox="0 0 24 24"><circle cx="8" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="3"/><path d="M13 12h9M19 12v4M22 12v3" stroke="currentColor" stroke-width="3"/></svg>',
    ejemplo: '<svg viewBox="0 0 24 24"><path d="M4 12.5 9.5 18 20 6" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/></svg>',
    actividad: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z" fill="currentColor"/></svg>',
    nota: '<svg viewBox="0 0 24 24"><path d="M5 3h10l4 4v14H5z" fill="currentColor"/><path d="M8 11h8M8 15h8M8 7h5" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>',
  };
  const TITULO_CAJA = { definicion: 'Definición', cuidado: '¡Cuidado!', dato: 'Dato curioso', clave: 'Idea clave' };
  const caja = (tipo, titulo, cuerpo, color) => `<div class="caja ${tipo}${color ? ' col-' + color : ''}"><div class="ct"><span class="ci">${ICON[tipo]}</span>${titulo}</div>${cuerpo}</div>`;
  const lineas = (n) => '<div class="lin">' + '<div></div>'.repeat(n) + '</div>';
  const CONSIGNA = { vf: 'Marcá V (verdadero) o F (falso). Corregí las falsas.', completar: 'Completá los espacios.', unir: 'Uní con flechas cada concepto con su significado.', multiple: 'Marcá la opción correcta.', desarrollo: 'Resolvé en el espacio.', caso: 'Leé el caso y respondé.', esquema: 'Completá el esquema.', ordenar: 'Ordená los pasos.', codigo: '¿Qué muestra la pantalla? Escribilo debajo.' };

  function ejercicio(e, k, clave) {
    const L = (i) => String.fromCharCode(97 + i) + ')';
    const R = (s) => clave ? ` <span class="rta">${esc(s)}</span>` : '';
    let h = '';
    const it = e.items;
    if (e.tipo === 'vf') h = it.map(i => `<div class="vf"><span class="vfb">V</span><span class="vfb">F</span><div>${md(i.afirmacion)}${R(i.respuesta ? 'V' : 'F')}</div></div>`).join('');
    if (e.tipo === 'completar') h = it.map((i, n) => `<p class="it">${L(n)} ${md(i.texto).replace('______', clave ? `<u class="rta">&nbsp;${esc(i.respuesta)}&nbsp;</u>` : '<span class="hueco"></span>')}</p>`).join('');
    if (e.tipo === 'multiple') h = '<div class="mc">' + it.map((i, n) => `<div><b>${L(n)} ${esc(i.pregunta)}</b>${i.opciones.map((o, j) => `<div class="op"><span class="cir${clave && j === i.correcta ? ' ok' : ''}"></span>${esc(o)}</div>`).join('')}</div>`).join('') + '</div>';
    if (e.tipo === 'unir') h = it.map((i, n) => { const der = mezclar(i.pares.map(p => p[1]), semillaDe(e.id) + n); return `<div class="unir"><div>${i.pares.map(p => `<div>${esc(p[0])} <span class="pto"></span></div>`).join('')}</div><div>${der.map(d => `<div><span class="pto"></span> ${esc(d)}</div>`).join('')}</div></div>${clave ? `<p class="rta">${i.pares.map(p => esc(p[0]) + ' → ' + esc(p[1])).join(' · ')}</p>` : ''}`; }).join('');
    if (e.tipo === 'desarrollo') h = it.map((i, n) => `<p class="it"><b>${L(n)}</b> ${md(i.pregunta)}</p>${clave ? `<p class="rta">${esc(i.respuesta)}</p>` : (/calcul|tabla|complet|grafic|dibuj/i.test(i.pregunta) ? '<div class="cuad"></div>' : lineas(3))}`).join('');
    if (e.tipo === 'caso') h = it.map(i => `<div class="situ">${md(i.situacion)}</div>${i.preguntas.map((p, n) => `<p class="it"><b>${n + 1}.</b> ${esc(p)}</p>${clave ? '' : lineas(2)}`).join('')}${clave ? `<p class="rta">${esc(i.respuesta)}</p>` : ''}`).join('');
    if (e.tipo === 'esquema') h = it.map(i => { const q = B.esquema(i.dibujo); return `<p class="it">${esc(i.consigna)}</p><div class="esq">${q.svg}<div class="eqn">${q.etiquetas.map((tx, n) => `<div>${n + 1}. ${clave ? `<span class="rta">${esc(tx)}</span>` : '<span class="hueco l"></span>'}</div>`).join('')}</div></div>`; }).join('');
    if (e.tipo === 'ordenar') h = it.map((i, n) => `<p class="it">${esc(i.consigna)}</p>${mezclar(i.pasos, semillaDe(e.id) + n).map(p => `<div class="ord"><span class="box">${clave ? i.pasos.indexOf(p) + 1 : ''}</span>${esc(p)}</div>`).join('')}`).join('');
    if (e.tipo === 'codigo') h = it.map((i, n) => `<p class="it"><b>${L(n)}</b></p><pre class="cod">${esc(i.codigo)}</pre>${clave ? `<p class="rta">${esc(i.respuesta)}</p>` : lineas(2)}`).join('');
    return `<div class="ej"><div class="ejt"><span class="ejn">${k + 1}</span>${esc(e.consigna || CONSIGNA[e.tipo] || '')}</div>${h}</div>`;
  }

  function figura(svg, epigrafe) { return `<figure>${svg || '<div class="falta">Dibujo a elegir</div>'}${epigrafe ? `<figcaption>${esc(epigrafe)}</figcaption>` : ''}</figure>`; }

  // Un bloque → una o varias piezas del flujo (una actividad son el título y cada ejercicio).
  function bloque(b, clave) {
    switch (b.tipo) {
      case 'texto': return `<p class="tx">${md(b.texto)}</p>`;
      case 'subtitulo': return `<h3>${esc(b.texto)}</h3>`;
      case 'definicion': return caja('definicion', 'Definición' + (b.termino ? ' · ' + esc(b.termino) : ''), `<p>${md(b.texto)}</p>`, b.color);
      case 'cuidado': case 'dato': case 'clave': return caja(b.tipo, TITULO_CAJA[b.tipo], `<p>${md(b.texto)}</p>`, b.color);
      case 'nota': return caja('nota', 'Nota para el docente', `<p>${md(b.texto)}</p>`);
      case 'formula': return `<div class="formula"><div class="fx">${esc(b.expresion)}</div><table>${b.donde.map(d => `<tr><td class="s">${esc(d[0])}</td><td>${esc(d[1])}</td></tr>`).join('')}</table></div>`;
      case 'tabla': return `<div class="tabla">${b.titulo ? `<div class="tt">${esc(b.titulo)}</div>` : ''}<table><tr>${b.columnas.map(c => `<th>${esc(c)}</th>`).join('')}</tr>${b.filas.map(f => `<tr>${f.map((c, i) => `<td${i === 0 ? ' class="f0"' : ''}>${md(c)}</td>`).join('')}</tr>`).join('')}</table></div>`;
      case 'diagrama': return figura(B.dibujar(b.dibujo, b.datos), b.epigrafe);
      case 'imagen': return figura(`<img src="${esc(b.url)}" alt="${esc(b.epigrafe || 'Imagen')}"${b.ancho && b.alto ? ` width="${+b.ancho}" height="${+b.alto}"` : ''}>`, b.epigrafe);
      // Nota de actualidad: título, bajada y primer párrafo, con fuente, fecha y enlace; y una pregunta para pensar.
      case 'noticia': { var fch = b.fecha ? b.fecha.split('-').reverse().join('/') : '';
        return `<div class="nota-web"><div class="nw-cab"><span class="nw-ic">📰</span>En la actualidad</div><div class="nw-recorte">`
          + `<div class="nw-fuente">${esc(b.sitio || '')}${fch ? ' · ' + esc(fch) : ''}</div><h4>${esc(b.titulo)}</h4>`
          + (b.bajada ? `<p class="nw-bajada">${esc(b.bajada)}</p>` : '') + (b.imagen ? `<img src="${esc(b.imagen)}" alt="">` : '')
          + (b.parrafo ? `<p>${esc(b.parrafo)}</p>` : '') + `<div class="nw-cita">Fuente: ${esc(b.sitio || '')}${fch ? ', ' + esc(fch) : ''}. <a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 90))}</a></div></div>`
          + (b.pregunta ? `<div class="nw-pensar"><b>Para pensar:</b> ${md(b.pregunta)}</div>` : '') + `</div>`; }
      // Recorte del material que dio el profe: la imagen tal cual, con tijera, consigna y de dónde salió.
      case 'recorte': return `<div class="recorte"><div class="rct"><span class="tij">✂</span>${esc(b.titulo || 'Del material de tu profe')}</div>${b.consigna ? `<p>${md(b.consigna)}</p>` : ''}<img src="${esc(b.url)}" alt="${esc(b.titulo || 'Recorte')}"${b.ancho && b.alto ? ` width="${+b.ancho}" height="${+b.alto}"` : ''}>${b.cita ? `<div class="cita">${esc(b.cita)}</div>` : ''}</div>`;
      case 'separador': return `<div class="sep-${b.estilo}"></div>`;
      case 'columnas': return `${b.titulo ? `<div class="bt">${esc(b.titulo)}</div>` : ''}<div class="cols n${b.items.length}">${b.items.map(i => `<div class="col">${i.titulo ? `<b>${esc(i.titulo)}</b>` : ''}${i.texto ? `<p>${md(i.texto)}</p>` : ''}</div>`).join('')}</div>`;
      case 'linea': return `${b.titulo ? `<div class="bt">${esc(b.titulo)}</div>` : ''}<div class="linea ${b.modo}" style="--n:${b.hitos.length}">${b.hitos.map((h, i) => `<div class="hito"><span class="pt">${i + 1}</span><div class="hx">${h.fecha ? `<small>${esc(h.fecha)}</small>` : ''}${h.titulo ? `<b>${esc(h.titulo)}</b>` : ''}${h.texto ? `<p>${md(h.texto)}</p>` : ''}</div></div>`).join('')}</div>`;
      case 'checklist': return `<div class="check">${b.titulo ? `<div class="bt">${esc(b.titulo)}</div>` : ''}${b.items.map(i => `<div class="ck"><span class="bx"></span>${md(i)}</div>`).join('')}</div>`;
      case 'conceptos': return `<div class="conc">${b.items.map(i => `<div class="cc">${i.icono ? `<div class="cic">${B.icono(i.icono)}</div>` : ''}<div><b>${esc(i.termino)}</b><p>${md(i.texto)}</p></div></div>`).join('')}</div>`;
      case 'ejemplo': return caja('ejemplo', esc(b.titulo), (b.pasos.length ? `<ol>${b.pasos.map(p => `<li>${md(p)}</li>`).join('')}</ol>` : '') + (b.tabla ? `<table class="et"><tr>${b.tabla.columnas.map(c => `<th>${esc(c)}</th>`).join('')}</tr>${b.tabla.filas.map(f => `<tr>${f.map(c => `<td>${md(c)}</td>`).join('')}</tr>`).join('')}</table>` : '') + (b.resultado ? `<div class="res">${md(b.resultado)}</div>` : ''), b.color);
    }
    return '';
  }

  // El flujo de piezas: [{ html, b, e, c, cap, nueva, pegado, estilo, cls }]
  function flujo(C, { clave = false, editor = false } = {}) {
    const out = [];
    C.capitulos.forEach((cap, i) => {
      out.push({ c: cap.id, b: cap.id, cap: i, nueva: true, tipo: 'capitulo', html: `<div class="cab" style="--c:${COL[i % COL.length]}"><div class="num"><small class="lam">LÁMINA</small>${String(i + 1).padStart(2, '0')}</div><div><div class="kick">Capítulo ${i + 1}</div><h2>${esc(cap.titulo)}</h2>${cap.intro ? `<p>${md(cap.intro)}</p>` : ''}</div></div>` });
      cap.bloques.forEach(b => {
        // Edición del alumno: sin «Solo para el docente» ni notas. La del docente (clave) los muestra.
        if ((b.oculto || b.tipo === 'nota') && !editor && !clave) return;
        const comun = { c: cap.id, b: b.id, cap: i, tipo: b.tipo, nueva: !!b.hojaNueva, oculto: !!b.oculto };
        if (b.tipo === 'actividad') {
          out.push({ ...comun, pegado: true, html: `<div class="act"><span class="ci">${ICON.actividad}</span>${esc(b.titulo)}</div>` });
          b.ejercicios.forEach((e, k) => out.push({ ...comun, nueva: false, e: e.id, tipo: 'ejercicio', html: ejercicio(e, k, clave) }));
          if (!b.ejercicios.length && editor) out.push({ ...comun, nueva: false, tipo: 'vacio', html: '<div class="ej vacio">Esta actividad no tiene ejercicios. Agregá uno con «+».</div>' });
          return;
        }
        const ancho = TAM[b.tamano] || (typeof b.tamano === 'number' ? b.tamano : (b.tipo === 'imagen' ? 65 : 100));
        let estilo = '';
        if (ancho < 100) {
          if ((b.alinear === 'izq' || b.alinear === 'der') && ancho <= 60) estilo = `float:${b.alinear === 'izq' ? 'left' : 'right'};width:${ancho}%;margin:${b.alinear === 'izq' ? '0 14px 6px 0' : '0 0 6px 14px'}`;
          else estilo = `width:${ancho}%;margin-left:${b.alinear === 'izq' ? '0' : 'auto'};margin-right:${b.alinear === 'der' ? '0' : 'auto'}`;
        }
        out.push({ ...comun, pegado: b.tipo === 'subtitulo', estilo, html: bloque(b, clave) });
      });
    });
    const ci = C.cierre || {};
    if ((ci.autoevaluacion && ci.autoevaluacion.length) || (ci.glosario && ci.glosario.length) || ci.mapa) {
      out.push({ cap: 'cierre', nueva: true, tipo: 'cierre', html: `<div class="cierre"><span>✓</span><div><b>Cierre · ¿Qué aprendí?</b><p>Repasá todo el cuadernillo con estas herramientas antes de la evaluación.</p></div></div>` });
      if (ci.autoevaluacion.length) out.push({ cap: 'cierre', tipo: 'cierre', html: `<h3>Autoevaluación</h3><table class="auto"><tr><th>Puedo…</th><th>Lo logré</th><th>Más o menos</th><th>Todavía no</th></tr>${ci.autoevaluacion.map(a => `<tr><td>${esc(a)}</td><td></td><td></td><td></td></tr>`).join('')}</table>` });
      if (ci.glosario.length) out.push({ cap: 'cierre', tipo: 'cierre', html: `<h3>Glosario</h3><div class="glo">${ci.glosario.map(g => `<div><b>${esc(g[0])}:</b> ${esc(g[1])}</div>`).join('')}</div>` });
      if (ci.mapa) out.push({ cap: 'cierre', tipo: 'cierre', html: `<h3>Mapa conceptual</h3><figure class="mapa">${mapa(ci.mapa)}<figcaption>Completá el mapa con un ejemplo de cada idea en tu carpeta.</figcaption></figure>` });
    }
    return out;
  }

  function mapa(m) {
    const W = 680, n = m.ramas.length, paso = W / n;
    let s = `<rect x="${W / 2 - 130}" y="8" width="260" height="44" rx="22" fill="#1f2937"/><text x="${W / 2}" y="36" text-anchor="middle" fill="#fff" font-size="16" font-weight="800">${esc(m.centro)}</text>`;
    m.ramas.forEach((r, i) => {
      const x = paso * (i + 0.5), c = COL[i % COL.length], w = Math.min(150, paso - 12);
      s += `<path d="M${W / 2},52 C${W / 2},80 ${x},76 ${x},104" fill="none" stroke="${c}" stroke-width="3"/><rect x="${x - w / 2}" y="104" width="${w}" height="36" rx="10" fill="${c}"/><text x="${x}" y="127" text-anchor="middle" fill="#fff" font-size="14" font-weight="800">${esc(r.nombre)}</text>`;
      if (r.hijos.length) s += `<line x1="${x}" y1="140" x2="${x}" y2="${150 + (r.hijos.length - 1) * 30}" stroke="${c}" stroke-width="1.5"/>`;
      r.hijos.forEach((h, k) => { s += `<rect x="${x - w / 2 - 2}" y="${150 + k * 30}" width="${w + 4}" height="24" rx="6" fill="#fff" stroke="${c}" stroke-width="1.5"/><text x="${x}" y="${166 + k * 30}" text-anchor="middle" font-size="11.5" fill="#1f2937">${esc(h)}</text>`; });
    });
    return `<svg viewBox="0 0 ${W} 280" xmlns="http://www.w3.org/2000/svg" font-family="Inter, sans-serif">${s}</svg>`;
  }

  function portada(C, { escuela = '', logo = '' } = {}) {
    return `<section class="pg portada"><div class="lamina">LÁMINA 00 · CARÁTULA</div>${logo ? `<img class="pt-logo" src="${esc(logo)}" alt="Logo de la escuela">` : ''}
      <div class="pt-top">${C.sector ? `<span class="tag">${esc(C.sector)}</span>` : '<span></span>'}${C.curso ? `<span class="tag o">${esc(C.curso)}</span>` : ''}</div>
      <div class="pt-mat">${esc(C.materia)}</div><h1>${esc(C.titulo)}</h1>${C.subtitulo ? `<div class="pt-sub">${esc(C.subtitulo)}</div>` : ''}
      ${C.portada && C.portada.ilustracion ? `<div class="pt-ilu">${B.dibujar(C.portada.ilustracion)}</div>` : ''}
      ${C.dcp.length ? `<div class="pt-dcp"><b>Según el DCP</b>${C.dcp.map(d => `<div>${esc(d)}</div>`).join('')}</div>` : ''}
      <div class="pt-datos"><div>Alumno/a</div><div>Curso y división</div><div>Docente</div><div>Escuela${escuela ? ': ' + esc(escuela) : ''}</div></div></section>`;
  }

  const LEYENDA = [['definicion', 'Definición', 'Un concepto que tenés que saber decir con tus palabras.'], ['clave', 'Idea clave', 'Lo más importante de la sección.'], ['ejemplo', 'Ejemplo resuelto', 'Paso a paso, para que lo repitas.'], ['cuidado', '¡Cuidado!', 'Errores comunes y lo que la norma exige.'], ['dato', 'Dato curioso', 'Para entender por qué importa.'], ['actividad', 'Actividad', 'Para resolver en el cuadernillo.']];
  function indice(C) {
    return `<section class="pg" data-fija="1"><div class="cont">
      <div class="kick" style="color:#c2410c">Antes de empezar</div><h2 class="h2i">Cómo usar este cuadernillo</h2>
      <p class="tx">Este cuadernillo acompaña <b>${esc(C.materia)}</b>. Cada capítulo tiene explicaciones, dibujos, ejemplos resueltos y una actividad. Leé con lápiz en la mano: marcá, anotá y resolvé en los espacios.</p>
      <div class="ley">${LEYENDA.map(l => `<div class="caja ${l[0]} mini"><div class="ct"><span class="ci">${ICON[l[0]]}</span>${l[1]}</div><p>${l[2]}</p></div>`).join('')}</div>
      <h3>Índice</h3><div class="ind">${C.capitulos.map((c, i) => `<div class="ii" style="--c:${COL[i % COL.length]}"><span class="in">${String(i + 1).padStart(2, '0')}</span><span class="itx">${esc(c.titulo)}</span><span class="ip" data-cap="${i}">…</span></div>`).join('')}
      ${C.cierre && (C.cierre.glosario.length || C.cierre.mapa) ? '<div class="ii" style="--c:#1f2937"><span class="in">✓</span><span class="itx">Cierre: autoevaluación, glosario y mapa conceptual</span><span class="ip" data-cap="cierre">…</span></div>' : ''}</div>
    </div></section>`;
  }

  // HTML del flujo (piezas sin paginar). En el editor cada pieza lleva data-b / data-e.
  function piezasHTML(C, o) {
    return flujo(C, o).map((f, i) => `<div class="pz${f.oculto ? ' oculto' : ''}" data-i="${i}" data-cap="${f.cap}" data-tipo="${f.tipo}"${f.b ? ` data-b="${f.b}"` : ''}${f.e ? ` data-e="${f.e}"` : ''}${f.nueva ? ' data-nueva="1"' : ''}${f.pegado ? ' data-pegado="1"' : ''}${f.estilo ? ` style="${f.estilo}"` : ''}>${f.html}</div>`).join('');
  }

  // Paginador (navegador): reparte las piezas del contenedor #flujo en hojas A4.
  // Un subtítulo o el título de una actividad nunca quedan solos al pie; un capítulo empieza en
  // hoja nueva salvo que la hoja actual tenga más de la mitad libre.
  function paginar(doc, { materia = '', sector = '', capitulos = [], destino = null, logo = '' } = {}) {
    const fl = doc.getElementById('flujo');
    const raiz = destino || doc.body;
    raiz.querySelectorAll('.pg.auto').forEach(p => p.remove());
    const piezas = [...fl.children];
    let pg, cont, n = raiz.querySelectorAll('.pg').length;
    const inicio = {}, paginas = [];
    const nueva = (cap) => {
      n++; pg = doc.createElement('section'); pg.className = 'pg auto';
      const ci = cap === 'cierre' ? -1 : +cap, nom = ci < 0 ? 'Cierre' : (capitulos[ci] || '');
      pg.innerHTML = '<div class="hd"><span>' + (logo ? '<img class="hd-logo" src="' + esc(logo) + '" alt="">' : '') + (ci < 0 ? 'Cierre' : 'Capítulo ' + (ci + 1) + ' · ' + esc(nom)) + '</span><span>' + esc(materia) + '</span></div><div class="cont"></div>'
        + '<div class="ft"><span>' + esc(sector ? sector + ' · ' : '') + 'Cuadernillo para el aula</span><b>' + n + '</b></div>'
        + '<div class="rotulo"><div><small>Materia</small>' + esc(materia) + '</div><div><small>Tema</small>' + esc(nom) + '</div><div><small>Escala</small>S/E</div><div><small>Hoja</small><b>' + n + '</b>/<b class="ht"></b></div></div>';
      raiz.insertBefore(pg, fl); cont = pg.querySelector('.cont'); paginas.push(pg);
    };
    const usado = () => cont ? [...cont.children].reduce((a, e) => a + e.offsetHeight, 0) / cont.clientHeight : 1;
    piezas.forEach(p => {
      p.classList.remove('sep');
      if (!pg || (p.dataset.nueva && (p.dataset.tipo !== 'capitulo' || usado() > 0.45))) nueva(p.dataset.cap);
      else if (p.dataset.tipo === 'capitulo') p.classList.add('sep');
      if (!(p.dataset.cap in inicio)) inicio[p.dataset.cap] = n;
      cont.appendChild(p);
      // Las páginas donde empieza un capítulo (o el cierre) llevan el logo de la escuela de fondo, en gris y muy suave.
      if (logo && (p.dataset.tipo === 'capitulo' || (p.dataset.cap === 'cierre' && cont.children.length === 1))) pg.classList.add('marca');
      if (cont.scrollHeight > cont.clientHeight + 1 && cont.children.length > 1) {
        const mover = [p], prev = p.previousElementSibling;
        if (prev && prev.dataset.pegado && cont.children.length > 2) mover.unshift(prev);
        nueva(p.dataset.cap); mover.forEach(m => cont.appendChild(m));
      }
    });
    const total = raiz.querySelectorAll('.pg').length;
    // Para encuadernar: impar/par (el margen grande va del lado del lomo; el número, afuera).
    raiz.querySelectorAll('.pg').forEach((x, i) => { x.classList.toggle('impar', i % 2 === 0); x.classList.toggle('par', i % 2 === 1); });
    raiz.querySelectorAll('.ip').forEach(e => { e.textContent = inicio[e.dataset.cap] || ''; });
    raiz.querySelectorAll('.ht').forEach(e => { e.textContent = total; });
    return { total, paginas };
  }

  // Documento completo y autónomo (impresión y archivo publicado): CSS y paginador adentro.
  function documento(C, { clave = false, plantilla = 'revista', css = '', script = '', escuela = '', barra = '', logo = '', encuadernar = false } = {}) {
    const caps = C.capitulos.map(c => c.titulo);
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(C.materia)} · ${esc(C.titulo)}${clave ? ' (clave)' : ''}</title><style>${css}@media screen and (max-width:760px){.pg{zoom:var(--aj,1)}}</style></head>
<body class="pl-${plantilla}${clave ? ' con-clave' : ''}${encuadernar ? ' encuadernar' : ''}${logo ? ' con-logo' : ''}"${logo ? ` style="--logo:url('${logo}')"` : ''}>${barra}${portada(C, { escuela, logo })}${indice(C)}<div id="flujo">${piezasHTML(C, { clave })}</div>
<script>${String(script).replace(/<\/(script)/gi, '<\\/$1')}</script><script>(function(){function go(){var r=CuadRender.paginar(document,{logo:${JSON.stringify(logo)},materia:${JSON.stringify(C.materia)},sector:${JSON.stringify(C.sector || '')},capitulos:${JSON.stringify(caps).replace(/</g, '\\u003c')}});var f=document.getElementById('flujo');if(f)f.remove();document.body.dataset.paginas=r.total;}
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(go);else window.addEventListener('load',go);
function aj(){var w=Math.min(window.innerWidth,(window.screen&&screen.width)||9999);document.documentElement.style.setProperty('--aj',Math.min(1,(w-8)/794).toFixed(3));}aj();window.addEventListener('resize',aj);})();</script></body></html>`;
  }

  return { esc, md, flujo, piezasHTML, portada, indice, paginar, documento, ejercicio, mezclar, TAM };
});
