// Base de conocimiento del docente (specs/base-conocimiento.spec.md). Todo con textContent.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var FILTRO = 'todo', ULTIMA = null;
  var AMBITO = { provincia: 'DCP provincia', escuela: 'Escuela', docente: 'Mis archivos' };
  var ESTADO = { pendiente: ['Esperando', 'bc-pe'], procesando: ['Leyendo…', 'bc-pe'], listo: ['Listo', 'bc-ok'], sinTexto: ['Sin texto legible', 'bc-er'],
    sinHerramienta: ['Falta una herramienta en el servidor', 'bc-er'], noSoportado: ['Formato no soportado', 'bc-er'], error: ['Error', 'bc-er'] };

  function el(tag, a, hijos) {
    var e = document.createElement(tag);
    Object.keys(a || {}).forEach(function (k) {
      var v = a[k]; if (v == null || v === false) return;
      if (k === 'text') e.textContent = v; else if (k === 'class') e.className = v; else if (k.slice(0, 2) === 'on') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
    });
    (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === 'string' ? document.createTextNode(h) : h); });
    return e;
  }
  var ic = function (n) { return el('span', { class: 'material-symbols-outlined', text: n }); };
  async function api(url, body, form) {
    var o = body === undefined ? {} : { method: 'POST', headers: form ? {} : { 'Content-Type': 'application/json' }, body: form ? body : JSON.stringify(body) };
    var r = await fetch(url, Object.assign({ credentials: 'same-origin' }, o));
    var d = {}; try { d = await r.json(); } catch (e) { /* sin cuerpo */ }
    if (!r.ok) { var er = new Error(d.error || 'Error ' + r.status); er.datos = d; throw er; }
    return d;
  }
  function toast(t) { var x = $('bcToast'); x.textContent = t; x.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { x.hidden = true; }, 3500); }
  var mb = function (b) { return b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; };

  // Resalta las palabras buscadas en una cita (sin HTML: se arma con nodos).
  function resaltar(texto, q) {
    var ps = q.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9ñ]+/).filter(function (w) { return w.length > 3; });
    var span = el('div', { class: 'q' });
    if (!ps.length) { span.textContent = '«' + texto + '»'; return span; }
    // Sin tildes y en minúscula, letra por letra (mismo largo que el original, para poder marcar).
    var plano = texto.split('').map(function (c) { return (c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() || c)[0] || c; }).join('');
    span.appendChild(document.createTextNode('«'));
    var i = 0;
    var re = new RegExp('(' + ps.map(function (p) { return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')[a-z0-9ñ]*', 'g'), m;
    while ((m = re.exec(plano))) {
      if (m.index > i) span.appendChild(document.createTextNode(texto.slice(i, m.index)));
      span.appendChild(el('mark', { text: texto.slice(m.index, m.index + m[0].length) }));
      i = m.index + m[0].length;
    }
    span.appendChild(document.createTextNode(texto.slice(i) + '»'));
    return span;
  }

  // ── Pestañas ──
  function tab(t) {
    $('bcTabBuscar').classList.toggle('on', t === 'buscar'); $('bcTabMios').classList.toggle('on', t === 'mios');
    $('bcBuscar').hidden = t !== 'buscar'; $('bcMios').hidden = t !== 'mios';
    history.replaceState(null, '', '#' + t);
    if (t === 'mios') cargarMios();
  }
  $('bcTabBuscar').onclick = function () { tab('buscar'); };
  $('bcTabMios').onclick = function () { tab('mios'); };
  document.querySelectorAll('#bcFiltros button').forEach(function (b) {
    b.onclick = function () { FILTRO = b.dataset.f; document.querySelectorAll('#bcFiltros button').forEach(function (x) { x.classList.toggle('on', x === b); }); if (ULTIMA) buscar(ULTIMA); };
  });

  // ── Buscar y preguntar ──
  function tarjeta(r, n, q) {
    return el('div', { class: 'bc-res', id: 'bcF' + n }, [
      el('div', { class: 't' }, [n ? el('sup', { text: String(n) }) : null, n ? ' ' : '', r.nombre + (r.seccion ? ' — ' + r.seccion : '')]),
      resaltar(r.cita, q),
      el('div', { class: 'bc-src' }, [el('span', { class: 'bc-tag ' + r.ambito, text: AMBITO[r.ambito] || r.ambito }), r.pagina ? el('span', { text: 'página ' + r.pagina }) : null,
        el('a', { href: '/base/abrir/' + r.id, target: '_blank', rel: 'noopener', text: 'Abrir' })]),
    ]);
  }
  // «… dato [1] otro [2]» → texto con superíndices que llevan a la fuente.
  function conNotas(texto) {
    var p = el('div', {}), partes = String(texto).split(/\[(\d{1,2})\]/);
    partes.forEach(function (x, i) {
      if (i % 2 === 0) { if (x) p.appendChild(document.createTextNode(x)); return; }
      p.appendChild(el('sup', { text: x, title: 'Ver la fuente ' + x, onclick: function () { var f = $('bcF' + x); if (f) { f.scrollIntoView({ behavior: 'smooth', block: 'center' }); f.classList.add('marca'); setTimeout(function () { f.classList.remove('marca'); }, 1600); } } }));
    });
    return p;
  }
  async function buscar(q) {
    ULTIMA = q;
    var resp = $('bcResp'), res = $('bcRes');
    resp.textContent = ''; res.textContent = '';
    res.appendChild(el('div', { class: 'bc-vacio', text: 'Buscando…' }));
    var b;
    try { b = await api('/base/buscar?q=' + encodeURIComponent(q) + '&filtro=' + FILTRO); } catch (e) { res.textContent = ''; res.appendChild(el('div', { class: 'bc-vacio', text: e.message })); return; }
    res.textContent = '';
    if (!b.resultados.length) { res.appendChild(el('div', { class: 'bc-vacio', text: 'No encontré nada con eso. Probá con otras palabras o subí el material en «Mis archivos».' })); return; }
    b.resultados.forEach(function (r) { res.appendChild(tarjeta(r, 0, q)); });
    if (!window.BC_IA || q.length < 4) return;
    // Con resultados, se le pide a la IA una respuesta corta citando las fuentes.
    var caja = el('div', { class: 'bc-ia' }, [el('h3', {}, [ic('auto_awesome'), 'Respuesta de la IA']), el('div', { text: 'Leyendo las fuentes…' })]);
    resp.appendChild(caja);
    try {
      var r = await api('/base/preguntar', { q: q, filtro: FILTRO });
      if (ULTIMA !== q) return;
      caja.lastChild.remove();
      if (!r.respuesta) { caja.appendChild(el('div', { text: 'No hay material suficiente para responder.' })); return; }
      caja.appendChild(conNotas(r.respuesta));
      caja.appendChild(el('div', { class: 'bc-pie', text: r.cache ? 'Respuesta guardada: no gastó IA.' : 'Revisá las fuentes antes de usarlo en clase.' }));
      res.textContent = '';
      r.fuentes.forEach(function (f, i) { res.appendChild(tarjeta(f, i + 1, q)); });
    } catch (e) { caja.lastChild.textContent = e.message; }
  }
  $('bcForm').onsubmit = function (ev) { ev.preventDefault(); var q = $('bcQ').value.trim(); if (q.length >= 2) buscar(q); };

  // ── Mis archivos ──
  var POLL = null;
  async function cargarMios() {
    var d;
    try { d = await api('/base/mios'); } catch (e) { $('bcLista').textContent = e.message; return; }
    $('bcNMios').textContent = '(' + d.archivos.length + ')';
    var e = d.espacio, pct = Math.min(100, Math.round(e.usado / e.tope * 100));
    var esp = $('bcEsp'); esp.textContent = '';
    esp.appendChild(el('div', { text: 'Usás ' + mb(e.usado) + ' de ' + Math.round(e.tope / 1048576) + ' MB' }));
    esp.appendChild(el('div', { class: 'bar' }, [el('i', { style: 'width:' + pct + '%' })]));
    var l = $('bcLista'); l.textContent = '';
    if (!d.archivos.length) { l.appendChild(el('div', { class: 'bc-vacio', text: 'Todavía no subiste archivos. Subí libros, apuntes o guías tuyas para buscar en ellos y que la IA los use cuando le preguntás.' })); return; }
    var tb = el('tbody');
    d.archivos.forEach(function (a) {
      var E = ESTADO[a.estado] || ['?', ''];
      if (a.estado === 'listo' && a.indice === 'pendiente') E = ['Indexando…', 'bc-pe'];
      if (a.estado === 'listo' && a.indice === 'listo') E = ['✓ Indexado', 'bc-ok'];
      if (a.indice === 'error') E = ['No se pudo indexar', 'bc-er'];
      tb.appendChild(el('tr', {}, [el('td', {}, [el('b', { text: a.nombre }), a.fragmentos ? el('div', { class: 'bc-nota', style: 'margin:2px 0 0', text: a.fragmentos + ' fragmentos' }) : null]),
        el('td', { text: a.paginas ? String(a.paginas) : '—' }), el('td', { text: mb(a.bytes) }), el('td', { class: E[1], text: E[0], title: a.detalle || '' }),
        el('td', {}, [el('button', { type: 'button', class: 'bc-btn peq rojo', onclick: async function (ev) {
          var b = ev.currentTarget; if (!b.dataset.ok) { b.dataset.ok = 1; b.textContent = '¿Seguro?'; return; }
          await api('/base/' + a.id + '/borrar', {}); toast('Archivo borrado.'); cargarMios(); } }, [ic('delete')])])]));
    });
    l.appendChild(el('table', { class: 'bc-tabla' }, [el('thead', {}, [el('tr', {}, ['Archivo', 'Páginas', 'Tamaño', 'Estado', ''].map(function (h) { return el('th', { text: h }); }))]), tb]));
    clearTimeout(POLL);
    if (d.archivos.some(function (a) { return a.estado === 'pendiente' || a.estado === 'procesando' || a.indice === 'pendiente'; }) && !$('bcMios').hidden) POLL = setTimeout(cargarMios, 4000);
  }
  async function subir(files) {
    if (!files || !files.length) return;
    var fd = new FormData(); Array.prototype.forEach.call(files, function (f) { fd.append('archivos', f); });
    toast('Subiendo ' + files.length + ' archivo(s)…');
    try { var r = await api('/base/subir', fd, true); toast(r.n + ' archivo(s) subidos. Se leen en unos minutos.'); } catch (e) { toast(e.message); }
    $('bcArch').value = ''; cargarMios();
  }
  $('bcArch').onchange = function () { subir(this.files); };
  var zona = $('bcMios');
  zona.ondragover = function (ev) { ev.preventDefault(); zona.classList.add('bc-drop'); };
  zona.ondragleave = function () { zona.classList.remove('bc-drop'); };
  zona.ondrop = function (ev) { ev.preventDefault(); zona.classList.remove('bc-drop'); subir(ev.dataTransfer.files); };

  tab(location.hash === '#mios' ? 'mios' : 'buscar');
  if (location.hash !== '#mios') api('/base/mios').then(function (d) { $('bcNMios').textContent = '(' + d.archivos.length + ')'; }).catch(function () {});
})();
