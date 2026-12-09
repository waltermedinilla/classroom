// Superadmin → Centro de IA (routes/superadminIA.js). Todo con textContent.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var q = new URLSearchParams(location.search);

  // Direcciones viejas (/superadmin/armador#tareas, /superadmin/base#provincia…): el servidor redirige
  // a ?viejo=… y el navegador conserva el #pestaña; acá se traduce a la sección nueva.
  if (q.get('viejo')) {
    var h = (location.hash || '').slice(1);
    var MAPA = { armador: { piloto: 'piloto', tareas: 'tareas', trabajos: 'trabajos', fuentes: 'libros', banco: 'banco', biblioteca: 'materias', conexiones: 'conexiones' },
      base: { escuelas: 'base', provincia: 'dcp', libros: 'libros', cache: 'base', ajustes: 'ajustes' } }[q.get('viejo')] || {};
    location.replace('/superadmin/ia?s=' + (MAPA[h] || (q.get('viejo') === 'base' ? 'base' : 'hoy')));
    return;
  }

  function el(tag, a, hijos) {
    var e = document.createElement(tag);
    Object.keys(a || {}).forEach(function (k) {
      var v = a[k]; if (v == null || v === false) return;
      if (k === 'text') e.textContent = v; else if (k === 'class') e.className = v; else if (k.slice(0, 2) === 'on') e[k] = v; else if (k === 'checked') e.checked = !!v; else e.setAttribute(k, v === true ? '' : v);
    });
    (hijos || []).forEach(function (x) { if (x != null && x !== false) e.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); });
    return e;
  }
  var ic = function (n) { return el('span', { class: 'material-symbols-outlined', text: n }); };
  async function api(url, body, form) {
    var o = body === undefined ? {} : { method: 'POST', headers: form ? {} : { 'Content-Type': 'application/json' }, body: form ? body : JSON.stringify(body) };
    var r = await fetch(url, Object.assign({ credentials: 'same-origin' }, o));
    var d = {}; try { d = await r.json(); } catch (e) { /* nada */ }
    if (!r.ok) throw new Error(d.error || 'Error ' + r.status);
    return d;
  }
  var usd = function (n) { return 'US$ ' + (Number(n) || 0).toFixed(2).replace('.', ','); };
  var estado = function (t) { var e = $('iaEstado') || $('ciEstado'); if (e) e.textContent = t; else console.log(t); };
  var irA = function (s, extra) { location.href = '/superadmin/ia?s=' + s + (extra || ''); };

  // ── Uso y topes / Diseños curriculares (lo que era Ideas IA) ──
  var ESC = window.CI_ESC;
  function on(id, fn) { var x = $(id); if (x) fn(x); }
  on('tOk', function (b) { b.onclick = async function () {
    try { await api('/superadmin/ideas/topes', { escuela: ESC, topeDiario: $('tDiario').value, topeMensualUsd: $('tMensual').value, ocrMensualUsd: $('tOcr').value }); estado('Topes guardados.'); } catch (e) { estado(e.message); } }; });
  on('pOk', function (b) { b.onclick = async function () {
    b.disabled = true; try { var d = await api('/superadmin/ideas/procesar', { escuela: ESC }); estado(d.archivos + ' archivos en la fila del motor. Se procesan de a uno, en segundo plano.'); } catch (e) { estado(e.message); b.disabled = false; } }; });
  on('fOk', function (b) { b.onclick = async function () { try { var d = await api('/superadmin/ideas/fichas', { escuela: ESC }); estado(d.fichas + ' fichas nuevas.'); } catch (e) { estado(e.message); } }; });
  on('cForm', function (f) { f.onsubmit = async function (ev) {
    ev.preventDefault(); var fd = new FormData(f); fd.append('escuela', ESC);
    try { await api('/superadmin/ideas/curricular', fd, true); estado('Diseño curricular subido: se procesa en segundo plano y después se suma a la base de la provincia.'); setTimeout(function () { location.reload(); }, 1400); } catch (e) { estado(e.message); } }; });
  on('dlg', function (dlg) {
    $('dCerrar').onclick = function () { dlg.hidden = true; };
    document.querySelectorAll('[data-pedido]').forEach(function (a) { a.onclick = async function (ev) {
      ev.preventDefault();
      var d = await api('/superadmin/ideas/pedido/' + a.getAttribute('data-pedido'));
      $('dTit').textContent = d.docente + ' · ' + d.materia;
      var c = $('dCuerpo'); c.textContent = '';
      (d.conversacion || []).forEach(function (m) {
        c.appendChild(el('div', { style: 'font-size:12px;font-weight:600;margin-top:10px', text: m.rol === 'ia' ? 'Respuesta de la IA' : 'Lo que se mandó a la IA' }));
        var t = m.texto; try { if (m.rol === 'ia') t = JSON.stringify(JSON.parse(m.texto), null, 2); } catch (e) { /* texto */ }
        c.appendChild(el('pre', { text: t }));
      });
      dlg.hidden = false;
    }; });
  });

  // ── Hoy ──
  async function hoy(box) {
    var d;
    try { d = await api('/superadmin/ia/hoy'); } catch (e) { box.textContent = e.message; return; }
    box.textContent = '';
    var K = d.kpis, pct = function (a, b) { return b ? Math.min(100, Math.round(a / b * 100)) : 0; };
    var kp = el('div', { class: 'ar-kpis', style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));margin-bottom:14px' });
    [[usd(K.gastoMes), 'gasto de IA este mes (todas las escuelas)', null], [K.materias + ' / ' + K.materiasPlan, 'materias con cuadernillo en la biblioteca', pct(K.materias, K.materiasPlan)],
      [String(K.revision), 'cuadernillos para revisar', null], [(K.conexiones ? '✓ ' : '') + K.conexionesOk + ' / ' + K.conexiones, 'conexiones funcionando', null]].forEach(function (x) {
      kp.appendChild(el('div', { class: 'ar-k' }, [el('b', { text: x[0] }), el('span', { text: x[1] }), x[2] != null ? el('div', { class: 'ar-prog', style: 'margin-top:6px' }, [el('i', { style: 'width:' + x[2] + '%' })]) : null]));
    });
    box.appendChild(kp);
    box.appendChild(el('h3', { class: 'ci-sub', text: 'Para hacer' }));
    if (!d.items.length) box.appendChild(el('div', { class: 'ar-vacio', text: 'Nada pendiente. 🎉' }));
    else box.appendChild(el('div', { class: 'ci-todo' }, d.items.map(function (x) {
      return el('div', {}, [el('span', { class: 'i ' + x.color }, [ic(x.icono)]), el('span', { class: 'tx' }, [el('b', { text: x.titulo }), x.detalle ? el('small', { text: x.detalle }) : null]),
        el('button', { type: 'button', class: 'ar-btn peq' + (x.tipo === 'revisar' ? ' pri' : ''), onclick: function () { irA(x.ir, (x.escuela ? '&escuela=' + x.escuela : '') + (x.filtro ? '&filtro=' + x.filtro : '')); } }, [x.accion])]);
    })));
    var P = d.piloto;
    var piloto = el('div', { class: 'ci-caja' }, [el('h4', { text: 'El piloto ahora' }),
      el('div', { class: 'ci-fila' }, [el('span', { text: 'Estado' }), el('span', { text: P.encendido ? 'Encendido' : 'Apagado' })]),
      P.escuela ? el('div', { class: 'ci-fila' }, [el('span', { text: 'Escuela' }), el('span', { text: P.escuela })]) : null,
      el('div', { class: 'ci-fila' }, [el('span', { text: 'Trabajando en' }), el('span', { text: P.enCurso ? P.enCurso.nombre + ' · ' + ({ armando: 'armando', controlando: 'controlando el DCP', completando: 'completando (vuelta ' + (P.enCurso.vueltas + 1) + ')' }[P.enCurso.estado] || '') : (P.estadoTexto || '—') })]),
      el('div', { class: 'ci-fila' }, [el('span', { text: 'Hoy' }), el('span', { text: P.hoy + ' de ' + P.maxDia + ' · ' + usd(P.gastoHoy) + ' de ' + usd(P.topeDiaUsd) })]),
      el('div', { style: 'margin-top:8px' }, [el('button', { type: 'button', class: 'ar-btn peq', onclick: function () { irA('piloto'); } }, ['Ir al piloto'])])]);
    var gasto = el('div', { class: 'ci-caja' }, [el('h4', { text: 'Gasto del mes por concepto' })].concat(d.conceptos.map(function (c) { return el('div', { class: 'ci-fila' }, [el('span', { text: c.nombre }), el('span', { text: usd(c.usd) })]); })));
    box.appendChild(el('div', { class: 'ci-dos' }, [piloto, gasto]));
  }

  // ── Cuadernillos por materia ──
  var EST = { biblioteca: ['En la biblioteca', 'ok'], revisar: ['Para revisar', 'am'], piloto: ['Piloto', 'az'], fila: ['En la fila del piloto', ''], frenada: ['Frenada en el piloto', 'no'],
    preparando: ['En preparación', 'am'], pendiente: ['Sin empezar', ''] };
  var FILTROS = [['todas', 'Todas', function () { return true; }], ['revisar', 'Para revisar', function (m) { return m.estado === 'revisar'; }],
    ['biblioteca', 'En la biblioteca', function (m) { return m.estado === 'biblioteca'; }], ['piloto', 'En el piloto', function (m) { return ['piloto', 'fila', 'frenada'].indexOf(m.estado) >= 0; }],
    ['sin', 'Sin empezar', function (m) { return m.estado === 'pendiente' || m.estado === 'preparando'; }]];
  async function materias(box) {
    var esc = box.dataset.escuela, F = q.get('filtro') || 'todas', BUSCA = '';
    if (!esc) { box.textContent = 'No hay escuelas.'; return; }
    var d;
    async function cargar() { d = await api('/superadmin/ia/materias?escuela=' + esc); pintar(); }
    function accion(t, icono, fn, cls) { return el('button', { type: 'button', class: 'ar-btn peq ' + (cls || ''), onclick: fn }, [icono ? ic(icono) : null, t]); }
    function link(t, icono, href) { return el('a', { class: 'ar-btn peq', href: href, target: '_blank', rel: 'noopener' }, [icono ? ic(icono) : null, t]); }
    async function hacer(fn, ok) { try { await fn(); if (ok) estado(ok); await cargar(); } catch (e) { estado(e.message); } }
    function importar(m) {
      var inp = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
      inp.onchange = function () {
        var fd = new FormData(); fd.append('archivo', inp.files[0]); fd.append('escuela', esc); fd.append('plantilla', 'revista');
        if (m) fd.append('planMateria', m.id);
        hacer(function () { return api('/superadmin/ideas/cuadernillos', fd, true); }, 'Cuadernillo importado.');
      };
      document.body.appendChild(inp); inp.click();
    }
    function pintar() {
      box.textContent = '';
      if (!d.escuela.cuadernilloActivo) box.appendChild(el('div', { class: 'ar-avisos' }, [el('div', { class: 'am' }, [ic('warning'), el('span', { text: 'La opción «Cuadernillos» del módulo Ideas está apagada en esta escuela: los docentes no ven la biblioteca. Se prende en Escuelas → Módulos.' })])]));
      var secs = el('div', { class: 'ci-sec' }, [el('b', { text: 'Especialidades de la escuela:' })]);
      d.sectores.forEach(function (s) {
        var c = el('input', { type: 'checkbox', checked: s.activo, onchange: function () {
          var sel = Array.prototype.filter.call(secs.querySelectorAll('input'), function (x) { return x.checked; }).map(function (x) { return x.value; });
          hacer(function () { return api('/superadmin/ideas/plan/sectores', { escuela: esc, sectores: sel }); }, 'Especialidades guardadas.');
        } });
        c.value = s.id;
        secs.appendChild(el('label', { class: 'chk', style: 'display:inline-flex;gap:5px;align-items:center' }, [c, s.nombre]));
      });
      box.appendChild(secs);
      if (!d.materias.length) { box.appendChild(el('div', { class: 'ar-vacio', text: 'Marcá las especialidades de la escuela para ver sus materias.' })); }
      else {
        var chips = el('div', { class: 'ci-chips' });
        FILTROS.forEach(function (f) { var n = d.materias.filter(f[2]).length; chips.appendChild(el('button', { type: 'button', class: f[0] === F ? 'on' : '', onclick: function () { F = f[0]; pintar(); } }, [f[1] + ' (' + n + ')'])); });
        var busca = el('input', { type: 'search', class: 'ci-busca', placeholder: 'Buscar materia…', value: BUSCA });
        busca.oninput = function () { BUSCA = busca.value; dibujarTabla(); };
        box.appendChild(el('div', { style: 'display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center' }, [chips, busca]));
        var cont = el('div'); box.appendChild(cont);
        var dibujarTabla = function () {
          cont.textContent = '';
          var sin = function (x) { return String(x).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
          var lista = d.materias.filter((FILTROS.find(function (f) { return f[0] === F; }) || FILTROS[0])[2]).filter(function (m) { return !BUSCA || sin(m.nombre + ' ' + m.sector).indexOf(sin(BUSCA)) >= 0; });
          if (!lista.length) { cont.appendChild(el('div', { class: 'ar-vacio', text: 'No hay materias con ese filtro.' })); return; }
          var tb = el('tbody');
          lista.forEach(function (m) {
            var E = EST[m.estado] || [m.estado, ''];
            if (m.estado === 'piloto') E = ['Piloto: ' + ({ armando: 'armando', controlando: 'controlando el DCP', completando: 'completando' }[m.pilotoEstado] || m.pilotoEstado), 'az'];
            var rec = el('span', { class: 'ci-rec', title: 'armado → controlado → completado → en la biblioteca' });
            for (var i = 1; i <= 4; i++) rec.appendChild(el('i', { class: m.paso >= i ? (m.paso === 4 ? 'v' : 'h') : '' }));
            var acc = el('div', { class: 'ar-acc' });
            var c = m.cuadernillo;
            if (m.estado === 'revisar') {
              acc.appendChild(link('Revisar', 'edit', '/cuadernillos/' + c.id));
              acc.appendChild(accion('Pasar a la biblioteca', 'library_add_check', function () { hacer(function () { return api('/superadmin/armador/cuadernillos/' + c.id + '/estado', { estado: 'biblioteca' }); }, 'Ya lo ven los docentes de la materia.'); }, 'pri'));
            } else if (m.estado === 'biblioteca') {
              acc.appendChild(link('Abrir', 'edit', '/cuadernillos/' + c.id));
              acc.appendChild(link('Ver', 'visibility', '/cuadernillos/' + c.id + '/ver?clave=1'));
              acc.appendChild(accion('Volver a revisión', 'undo', function () { hacer(function () { return api('/superadmin/armador/cuadernillos/' + c.id + '/estado', { estado: 'revision' }); }, 'Los docentes ya no lo ven.'); }));
            } else if (m.estado === 'piloto' || m.estado === 'fila' || m.estado === 'frenada') {
              acc.appendChild(accion('Ver en el piloto', 'smart_toy', function () { irA('piloto'); }));
            } else {
              if (d.puedeArmar) acc.appendChild(accion('Armar ahora', 'play_arrow', function () { armar(m); }, 'pri'));
              acc.appendChild(accion('Importar', 'upload_file', function () { importar(m); }));
              var bp = accion('', m.preparando ? 'flag_circle' : 'flag', function () { hacer(function () { return api('/superadmin/ideas/plan/preparando', { escuela: esc, materia: m.id, on: !m.preparando }); }, m.preparando ? 'Ya no está en preparación.' : 'Marcada «en preparación»: el piloto la arma primero.'); }, m.preparando ? 'on' : '');
              bp.title = m.preparando ? 'Quitar «en preparación»' : 'Marcar «en preparación» (el piloto la arma primero)';
              acc.appendChild(bp);
            }
            tb.appendChild(el('tr', {}, [
              el('td', {}, [el('b', { text: m.nombre }), el('div', { class: 'ar-meta' }, [el('span', { text: m.sector }), m.dcpUrl ? el('a', { href: m.dcpUrl, target: '_blank', rel: 'noopener', text: 'DCP p. ' + m.pagina }) : el('span', { text: 'DCP p. ' + m.pagina })])]),
              el('td', { text: m.anio + '.°' }), el('td', {}, [rec]),
              el('td', {}, [el('span', { class: 'ar-chip ' + E[1], text: E[0] }), m.pilotoMensaje && m.estado === 'frenada' ? el('div', { class: 'ar-meta', text: m.pilotoMensaje }) : null, m.borradores > 1 ? el('div', { class: 'ar-meta', text: m.borradores + ' borradores para revisar (se muestra el más nuevo)' }) : null]),
              el('td', { text: m.dcp == null ? '—' : m.dcp + ' %' }), el('td', { text: m.docentes ? m.docentes + ' docente' + (m.docentes > 1 ? 's' : '') : '—' }), el('td', {}, [acc])]));
          });
          cont.appendChild(el('div', { class: 'ar-scroll' }, [el('table', { class: 'ar-tabla' }, [el('thead', {}, [el('tr', {}, ['Materia', 'Año', 'Recorrido', 'Estado', 'DCP', 'Lo usan', ''].map(function (x) { return el('th', { text: x }); }))]), tb])]));
          cont.appendChild(el('p', { class: 'ar-ayuda', style: 'margin-top:8px', text: 'Recorrido: armado → controlado → completado → en la biblioteca.' }));
        };
        dibujarTabla();
        var fuentesBox = el('div'); box.appendChild(fuentesBox);
        tarjetaFuentes(fuentesBox);
      }
      // Cuadernillos de la biblioteca sin materia del plan (importados para otras materias).
      box.appendChild(el('h3', { class: 'ci-sub', text: 'Otros cuadernillos de la biblioteca' }));
      if (!d.otros.length) box.appendChild(el('p', { class: 'ar-ayuda', text: 'Ninguno. Los cuadernillos que importás sin materia del plan aparecen acá.' }));
      else {
        var tb2 = el('tbody');
        d.otros.forEach(function (o) {
          var clave = el('input', { class: 'ar-in', value: o.materiaClave || '', style: 'max-width:260px', title: 'Para qué materias de los docentes (separadas por coma)' });
          clave.onchange = function () { hacer(function () { return api('/superadmin/ideas/cuadernillos/' + o.id + '/clave', { materiaClave: clave.value }); }, 'Materias guardadas.'); };
          var quitar = accion('Quitar', 'delete', function () { if (!quitar.dataset.ok) { quitar.dataset.ok = 1; quitar.lastChild.textContent = '¿Seguro?'; return; } hacer(function () { return api('/superadmin/ideas/cuadernillos/' + o.id + '/borrar', {}); }, 'Quitado de la biblioteca.'); }, 'rojo');
          tb2.appendChild(el('tr', {}, [el('td', {}, [el('b', { text: o.titulo }), o.planMateria ? el('div', { class: 'ar-meta', text: o.planMateria }) : null]),
            el('td', {}, [el('span', { class: 'ar-chip ' + (o.estado === 'revision' ? 'am' : 'ok'), text: o.estado === 'revision' ? 'Para revisar' : 'En la biblioteca' })]),
            el('td', {}, [clave]), el('td', { text: o.docentes ? o.docentes + ' docentes' : '—' }),
            el('td', {}, [el('div', { class: 'ar-acc' }, [link('Abrir', 'edit', '/cuadernillos/' + o.id), quitar])])]));
        });
        box.appendChild(el('div', { class: 'ar-scroll' }, [el('table', { class: 'ar-tabla' }, [el('thead', {}, [el('tr', {}, ['Cuadernillo', 'Estado', 'Para qué materias', 'Lo usan', ''].map(function (x) { return el('th', { text: x }); }))]), tb2])]));
      }
      box.appendChild(el('div', { style: 'margin-top:10px' }, [accion('Importar un cuadernillo (.json) sin materia del plan', 'upload_file', function () { importar(null); })]));
      box.appendChild(el('p', { id: 'ciEstado', class: 'ar-ayuda', role: 'status' }));
    }
    // ── Libros y material de cada materia (specs/cuadernillo-fuentes.spec.md) ──
    var F2 = null;
    async function tarjetaFuentes(cont) {
      cont.textContent = '';
      try { if (!F2) F2 = (await api('/superadmin/ia/materias/fuentes?escuela=' + esc)).materias; } catch (e) { cont.appendChild(el('p', { class: 'ar-ayuda', text: e.message })); return; }
      var EV = { util: ['check_circle', 'az', 'Sirve: se recortó al banco'], pendiente: ['hourglass_top', 'am', 'Evaluándose'], descartado: ['block', '', 'Descartado'] };
      var notasDe = function (x) {
        var c = el('div', { class: 'ci-fu' });
        (x.notas || []).forEach(function (n) { c.appendChild(el('a', { class: 'ar-chip am', href: n.url, target: '_blank', rel: 'noopener', title: n.titulo }, [ic('newspaper'), n.sitio + (n.fecha ? ' · ' + window.Fecha.fechaCorta(n.fecha) : '')])); });
        if (!c.childNodes.length) c.appendChild(el('span', { class: 'ar-meta', text: 'Se buscan al armar' }));
        return c;
      };
      var tb = el('tbody'), vacias = [];
      var tiene = function (m) { var x = F2[m.id]; return !!(x && (x.libros.length || x.sugeridos.length || x.material.length || x.disponibles.length || (x.notas || []).length)); };
      // Primero las materias con algo; las vacías van juntas al final, plegadas, para no hacer una lista eterna.
      d.materias.filter(tiene).concat(d.materias.filter(function (m) { return !tiene(m); })).forEach(function (m) {
        var x = F2[m.id] || { libros: [], sugeridos: [], material: [], disponibles: [], docentes: [] };
        var libs = el('div', { class: 'ci-fu' });
        x.libros.forEach(function (l) {
          libs.appendChild(el('div', {}, [el('span', { class: 'ar-chip ok', title: 'Tocá para quitarlo de la materia' , style: 'cursor:pointer', onclick: function () { hacer(function () { F2 = null; return api('/superadmin/ia/materias/libro', { libro: l.id, planMateria: m.id, quitar: true }); }, 'Libro quitado de la materia.'); } }, [ic('menu_book'), l.titulo]),
            el('div', { class: 'ar-meta', text: 'imágenes ' + l.imagenes + ' · capturas ' + l.capturas + ' · ejercicios ' + l.ejercicios })]));
        });
        x.sugeridos.forEach(function (l) {
          libs.appendChild(el('button', { type: 'button', class: 'ar-chip ci-sug', title: 'La ficha lo sugiere para esta materia. Tocá para asignarlo.', onclick: function () { hacer(function () { F2 = null; return api('/superadmin/ia/materias/libro', { libro: l.id, planMateria: m.id }); }, 'Libro asignado a la materia.'); } }, [ic('add'), l.titulo]));
        });
        if (!x.libros.length && !x.sugeridos.length) libs.appendChild(el('span', { class: 'ar-chip no', text: 'Sin libro' }));
        var mat = el('div', { class: 'ci-fu' });
        x.material.forEach(function (f) { var e = EV[f.evaluacion] || EV.pendiente; mat.appendChild(el('span', { class: 'ar-chip ' + e[1], title: e[2] + (f.motivo ? ': ' + f.motivo : '') + (f.docente ? ' · Prof. ' + f.docente : '') + (f.capturas ? ' · ' + f.capturas + ' recortes' : '') + (f.ejercicios ? ' · ' + f.ejercicios + ' ejercicios' : '') }, [ic(e[0]), f.titulo])); });
        x.disponibles.slice(0, 4).forEach(function (f) { mat.appendChild(el('span', { class: 'ar-chip ci-sin', title: 'Adjunto de «' + f.actividad + '»' + (f.docente ? ' · Prof. ' + f.docente : '') + '. Todavía no se procesó.' }, [ic('description'), f.nombre])); });
        if (x.disponibles.length > 4) mat.appendChild(el('span', { class: 'ar-meta', text: '+' + (x.disponibles.length - 4) + ' más' }));
        if (!x.material.length && !x.disponibles.length) mat.appendChild(el('span', { class: 'ar-meta', text: x.cursos && x.cursos.length ? 'No subió archivos' : 'No hay curso con ese nombre' }));
        var pend = x.disponibles.length || x.material.some(function (f) { return f.evaluacion === 'pendiente'; });
        var bt = x.disponibles.length ? accion('Procesar como libro', 'content_cut', function (ev) { ev.currentTarget.disabled = true; hacer(function () { F2 = null; return api('/superadmin/ia/materias/material/procesar', { escuela: esc, planMateria: m.id }); }, 'Trayendo y evaluando el material: lo que sirva se recorta al banco (lo ves en Trabajos).'); }) : (pend ? el('span', { class: 'ar-meta', text: 'Evaluándose…' }) : null);
        var fila = el('tr', {}, [
          el('td', {}, [el('b', { text: m.nombre }), el('div', { class: 'ar-meta', text: m.anio + '.°' + (x.docentes.length ? ' · ' + x.docentes.join(', ') : '') })]),
          el('td', {}, [libs]), el('td', {}, [mat]), el('td', {}, [notasDe(x)]), el('td', {}, [bt])]);
        if (!tiene(m)) { fila.hidden = true; vacias.push(fila); }
        tb.appendChild(fila);
      });
      if (vacias.length) tb.appendChild(el('tr', {}, [el('td', { colspan: '5' }, [el('button', { type: 'button', class: 'ar-btn peq', onclick: function (ev) {
        vacias.forEach(function (f) { f.hidden = false; }); ev.currentTarget.closest('tr').remove(); } }, [ic('expand_more'), 'Ver ' + vacias.length + ' materias sin libros, material ni notas'])])]));
      cont.appendChild(el('div', { class: 'ar-card ci-fuentes' }, [
        el('h4', {}, [ic('auto_stories'), el('span', { text: 'Libros y material de cada materia' })]),
        el('p', { class: 'ar-ayuda', text: 'Lo que el Redactor tiene para armar el cuadernillo de cada materia: los libros asignados y el material que dieron los docentes en sus actividades (nunca las entregas de los alumnos). Las notas de actualidad se buscan al armar, si elegís esa opción.' }),
        el('div', { class: 'ar-scroll' }, [el('table', { class: 'ar-tabla' }, [el('thead', {}, [el('tr', {}, ['Materia', 'Libros asignados', 'Material que dio la o el docente', 'Notas de actualidad', ''].map(function (h) { return el('th', { text: h }); }))]), tb])])]));
    }
    // «Armar ahora» con qué fuentes: libros de la materia y material del profe (notas y otras escuelas, más adelante).
    function armar(m) {
      var x = (F2 && F2[m.id]) || { libros: [], material: [], disponibles: [] };
      var nProfe = x.material.length + x.disponibles.length;
      var fondo = el('div', { class: 'ar-dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Armar el cuadernillo' });
      var cerrarD = function () { fondo.remove(); };
      var op = function (id, icono, titulo, det, on, off) {
        var c = el('input', { type: 'checkbox', id: id, checked: on && !off, disabled: !!off });
        return [c, el('label', { class: 'ci-op' + (off ? ' off' : ''), for: id }, [c, el('span', { class: 'ci-op-ic' }, [ic(icono)]), el('span', {}, [el('b', { text: titulo }), el('small', { text: det })])])];
      };
      var L = op('aLib', 'menu_book', 'Libros de la materia', x.libros.length ? x.libros.map(function (l) { return l.titulo; }).join(', ') : 'No tiene libros asignados: usa el banco general.', true, false);
      var P = op('aProf', 'content_cut', 'Material que dio el profe', nProfe ? nProfe + ' archivo' + (nProfe > 1 ? 's' : '') + ': se evalúan y se recortan antes de armar (si hace falta, espera).' : 'No hay material de esta materia.', nProfe > 0, false);
      var N = op('aNot', 'newspaper', 'Notas de actualidad', 'Hasta 3 notas de sitios de confianza, de los últimos 12 meses, con fuente y fecha. Suma unas 2 consultas a la IA.', false, false);
      var O = op('aOtr', 'school', 'Material de otras escuelas', 'Más adelante.', false, true);
      var err = el('div', { class: 'ar-err' });
      var ok = el('button', { type: 'button', class: 'ar-btn pri', onclick: async function () {
        ok.disabled = true;
        try {
          var r = await api('/superadmin/ia/armar', { escuela: esc, planMateria: m.id, libros: L[0].checked, materialDocente: P[0].checked, notas: N[0].checked });
          cerrarD(); F2 = null;
          estado('Armándose' + (r.aEvaluar ? ': primero se evalúan y recortan ' + r.aEvaluar + ' archivo' + (r.aEvaluar > 1 ? 's' : '') + ' del profe' : '') + '. Lo ves en Trabajos y después queda para revisar.');
          await cargar();
        } catch (e) { err.textContent = e.message; ok.disabled = false; }
      } }, [ic('play_arrow'), 'Armar']);
      fondo.appendChild(el('div', {}, [el('div', { class: 'ar-dlg-cab' }, [el('h3', { text: 'Armar «' + m.nombre + '»' }), el('button', { type: 'button', class: 'ar-btn peq', 'aria-label': 'Cerrar', onclick: cerrarD }, [ic('close')])]),
        el('p', { class: 'ar-ayuda', text: 'El Redactor sigue el temario del DCP. Elegí con qué fuentes lo arma:' }),
        el('div', { class: 'ci-ops' }, [L[1], P[1], N[1], O[1]]), err,
        el('div', { class: 'ar-pie' }, [el('button', { type: 'button', class: 'ar-btn', onclick: cerrarD }, ['Cancelar']), ok])]));
      fondo.onclick = function (ev) { if (ev.target === fondo) cerrarD(); };
      document.body.appendChild(fondo);
    }
    try { await cargar(); } catch (e) { box.textContent = e.message; }
  }

  // ── Temarios del DCP (Diseños curriculares) ───────────────────────────────────────────────
  // Lista de materias con el estado de su temario y un editor por eje. El temario lo usan el Redactor
  // (el índice reparte sus temas entre capítulos) y el Controlador (mide la cobertura contra él).
  var TEM_EST = { listo: ['Listo', 'ok'], editado: ['Corregido a mano', 'az'], cambio: ['El DCP cambió', 'am'], editadoviejo: ['Corregido · el DCP cambió', 'am'],
    sin: ['Sin sacar', ''], sindcp: ['Falta el DCP en PDF', 'no'], sinpdf: ['Listo (sin PDF para comparar)', 'ok'] };
  function temarios(caja) {
    var esc = caja.getAttribute('data-escuela'), qs = '?escuela=' + encodeURIComponent(esc);
    var chipT = function (e) { var x = TEM_EST[e] || [e, '']; return el('span', { class: 'ar-chip ' + x[1], text: x[0] }); };
    async function lista() {
      caja.textContent = ''; caja.appendChild(el('div', { class: 'ar-vacio', text: 'Cargando…' }));
      var d; try { d = await api('/superadmin/armador/temarios' + qs); } catch (e) { caja.textContent = e.message; return; }
      caja.textContent = '';
      var sacados = d.materias.filter(function (m) { return m.temas; }).length;
      var selT = el('select', { class: 'ar-in', style: 'max-width:240px', 'aria-label': 'Tarea con la que se saca' }, d.tareas.map(function (t) { return el('option', { value: t.id, text: t.nombre + ' · ' + t.modelo, selected: t.id === d.tareaSugerida }); }));
      var sacar = async function (body, b) {
        if (!selT.value) return toastCI('Primero creá una tarea Redactor o Controlador (Configuración → Tareas).');
        if (b) b.disabled = true;
        try { var r = await api('/superadmin/armador/temarios-sacar', Object.assign({ escuela: esc, tarea: selT.value }, body)); toastCI(r.lanzados === 1 ? 'Sacando el temario: lo ves arriba, en la barra.' : 'Sacando ' + r.lanzados + ' temarios: lo ves arriba, en la barra.'); if (window.ciBarra) window.ciBarra(); }
        catch (e) { toastCI(e.message); } finally { if (b) b.disabled = false; }
      };
      var bFalt = el('button', { type: 'button', class: 'ar-btn peq', text: 'Sacar los que faltan', onclick: function () { sacar({ faltantes: true }, bFalt); } });
      var card = el('div', { class: 'ar-card ci-tem' }, [
        el('div', { class: 'ci-tem-cab' }, [el('b', { text: 'Temarios por materia' }), el('span', { class: 'ar-meta', text: sacados + ' de ' + d.materias.length + ' sacados' }),
          el('label', { class: 'ar-meta', style: 'margin-left:auto;display:flex;gap:6px;align-items:center' }, ['Con', selT]), bFalt]),
      ]);
      if (!d.materias.length) card.appendChild(el('div', { class: 'ar-vacio', text: 'La escuela no tiene especialidades elegidas (Escuelas → Editar → Ideas con IA).' }));
      var tb = el('tbody');
      d.materias.forEach(function (m) {
        var acc;
        if (m.estado === 'sindcp') acc = el('span', { class: 'ar-meta', text: 'Subí el DCP de la especialidad' });
        else if (m.estado === 'sin') acc = el('button', { type: 'button', class: 'ar-btn peq', text: 'Sacar temario', onclick: function (ev) { sacar({ planMateria: m.planMateria }, ev.currentTarget); } });
        else if (m.estado === 'cambio') acc = el('div', { class: 'ar-acc' }, [el('button', { type: 'button', class: 'ar-btn peq', text: 'Volver a sacar', onclick: function (ev) { sacar({ planMateria: m.planMateria, forzar: true }, ev.currentTarget); } }), el('button', { type: 'button', class: 'ar-btn peq', text: 'Ver', onclick: function () { editor(m.planMateria, selT.value); } })]);
        else acc = el('button', { type: 'button', class: 'ar-btn peq', text: 'Ver y corregir', onclick: function () { editor(m.planMateria, selT.value); } });
        tb.appendChild(el('tr', {}, [
          el('td', {}, [el('b', { text: m.nombre }), el('div', { class: 'ar-esp', text: m.especialidad + ' · ' + m.anio + '.°' })]),
          el('td', {}, [chipT(m.estado)]),
          el('td', { text: m.temas ? m.ejes + ' ejes · ' + m.temas + ' temas' : '—', style: 'white-space:nowrap' }),
          el('td', { style: 'text-align:right' }, [acc]),
        ]));
      });
      if (d.materias.length) card.appendChild(el('div', { class: 'ar-scroll' }, [el('table', { class: 'ar-tabla' }, [el('thead', {}, [el('tr', {}, ['Materia', 'Estado', 'Temas', ''].map(function (h) { return el('th', { text: h }); }))]), tb])]));
      caja.appendChild(card);
    }

    async function editor(pm, tarea) {
      caja.textContent = ''; caja.appendChild(el('div', { class: 'ar-vacio', text: 'Cargando…' }));
      var d; try { d = await api('/superadmin/armador/temarios/' + encodeURIComponent(pm) + qs); } catch (e) { caja.textContent = e.message; return; }
      var ejes = d.temario ? JSON.parse(JSON.stringify(d.temario.ejes)).map(function (e) { return { nombre: e.nombre, temas: e.temas.map(function (x) { return { texto: x.texto, cod: x.codigo }; }) }; }) : [];
      var cob = d.cobertura, sucio = false, abiertos = { 0: true };
      var COB = { cubierto: ['Cubierto', 'ok'], parcial: ['Parcial', 'am'], falta: ['Falta', 'no'] };
      function pintar() {
        caja.textContent = '';
        var card = el('div', { class: 'ar-card ci-tem' });
        card.appendChild(el('div', { class: 'ci-tem-cab' }, [
          el('button', { type: 'button', class: 'ar-btn peq', onclick: function () { if (!sucio || confirm('Tenés cambios sin guardar. ¿Salir igual?')) lista(); } }, [ic('arrow_back'), 'Temarios']),
          el('b', { text: d.nombre + ' · ' + d.especialidad }), chipT(d.estado)]));
        var meta = d.temario ? ('Sacado ' + (d.temario.modelo === 'a mano' ? 'a mano' : 'por ' + d.temario.modelo) + ' el ' + Fecha.diaMesHora(d.temario.sacadoEl) + (d.temario.editado ? ' · corregido a mano el ' + Fecha.diaMesHora(d.temario.editadoEl) : '') + '. ')
          : 'Todavía no se sacó: podés sacarlo con la IA o escribirlo a mano. ';
        card.appendChild(el('div', { class: 'ar-meta', style: 'margin:2px 0 10px', text: meta + 'Lo usan el Redactor para el índice y el Controlador para medir la cobertura.' }));
        if (cob) card.appendChild(el('div', { class: 'ar-meta', style: 'margin-bottom:10px', text: cob.actual ? 'Cobertura según el último control de «' + cob.titulo + '» (' + cob.porcentaje + ' %, ' + Fecha.diaMesHora(cob.fecha) + ').' : 'El último control de «' + cob.titulo + '» se hizo con un temario anterior: volvé a controlar para ver la cobertura de cada tema.' }));
        ejes.forEach(function (e, i) {
          var det = el('details', { class: 'ci-eje', open: !!abiertos[i] });
          det.addEventListener('toggle', function () { abiertos[i] = det.open; });
          var nom = el('input', { class: 'ar-in ci-eje-nom', value: e.nombre, 'aria-label': 'Nombre del eje ' + (i + 1), oninput: function () { e.nombre = nom.value; sucio = true; } });
          det.appendChild(el('summary', {}, [el('b', { text: 'Eje ' + (i + 1) + ' · ' + (e.nombre || 'sin nombre') }), el('span', { class: 'ci-eje-n', text: ' — ' + e.temas.length + (e.temas.length === 1 ? ' tema' : ' temas') })]));
          det.appendChild(el('div', { class: 'ci-eje-fila' }, [nom, el('button', { type: 'button', class: 'ar-btn peq', title: 'Quitar el eje', 'aria-label': 'Quitar el eje', onclick: function () { if (confirm('¿Quitar el eje «' + e.nombre + '» con sus ' + e.temas.length + ' temas?')) { ejes.splice(i, 1); sucio = true; pintar(); } } }, [ic('delete')])]));
          e.temas.forEach(function (x, j) {
            var inp = el('input', { class: 'ar-in', value: x.texto, 'aria-label': 'Tema ' + (i + 1) + '.' + (j + 1), oninput: function () { x.texto = inp.value; sucio = true; } });
            var c = cob && cob.actual && x.cod ? cob.items[x.cod] : null;
            var lab = c ? el('span', { class: 'ar-chip ' + COB[c.estado][1], title: c.donde || '', text: COB[c.estado][0] + (c.capitulo ? ' · cap. ' + c.capitulo : '') }) : el('span');
            det.appendChild(el('div', { class: 'ci-tema' }, [el('span', { class: 'ar-meta', text: (i + 1) + '.' + (j + 1) }), inp, lab,
              el('button', { type: 'button', class: 'ar-btn peq', title: 'Quitar', 'aria-label': 'Quitar el tema', onclick: function () { e.temas.splice(j, 1); sucio = true; pintar(); } }, [ic('delete')])]));
          });
          det.appendChild(el('button', { type: 'button', class: 'ar-btn peq', style: 'margin-top:6px', onclick: function () { e.temas.push({ texto: '' }); sucio = true; abiertos[i] = true; pintar(); var ins = caja.querySelectorAll('.ci-eje')[i].querySelectorAll('.ci-tema input'); if (ins.length) ins[ins.length - 1].focus(); } }, [ic('add'), 'Agregar tema']));
          card.appendChild(det);
        });
        var guardar = el('button', { type: 'button', class: 'ar-btn pri', onclick: async function () {
          try { await api('/superadmin/armador/temarios/' + encodeURIComponent(pm), { escuela: caja.getAttribute('data-escuela'), ejes: ejes.map(function (e) { return { nombre: e.nombre, temas: e.temas.map(function (x) { return x.texto; }) }; }) }); sucio = false; toastCI('Temario guardado.'); editor(pm, tarea); }
          catch (e) { toastCI(e.message); }
        } }, [ic('save'), 'Guardar']);
        var resacar = el('button', { type: 'button', class: 'ar-btn', onclick: async function () {
          if (d.temario && d.temario.editado && !confirm('Este temario está corregido a mano. Si lo volvés a sacar con la IA se pierden tus cambios. ¿Seguir?')) return;
          if (!tarea) return toastCI('Primero creá una tarea Redactor o Controlador (Configuración → Tareas).');
          try { await api('/superadmin/armador/temarios-sacar', { escuela: caja.getAttribute('data-escuela'), tarea: tarea, planMateria: pm, forzar: true }); toastCI('Sacando el temario: lo ves arriba, en la barra.'); if (window.ciBarra) window.ciBarra(); } catch (e) { toastCI(e.message); }
        } }, [ic('auto_awesome'), d.temario ? 'Volver a sacar con la IA' : 'Sacar con la IA']);
        card.appendChild(el('div', { class: 'ar-pie', style: 'margin-top:12px' }, [
          el('button', { type: 'button', class: 'ar-btn', onclick: function () { ejes.push({ nombre: 'Nuevo eje', temas: [{ texto: '' }] }); abiertos[ejes.length - 1] = true; sucio = true; pintar(); } }, [ic('add'), 'Agregar eje']),
          resacar, guardar]));
        caja.appendChild(card);
      }
      pintar();
    }
    lista();
  }
  function toastCI(m) {
    var t = $('ciToast') || document.body.appendChild(el('div', { id: 'ciToast', class: 'ci-toast', role: 'status' }));
    t.textContent = m; t.classList.add('on'); clearTimeout(t._t); t._t = setTimeout(function () { t.classList.remove('on'); }, 4000);
  }

  // ── Barra de estado (todas las secciones) ─────────────────────────────────────────────────
  // Responde «¿está trabajando, se frenó o falló?» sin tener que ir a Trabajos. Cada 4 s mientras
  // hay algo corriendo; cada 10 s si no. El error se puede ocultar (se recuerda en este navegador).
  var OCULTO = 'ciBarraOculto';
  function leerOculto() { try { return localStorage.getItem(OCULTO) || ''; } catch (e) { return ''; } }
  function guardarOculto(id) { try { localStorage.setItem(OCULTO, id); } catch (e) { /* sin almacenamiento */ } }
  function hace(f) {
    if (!f) return '';
    var m = Math.round((Date.now() - new Date(f)) / 60000);
    return m < 1 ? 'recién' : m < 60 ? 'hace ' + m + ' min' : m < 1440 ? 'hace ' + Math.round(m / 60) + ' h' : 'hace ' + Math.round(m / 1440) + ' días';
  }
  var usd2 = function (n) { return 'US$ ' + (Number(n) || 0).toFixed(2).replace('.', ','); };
  var irSec = function (s) { return function () { location.href = '/superadmin/ia?s=' + s; }; };
  function boton(texto, fn) { return el('button', { type: 'button', class: 'ar-btn peq', onclick: fn, text: texto }); }
  function insignia(s, texto, rojo) {
    var a = document.querySelector('.ci-nav a[data-s="' + s + '"]'); if (!a) return;
    var b = a.querySelector('.ci-b.vivo');
    if (!texto) { if (b) b.remove(); return; }
    if (!b) { b = el('span', { class: 'ci-b vivo' }); a.appendChild(b); }
    b.className = 'ci-b vivo' + (rojo ? ' r' : ''); b.textContent = texto;
  }
  var barraT = null;
  async function barra() {
    var caja = $('ciBarra'); if (!caja) return;
    clearTimeout(barraT);
    var d; try { d = await api('/superadmin/ia/estado'); } catch (e) { barraT = setTimeout(barra, 30000); return; }
    var c = d.corriendo, u = d.ultimo, P = d.piloto, tipo, icono, titulo, detalle, acciones = [], progreso = null;
    var queHace = function (t) { return (t.accion === 'completar' ? 'completa' : t.accion === 'temario' ? 'saca el temario de' : t.tipo === 'control_dcp' ? 'controla' : 'arma') + (t.materia ? ' «' + t.materia + '»' : ''); };
    var multiples = null;
    if (c) {
      tipo = 'trab'; icono = 'progress_activity';
      var todos = [c].concat(d.otros || []);
      // Uno por renglón: qué hace, en qué paso va, cuánto lleva y su propio «Cancelar».
      var renglon = function (t) {
        var can = boton('Cancelar', async function () { if (!can.dataset.ok) { can.dataset.ok = 1; can.textContent = '¿Seguro?'; return; } try { await api('/superadmin/armador/trabajos/' + t.id + '/cancelar', {}); barra(); } catch (e) { can.textContent = e.message; } });
        return el('div', { class: 'ci-barra-fila' }, [
          el('div', { class: 'ci-barra-t' }, [el('b', { text: t.tarea + ' ' + queHace(t) + (t.piloto ? ' (piloto)' : '') }),
            el('div', { class: 'ci-barra-d', text: 'Paso ' + Math.min(t.pasos, t.hechos + 1) + ' de ' + t.pasos + (t.paso ? ' · ' + t.paso : '') + ' · empezó ' + hace(t.inicio) + ' · ' + usd2(t.costo) }),
            el('div', { class: 'ar-prog' }, [el('i', { style: 'width:' + Math.max(3, t.avance || 0) + '%' })])]),
          el('div', { class: 'ci-barra-acc' }, [can])]);
      };
      if (todos.length > 1) {
        titulo = 'Trabajando en ' + todos.length + ' cosas a la vez' + (d.enCola ? ' · ' + d.enCola + ' más en espera' : '');
        detalle = ''; multiples = todos.map(renglon);
        acciones.push(boton('Ver', irSec('trabajos')));
      } else {
        titulo = 'Trabajando: ' + c.tarea + ' ' + queHace(c) + (c.piloto ? ' (piloto)' : '');
        detalle = 'Paso ' + Math.min(c.pasos, c.hechos + 1) + ' de ' + c.pasos + (c.paso ? ' · ' + c.paso : '') + ' · empezó ' + hace(c.inicio) + ' · ' + usd2(c.costo) + (d.enCola ? ' · y ' + d.enCola + ' más en espera' : '');
        progreso = c.avance;
        acciones.push(boton('Ver', irSec('trabajos')));
        var can = boton('Cancelar', async function () { if (!can.dataset.ok) { can.dataset.ok = 1; can.textContent = '¿Seguro?'; return; } try { await api('/superadmin/armador/trabajos/' + c.id + '/cancelar', {}); barra(); } catch (e) { can.textContent = e.message; } });
        acciones.push(can);
      }
    } else if (u && u.estado === 'error' && leerOculto() !== u.id && Date.now() - new Date(u.fin || 0) < 2 * 86400000) {
      tipo = 'err'; icono = 'error';
      titulo = 'Falló: ' + u.tarea + ' ' + queHace(u) + ' · ' + u.modelo + ' · ' + hace(u.fin);
      detalle = u.error;
      if (u.piloto) {
        // Del piloto: la materia se reintenta o se saltea en la fila (si no, el piloto la reintenta solo, hasta 3 veces).
        var fila = function (accion, ok) { return async function () { try { await api('/superadmin/armador/piloto/materia', { planMateria: u.planMateria, accion: accion }); guardarOculto(u.id); alertaBarra(ok); setTimeout(barra, 1200); } catch (e) { alertaBarra(e.message); } }; };
        var reintentable = ['fila', 'frenada', 'salteada', 'armando', 'controlando', 'completando'], salteable = ['fila', 'frenada', 'armando', 'controlando', 'completando'];
        if (reintentable.indexOf(d.ultimoEnFila) >= 0) acciones.push(boton('Reintentar la materia', fila('reintentar', 'Listo: el piloto la retoma en unos segundos.')));
        if (salteable.indexOf(d.ultimoEnFila) >= 0) acciones.push(boton('Saltear la materia', fila('saltear', 'Salteada: el piloto sigue con la próxima.')));
        if (['armando', 'controlando', 'completando'].indexOf(d.ultimoEnFila) >= 0) detalle += ' El piloto la vuelve a intentar solo (hasta 3 veces).';
        acciones.push(boton('Ver el piloto', irSec('piloto')));
      } else {
        acciones.push(boton('Reintentar', async function () { try { await api('/superadmin/armador/trabajos/' + u.id + '/repetir', {}); guardarOculto(u.id); barra(); } catch (e) { alertaBarra(e.message); } }));
        acciones.push(boton('Ver qué pasó', irSec('trabajos')));
      }
      acciones.push(boton('Ocultar', function () { guardarOculto(u.id); barra(); }));
    } else if (P.encendido) {
      var pausado = P.pausadoHasta && new Date(P.pausadoHasta) > new Date();
      tipo = 'esp'; icono = 'schedule';
      titulo = pausado ? 'Piloto encendido, en pausa hasta ' + Fecha.diaMesHora(P.pausadoHasta)
        : !P.enHorario ? 'Piloto encendido, esperando su horario (' + String(P.horaDesde).padStart(2, '0') + ':00 a ' + String(P.horaHasta).padStart(2, '0') + ':00)'
        : 'Piloto encendido';
      // estadoTexto lo escribe el piloto en cada vuelta: si está en horario dice por qué no arranca
      // (máximo del día, tope, faltan tareas); «Trabajando…/Armando…» de una vuelta anterior no sirve acá.
      var motivo = P.enHorario && !pausado && !/^(Trabajando|Armando|Esperando su horario)/.test(P.estadoTexto) ? P.estadoTexto : '';
      detalle = (motivo ? motivo + ' ' : '') + (P.fila ? 'Quedan ' + P.fila + ' en la fila.' : 'No quedan materias en la fila.');
      if (P.enHorario && !pausado) {
        if (P.fila && !motivo) { tipo = 'trab'; icono = 'hourglass_top'; titulo = 'Piloto encendido: arranca la próxima materia en unos segundos'; }
        else titulo = 'Piloto encendido, en espera';
      }
      acciones.push(boton('Ajustar', irSec('piloto')));
    } else {
      tipo = 'nada'; icono = 'check_circle';
      titulo = 'Nada en marcha. Piloto apagado.' + (u ? ' Último trabajo: ' + ({ listo: 'listo', error: 'con error', cancelado: 'cancelado' }[u.estado] || u.estado) + ' ' + hace(u.fin) + '.' : '');
      detalle = '';
      acciones.push(boton(P.configurado ? 'Encender piloto' : 'Configurar piloto', P.configurado ? async function () { try { await api('/superadmin/armador/piloto', { encendido: true }); barra(); } catch (e) { alertaBarra(e.message); } } : irSec('piloto')));
    }
    caja.hidden = false; caja.className = 'ci-barra ' + tipo; caja.textContent = '';
    var cuerpo = el('div', { class: 'ci-barra-t' }, [el('b', { text: titulo }), detalle ? el('div', { class: 'ci-barra-d', text: detalle }) : null,
      progreso != null ? el('div', { class: 'ar-prog' }, [el('i', { style: 'width:' + Math.max(3, progreso) + '%' })]) : null,
      multiples ? el('div', { class: 'ci-barra-lista' }, multiples) : null]);
    caja.appendChild(ic(icono)); caja.appendChild(cuerpo); caja.appendChild(el('div', { class: 'ci-barra-acc' }, acciones));
    insignia('trabajos', c ? String(1 + (d.otros || []).length + d.enCola) : (tipo === 'err' ? '!' : ''), tipo === 'err');
    barraT = setTimeout(barra, c || tipo === 'trab' ? 4000 : 10000);
  }
  function alertaBarra(m) { var caja = $('ciBarra'); if (caja) caja.appendChild(el('div', { class: 'ci-barra-d', text: m })); }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) barra(); });
  window.ciBarra = barra;   // armador.js la llama al lanzar o cancelar un trabajo, para no esperar al próximo turno
  barra();

  if ($('ciHoy')) hoy($('ciHoy'));
  if ($('ciMaterias')) materias($('ciMaterias'));
  if ($('ciTemarios')) temarios($('ciTemarios'));
})();
