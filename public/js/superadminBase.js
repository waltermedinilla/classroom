// Superadmin → Base de conocimiento (specs/base-conocimiento.spec.md). Todo con textContent.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  // Dentro del Centro de IA la sección elige qué pestañas mostrar, una debajo de la otra (window.SB_TABS).
  var D = null, TAB = (location.hash || '#escuelas').slice(1), VARIAS = window.SB_TABS || null;
  function el(tag, a, hijos) {
    var e = document.createElement(tag);
    Object.keys(a || {}).forEach(function (k) {
      var v = a[k]; if (v == null || v === false) return;
      if (k === 'text') e.textContent = v; else if (k === 'class') e.className = v; else if (k.slice(0, 2) === 'on') e[k] = v; else if (k === 'value') e.value = v; else if (k === 'checked' || k === 'selected') e[k] = !!v; else e.setAttribute(k, v === true ? '' : v);
    });
    (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === 'string' ? document.createTextNode(h) : h); });
    return e;
  }
  var ic = function (n) { return el('span', { class: 'material-symbols-outlined', text: n }); };
  function btn(t, i, fn, c) { return el('button', { type: 'button', class: 'ar-btn ' + (c || ''), onclick: fn }, [i ? ic(i) : null, t]); }
  async function api(url, body) {
    var r = await fetch(url, Object.assign({ credentials: 'same-origin' }, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
    var d = {}; try { d = await r.json(); } catch (e) { /* nada */ }
    if (!r.ok) throw new Error(d.error || 'Error ' + r.status);
    return d;
  }
  function toast(t) { var x = $('sbToast'); x.textContent = t; x.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { x.hidden = true; }, 3200); }
  var usd = function (n) { return 'US$ ' + (Number(n) || 0).toFixed(n && n < 0.1 ? 4 : 2); };
  var gb = function (b) { return b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' GB' : Math.round(b / 1048576) + ' MB'; };
  function tabla(cab, filas) {
    return el('div', { class: 'ar-scroll' }, [el('table', { class: 'ar-tabla' }, [el('thead', {}, [el('tr', {}, cab.map(function (h) { return el('th', { text: h }); }))]), el('tbody', {}, filas)])]);
  }
  function campo(t, input, ayuda) { return el('label', {}, [t, input, ayuda ? el('small', { class: 'ar-ayuda', text: ayuda }) : null]); }

  async function cargar() {
    D = await api('/superadmin/base/datos');
    var k = $('sbKpis'); k.textContent = '';
    var frag = D.escuelas.reduce(function (a, e) { return a + e.fragmentos; }, 0) + D.provincia.reduce(function (a, p) { return a + p.fragmentos; }, 0);
    var pct = D.consultas.n ? Math.round(D.consultas.cache / D.consultas.n * 100) : 0;
    [[D.vectores.total.toLocaleString('es-AR'), 'fragmentos'], [usd(D.ajustes.gastoMes), 'vectores este mes'], [D.consultas.n, 'preguntas este mes'], [pct + ' %', 'respondidas por caché']].forEach(function (x) {
      k.appendChild(el('div', { class: 'ar-k' }, [el('b', { text: String(x[0]) }), el('span', { text: x[1] })]));
    });
    var a = $('sbAvisos'); a.textContent = '';
    if (!D.ajustes.modelo) a.appendChild(el('div', { class: 'az' }, [ic('info'), el('span', { text: 'La búsqueda ya funciona por palabras. Para que busque también por significado, elegí en «Ajustes» un modelo de embeddings (por ejemplo, qwen3-embedding-8b de OpenCode Go).' })]));
    else if (D.vectores.sinVector) a.appendChild(el('div', { class: 'az' }, [ic('progress_activity'), el('span', { text: D.vectores.sinVector.toLocaleString('es-AR') + ' fragmentos esperan su vector: se calculan solos, de a poco.' })]));
    if (D.pendDcp) a.appendChild(el('div', { class: 'am' }, [ic('warning'), el('span', { text: D.pendDcp + ' DCP ya leídos todavía no están en la base de la provincia. Tocá «Procesar lo ya subido» en Ajustes.' })]));
    pintar();
  }
  function pintar() {
    document.querySelectorAll('#sbTabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === TAB); });
    var p = $('sbPanel'); p.textContent = '';
    var F = { escuelas: escuelas, provincia: provincia, libros: libros, cache: cache, ajustes: ajustes };
    var TIT = { escuelas: 'Por escuela', provincia: 'Base de la provincia (DCP)', libros: 'En la base de qué escuelas', cache: 'Respuestas guardadas (caché)', ajustes: 'Base de conocimiento' };
    if (VARIAS) { VARIAS.forEach(function (t) { var sub = el('div', { class: 'sb-sub' }); if (VARIAS.length > 1 || window.SB_TITULOS) sub.appendChild(el('h3', { class: 'ci-sub', text: TIT[t] })); var c = el('div'); sub.appendChild(c); p.appendChild(sub); F[t](c); }); return; }
    (F[TAB] || escuelas)(p);
  }
  document.querySelectorAll('#sbTabs button').forEach(function (b) { b.onclick = function () { TAB = b.dataset.tab; history.replaceState(null, '', '#' + TAB); pintar(); }; });

  function escuelas(p) {
    var tope = D.ajustes.gbEscuela * 1073741824;
    p.appendChild(tabla(['Escuela', 'Fragmentos', 'Archivos de docentes', 'Espacio', 'Leyendo'], D.escuelas.map(function (e) {
      return el('tr', {}, [el('td', {}, [el('b', { text: e.nombre })]), el('td', { text: e.fragmentos.toLocaleString('es-AR') }),
        el('td', { text: e.archivos + (e.docentes ? ' (' + e.docentes + ' docente' + (e.docentes > 1 ? 's' : '') + ')' : '') }),
        el('td', {}, [el('div', { text: gb(e.bytes) + ' / ' + D.ajustes.gbEscuela + ' GB' }), el('div', { class: 'ar-prog' }, [el('i', { style: 'width:' + Math.min(100, Math.round(e.bytes / tope * 100)) + '%' })])]),
        el('td', { text: String(e.pendientes) })]);
    })));
    p.appendChild(el('p', { class: 'ar-ayuda', style: 'margin-top:10px', text: 'Los archivos propios de cada docente los ve solo él: acá se cuentan, pero no se muestran.' }));
  }
  function provincia(p) {
    p.appendChild(el('div', { class: 'ar-barra' }, [el('p', { text: 'Los DCP se suben como siempre (Diseño curricular de cada escuela). En la base quedan una sola vez para toda la provincia.' })]));
    if (!D.provincia.length) return p.appendChild(el('div', { class: 'ar-vacio', text: 'Todavía no hay DCP en la base.' }));
    p.appendChild(tabla(['Documento', 'Páginas', 'Fragmentos'], D.provincia.map(function (x) { return el('tr', {}, [el('td', {}, [el('b', { text: x.nombre })]), el('td', { text: String(x.paginas || '—') }), el('td', { text: String(x.fragmentos) })]); })));
  }
  function libros(p) {
    p.appendChild(el('div', { class: 'ar-barra' }, [el('p', { text: 'Los archivos de trabajo del Armador IA se pueden sumar a la base de una o más escuelas: sus docentes los encuentran al buscar y pueden abrirlos.' })]));
    if (!D.libros.length) return p.appendChild(el('div', { class: 'ar-vacio', text: 'No hay archivos en el Armador. Subilos en Armador IA → Archivos de trabajo.' }));
    p.appendChild(tabla(['Libro', 'En la base de', ''], D.libros.map(function (l) {
      var caja = el('div', { class: 'ar-meta' });
      D.escuelas.forEach(function (e) { caja.appendChild(el('label', { class: 'chk' }, [el('input', { type: 'checkbox', value: e.id, checked: l.escuelas.indexOf(e.id) >= 0 }), e.nombre])); });
      return el('tr', {}, [el('td', {}, [el('b', { text: l.nombre }), el('div', { class: 'ar-meta', text: (l.paginas ? l.paginas + ' págs. · ' : '') + (l.fragmentos ? l.fragmentos + ' fragmentos' : 'sin indexar') })]),
        el('td', {}, [caja]),
        el('td', {}, [btn('Guardar', 'save', async function (ev) {
          var b = ev.currentTarget; b.disabled = true;
          try { var esc = Array.prototype.map.call(caja.querySelectorAll('input:checked'), function (i) { return i.value; }); var r = await api('/superadmin/base/libros/' + l.id, { escuelas: esc }); toast(esc.length ? 'Listo: ' + r.fragmentos + ' fragmentos en la base.' : 'Quitado de la base.'); cargar(); }
          catch (e) { toast(e.message); b.disabled = false; }
        }, 'peq')])]);
    })));
  }
  function cache(p) {
    var nombres = { pregunta: 'Respuestas a preguntas', 'embedding-consulta': 'Vectores de búsquedas' };
    p.appendChild(el('div', { class: 'ar-barra' }, [el('p', { text: 'Una pregunta igual sobre el mismo material se responde desde acá sin volver a pagar. Lo que sale de archivos propios de un docente solo le sirve a él.' }),
      btn('Vaciar respuestas guardadas', 'delete_sweep', async function (ev) { var b = ev.currentTarget; if (!b.dataset.ok) { b.dataset.ok = 1; b.lastChild.textContent = '¿Seguro?'; return; } var r = await api('/superadmin/base/cache/vaciar', {}); toast(r.n + ' respuestas borradas.'); cargar(); }, 'peq rojo')]));
    if (!D.cache.length) return p.appendChild(el('div', { class: 'ar-vacio', text: 'La caché está vacía.' }));
    p.appendChild(tabla(['Qué', 'Guardadas', 'Aciertos', 'Ahorrado'], D.cache.map(function (c) { return el('tr', {}, [el('td', { text: nombres[c.tipo] || c.tipo }), el('td', { text: String(c.n) }), el('td', { text: String(c.aciertos) }), el('td', { text: usd(c.ahorro) })]); })));
    p.appendChild(el('p', { class: 'ar-ayuda', style: 'margin-top:10px', text: 'Este mes: ' + D.consultas.n + ' preguntas, ' + D.consultas.cache + ' desde la caché, ' + usd(D.consultas.usd) + ' gastados (cuentan en el tope de IA de cada escuela).' }));
  }
  function ajustes(p) {
    var A = D.ajustes;
    var con = el('select', { class: 'ar-in' }); con.appendChild(el('option', { value: '', text: '(sin búsqueda por significado)' }));
    D.conexiones.forEach(function (c) { con.appendChild(el('option', { value: c.id, text: c.nombre, selected: c.id === A.conexion })); });
    var mod = el('input', { class: 'ar-in', value: A.modelo, placeholder: 'qwen3-embedding-8b', list: 'sbModelos' });
    var lista = el('datalist', { id: 'sbModelos' });
    function modelos() { lista.textContent = ''; var c = D.conexiones.filter(function (x) { return x.id === con.value; })[0]; (c ? c.modelos : []).filter(function (m) { return /embed/i.test(m); }).forEach(function (m) { lista.appendChild(el('option', { value: m })); }); }
    con.onchange = modelos; modelos();
    var dims = el('input', { class: 'ar-in', type: 'number', min: 64, max: 4096, step: 64, value: A.dimensiones });
    var precio = el('input', { class: 'ar-in', type: 'number', min: 0, step: 0.01, value: A.precio });
    var dias = el('input', { class: 'ar-in', type: 'number', min: 1, max: 365, value: A.cacheDias });
    var mbd = el('input', { class: 'ar-in', type: 'number', min: 10, max: 20000, value: A.mbDocente });
    var gbe = el('input', { class: 'ar-in', type: 'number', min: 1, max: 1000, value: A.gbEscuela });
    var err = el('div', { class: 'ar-err' });
    p.appendChild(el('div', { class: 'ar-form', style: 'max-width:760px' }, [
      el('div', { class: 'fila' }, [campo('Conexión para los vectores', con, 'Las conexiones se cargan en Armador IA → Conexiones.'), campo('Modelo de embeddings', mod)]), lista,
      el('div', { class: 'fila' }, [campo('Dimensiones', dims, 'Cambiarlas recalcula todos los vectores.'), campo('US$ por millón de tokens', precio)]),
      el('div', { class: 'fila' }, [campo('Las respuestas guardadas vencen a los (días)', dias), campo('Espacio por docente (MB)', mbd), campo('Espacio por escuela (GB)', gbe)]),
      err,
      el('div', { class: 'ar-pie', style: 'justify-content:flex-start' }, [btn('Guardar ajustes', 'save', async function () {
        try { await api('/superadmin/base/ajustes', { conexion: con.value, modelo: mod.value, dimensiones: dims.value, precio: precio.value, cacheDias: dias.value, mbDocente: mbd.value, gbEscuela: gbe.value }); toast('Ajustes guardados.'); cargar(); }
        catch (e) { err.textContent = e.message; }
      }, 'pri'), btn('Procesar lo ya subido', 'sync', async function (ev) {
        var b = ev.currentTarget; b.disabled = true;
        try { var r = await api('/superadmin/base/procesar', {}); toast(r.dcp + ' DCP y ' + r.cuadernillos + ' cuadernillos sumados a la base.'); cargar(); } catch (e) { err.textContent = e.message; b.disabled = false; }
      })]),
    ]));
  }
  cargar().catch(function (e) { $('sbPanel').textContent = 'No se pudo cargar: ' + e.message; });
})();
