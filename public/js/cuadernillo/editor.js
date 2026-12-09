// Editor de cuadernillos por bloques (specs/cuadernillo-ia.spec.md, F2–F3; maquetas aprobadas).
// Las páginas las arma CuadRender (mismo código que la impresión). Todo lo que escribe el docente
// se pinta con textContent / value; el render escapa todo salvo **negrita**.
(function () {
  'use strict';
  var yo = document.currentScript, ID = yo.getAttribute('data-id');
  var R = window.CuadRender, BANCO = window.CuadBanco;
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, attrs, hijos) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k]; if (v == null || v === false) return;
      if (k === 'text') e.textContent = v; else if (k === 'class') e.className = v; else if (k === 'value') e.value = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
    });
    (hijos || []).forEach(function (h) { if (h) e.appendChild(typeof h === 'string' ? document.createTextNode(h) : h); });
    return e;
  }
  var ic = function (icono) { return el('span', { class: 'material-symbols-outlined', text: icono }); };
  async function api(url, body, crudo) {
    var o = body === undefined ? {} : crudo ? { method: 'POST', body: body } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
    var r = await fetch(url, o); var d = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(d.error || 'No se pudo.'); return d;
  }
  var toastT;
  function aviso(m, mal) { var t = $('ceToast'); t.textContent = m; t.className = 'ce-toast' + (mal ? ' mal' : ''); t.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, mal ? 6000 : 3000); }
  function estado(m) { $('ceEstado').textContent = m; }

  var D = null, sel = null, ocupado = false;
  var TIPO_NOMBRE = { texto: 'Texto', subtitulo: 'Subtítulo', definicion: 'Definición', clave: 'Idea clave', cuidado: '¡Cuidado!', dato: 'Dato curioso', ejemplo: 'Ejemplo resuelto', formula: 'Fórmula', tabla: 'Tabla', conceptos: 'Conceptos', diagrama: 'Dibujo', imagen: 'Imagen', separador: 'Separador', actividad: 'Actividad', capitulo: 'Capítulo', nota: 'Nota para el docente', columnas: 'Columnas', linea: 'Línea de tiempo', checklist: 'Lista para tildar', recorte: 'Recorte del material del profe', noticia: 'Nota de actualidad' };
  // Íconos por tipo (el nombre termina en _ICONOS para que tools/iconos.js los encuentre).
  var TIPO_ICONOS = {
    texto: 'notes', subtitulo: 'title', definicion: 'push_pin', clave: 'key', cuidado: 'warning', dato: 'lightbulb', ejemplo: 'task_alt', formula: 'function', tabla: 'table', conceptos: 'grid_view', diagrama: 'category', imagen: 'image', separador: 'horizontal_rule', nota: 'sticky_note_2', columnas: 'view_column', linea: 'timeline', checklist: 'checklist', recorte: 'content_cut', noticia: 'newspaper', actividad: 'edit_square', capitulo: 'bookmark', vf: 'rule', completar: 'edit_note', multiple: 'checklist', unir: 'swap_horiz', caso: 'search', esquema: 'schema', ordenar: 'format_list_numbered', codigo: 'terminal', desarrollo: 'notes'
};
  var ICONO_TIPO = TIPO_ICONOS;

  // ── Búsqueda en las piezas (igual que services/cuadernillo.js → buscar) ──
  function buscar(id) {
    var C = D.piezas;
    for (var ci = 0; ci < C.capitulos.length; ci++) {
      var cap = C.capitulos[ci];
      if (cap.id === id) return { tipo: 'capitulo', cap: cap };
      for (var bi = 0; bi < cap.bloques.length; bi++) {
        var b = cap.bloques[bi];
        if (b.id === id) return { tipo: 'bloque', cap: cap, bloque: b, bi: bi };
        if (b.tipo === 'actividad') for (var ei = 0; ei < b.ejercicios.length; ei++) if (b.ejercicios[ei].id === id) return { tipo: 'ejercicio', cap: cap, bloque: b, ejercicio: b.ejercicios[ei], ei: ei };
      }
    }
    return null;
  }

  // ── Pintar las páginas ──
  function pintar() {
    var hojas = $('ceHojas'), centro = $('ceCentro'), scroll = centro.scrollTop;
    hojas.textContent = '';
    var C = D.piezas;
    hojas.insertAdjacentHTML('beforeend', R.portada(C) + R.indice(C) + '<div id="flujo">' + R.piezasHTML(C, { clave: false, editor: true }) + '</div>');   // HTML del render (escapado)
    var r = R.paginar(document, { materia: C.materia, sector: C.sector, capitulos: C.capitulos.map(function (c) { return c.titulo; }), destino: hojas });
    var fl = $('flujo'); if (fl) fl.remove();
    $('cePags').textContent = r.total;
    // Botones «+» entre piezas y marca de la selección.
    hojas.querySelectorAll('.pz').forEach(function (p) {
      if (p.dataset.tipo === 'cierre') return;
      p.appendChild(el('button', { class: 'ce-mas', type: 'button', title: 'Agregar aquí', onclick: function (ev) { ev.stopPropagation(); abrirMenu(p, this); } }, [ic('add'), el('span', { text: 'Agregar aquí' })]));
      if (p.classList.contains('oculto')) p.appendChild(el('span', { class: 'ce-oc', text: 'Solo para el docente' }));
      else if (p.dataset.tipo === 'nota') p.appendChild(el('span', { class: 'ce-oc', text: 'Solo en la edición del docente' }));
    });
    miniaturas();
    centro.scrollTop = scroll;
    marcar();
  }

  function miniaturas() {
    var m = $('ceMini'); m.textContent = '';
    document.querySelectorAll('#ceHojas .pg').forEach(function (pg, i) {
      var cab = pg.querySelector('.cab'), act = pg.querySelector('.act');
      var color = cab ? getComputedStyle(cab).backgroundColor : act ? '#7c3aed' : '#d6c3a5';
      m.appendChild(el('button', { type: 'button', class: 'ce-mp', title: 'Página ' + (i + 1), onclick: function () { pg.scrollIntoView({ behavior: 'smooth', block: 'start' }); } },
        [el('i', { style: 'background:' + color }), el('i'), el('i', { class: 'c' }), el('span', { text: String(i + 1) })]));
    });
  }

  function zoom() {
    var w = $('ceCentro').clientWidth - 32, z = Math.min(1, w / 794);
    $('ceHojas').style.zoom = z;
  }

  // ── Selección ──
  function idDe(p) { return p.dataset.e || p.dataset.b; }
  function seleccionar(id) { sel = id; marcar(); panel(); setTimeout(posicionarBarra, 30); }
  function marcar() {
    var tb = $('ceTb');
    document.querySelectorAll('#ceHojas .pz.sel').forEach(function (p) { p.classList.remove('sel'); });
    if (!sel) { tb.hidden = true; return; }
    var x = buscar(sel);
    if (!x) { sel = null; tb.hidden = true; panel(); return; }
    var piezas = [].slice.call(document.querySelectorAll('#ceHojas .pz')).filter(function (p) { return idDe(p) === sel || (x.tipo === 'bloque' && x.bloque.tipo === 'actividad' && p.dataset.b === sel && !p.dataset.e); });
    piezas.forEach(function (p) { p.classList.add('sel'); });
    if (piezas[0]) { barra(x, piezas[0]); } else tb.hidden = true;
  }
  function posicionarBarra() {
    var p = document.querySelector('#ceHojas .pz.sel'), tb = $('ceTb');
    if (!p || tb.hidden) return;
    if (window.innerWidth <= 860) {   // celular: la barra va justo arriba del panel que sube desde abajo
      var hoja = $('cePanel').getBoundingClientRect();
      tb.style.top = Math.max(64, hoja.top - tb.offsetHeight - 8) + 'px'; tb.style.left = '8px'; return;
    }
    var r = p.getBoundingClientRect(), c = $('ceCentro').getBoundingClientRect();
    var top = Math.max(c.top + 4, r.top - tb.offsetHeight - 6);
    tb.style.top = top + 'px'; tb.style.left = Math.max(c.left + 4, Math.min(r.right - tb.offsetWidth, c.right - tb.offsetWidth - 8)) + 'px';
  }
  function barra(x, pieza) {
    var tb = $('ceTb'); tb.textContent = '';
    var nombre = x.tipo === 'ejercicio' ? D.tiposEj[x.ejercicio.tipo] : TIPO_NOMBRE[x.tipo === 'capitulo' ? 'capitulo' : x.bloque.tipo];
    tb.appendChild(el('span', { class: 'ce-tbn' }, [ic(ICONO_TIPO[x.tipo === 'ejercicio' ? x.ejercicio.tipo : x.tipo === 'capitulo' ? 'capitulo' : x.bloque.tipo] || 'edit'), nombre]));
    if (x.tipo !== 'capitulo') {
      var iaOk = D.ia && (x.tipo === 'ejercicio' || ['texto', 'subtitulo', 'definicion', 'clave', 'cuidado', 'dato', 'ejemplo', 'formula', 'tabla', 'conceptos'].indexOf(x.bloque.tipo) >= 0);
      if (iaOk) tb.appendChild(el('button', { type: 'button', class: 'pri', onclick: function () { ia('rehacer', sel); } }, [ic('auto_awesome'), 'Rehacer con IA']));
      tb.appendChild(el('button', { type: 'button', title: 'Duplicar', onclick: function () { op({ op: 'duplicar', id: sel }); } }, [ic('content_copy')]));
      tb.appendChild(el('button', { type: 'button', title: 'Subir', onclick: function () { op({ op: 'mover', id: sel, dir: -1 }); } }, [ic('arrow_upward')]));
      tb.appendChild(el('button', { type: 'button', title: 'Bajar', onclick: function () { op({ op: 'mover', id: sel, dir: 1 }); } }, [ic('arrow_downward')]));
      tb.appendChild(el('button', { type: 'button', class: 'del', title: 'Borrar', onclick: function () { borrar(); } }, [ic('delete')]));
    }
    tb.hidden = false; posicionarBarra();
  }
  function borrar() {
    var b = document.querySelector('#ceTb .del');
    if (!b.dataset.ok) { b.dataset.ok = '1'; b.classList.add('confirmar'); b.title = 'Tocá de nuevo para borrar'; aviso('Tocá el tacho de nuevo para borrar.'); return; }
    var id = sel; sel = null; op({ op: 'borrar', id: id });
  }

  // ── Operaciones ──
  async function op(body, reseleccionar) {
    if (ocupado) return; ocupado = true; estado('Guardando…');
    try {
      var r = await api('/cuadernillos/' + ID + '/op', body);
      D.piezas = r.piezas; D.historial++;
      if (reseleccionar !== false) sel = r.nuevo || (body.op === 'borrar' ? null : sel);
      pintar(); panel(); estado('Guardado');
      if (r.nuevo) irA(r.nuevo);
      return r;
    } catch (e) { estado('Sin guardar'); aviso(e.message, true); } finally { ocupado = false; }
  }
  async function ia(accion, id, extra) {
    if (ocupado) return; ocupado = true; estado('La IA está escribiendo…'); aviso('La IA está escribiendo… (puede tardar hasta un minuto)');
    document.body.classList.add('ce-ia');
    try {
      var r = await api('/cuadernillos/' + ID + '/ia', Object.assign({ accion: accion, id: id }, extra || {}));
      D.piezas = r.piezas; D.quedan = r.quedan; D.historial++;
      sel = r.nuevo || id; pintar(); panel(); estado('Guardado'); aviso('Listo. Si no te gusta, tocá Deshacer.'); irA(sel);
    } catch (e) { estado('Guardado'); aviso(e.message, true); } finally { ocupado = false; document.body.classList.remove('ce-ia'); }
  }
  function irA(id) {
    var p = [].slice.call(document.querySelectorAll('#ceHojas .pz')).filter(function (q) { return idDe(q) === id; })[0];
    if (p) p.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(posicionarBarra, 400);
  }

  // ── Panel derecho ──
  var lbl = function (t) { return el('div', { class: 'ce-lbl', text: t }); };
  function campo(nombre, valor, o) {
    o = o || {};
    var e = o.area ? el('textarea', { class: 'ce-in', rows: o.rows || 4, maxlength: o.max || 2500, placeholder: o.ph || '' }) : el('input', { class: 'ce-in', maxlength: o.max || 300, placeholder: o.ph || '' });
    e.value = valor == null ? '' : valor; e.dataset.campo = nombre; return e;
  }
  function seg(opciones, actual, fn) {
    return el('div', { class: 'ce-seg' }, opciones.map(function (o) { return el('button', { type: 'button', class: o[0] === actual ? 'on' : '', text: o[1], onclick: function () { fn(o[0]); } }); }));
  }
  function nota(t, icono) { return el('div', { class: 'ce-nota' }, [ic(icono || 'info'), el('span', { text: t })]); }
  function botonIA(texto, fn, icono) { return el('button', { type: 'button', class: 'ce-btn' + (D.ia && D.quedan ? '' : ' off'), disabled: !(D.ia && D.quedan), onclick: fn }, [ic(icono || 'auto_awesome'), texto]); }
  var lineasA = function (s) { return String(s || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean); };
  var pares = function (s) { return lineasA(s).map(function (l) { var i = l.indexOf('|'); return i < 0 ? [l, ''] : [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }); };

  function panel() {
    var p = $('cePanel'); p.textContent = '';
    document.body.classList.toggle('ce-con-sel', !!sel);
    if (!sel) {
      p.appendChild(el('h2', {}, [ic('touch_app'), 'Tocá cualquier parte']));
      p.appendChild(el('p', { class: 'ce-sub', text: 'Tocá un texto, un recuadro, un dibujo o un ejercicio para cambiarlo. Con «+ Agregar aquí» (aparece al pasar por encima) sumás texto, imágenes, dibujos, separadores, recuadros, tablas, ejercicios o le pedís algo a la IA.' }));
      p.appendChild(nota('Todo se guarda solo. Si algo no te gusta, tocá Deshacer. Las respuestas, las notas y lo marcado «Solo para el docente» nunca salen en la edición del alumno: miralos en «Edición del docente».', 'lock'));
      if (D.ia) p.appendChild(nota('Hoy te quedan ' + D.quedan + ' pedidos a la IA. Cada ayuda es un pedido chico.', 'savings'));
      return;
    }
    var x = buscar(sel);
    if (!x) return;
    var cerrar = el('button', { type: 'button', class: 'ce-ib ce-x', title: 'Cerrar', onclick: function () { seleccionar(null); } }, [ic('close')]);
    if (x.tipo === 'capitulo') return panelCapitulo(p, x, cerrar);
    if (x.tipo === 'ejercicio') return panelEjercicio(p, x, cerrar);
    var b = x.bloque;
    p.appendChild(el('h2', {}, [ic(ICONO_TIPO[b.tipo] || 'edit'), TIPO_NOMBRE[b.tipo] || b.tipo, cerrar]));
    p.appendChild(el('div', { class: 'ce-sub', text: 'Capítulo: ' + x.cap.titulo }));
    var form = el('div', { class: 'ce-form' }); p.appendChild(form);
    var guardar = function (nuevo) { op({ op: 'reemplazar', id: b.id, nuevo: Object.assign({}, b, nuevo) }); };
    var botonGuardar = function (fn) { return el('button', { type: 'button', class: 'ce-btn pri', onclick: fn }, [ic('check'), 'Guardar']); };
    var t;
    switch (b.tipo) {
      case 'texto': case 'subtitulo': case 'clave': case 'cuidado': case 'dato': case 'definicion': case 'nota': {
        var term = b.tipo === 'definicion' ? campo('termino', b.termino, { ph: 'Término', max: 120 }) : null;
        t = campo('texto', b.texto, { area: b.tipo !== 'subtitulo', rows: 6, max: b.tipo === 'subtitulo' ? 140 : 2500 });
        if (term) { form.appendChild(lbl('Término')); form.appendChild(term); }
        form.appendChild(lbl('Texto')); form.appendChild(t);
        form.appendChild(el('div', { class: 'ce-ayuda', text: 'Para resaltar, escribí **así**.' }));
        form.appendChild(botonGuardar(function () { guardar({ texto: t.value, termino: term ? term.value : undefined }); }));
        if (['clave', 'cuidado', 'dato', 'definicion'].indexOf(b.tipo) >= 0) {
          p.appendChild(lbl('Tipo de recuadro'));
          p.appendChild(seg([['definicion', 'Definición'], ['clave', 'Idea clave'], ['cuidado', '¡Cuidado!'], ['dato', 'Dato curioso']], b.tipo, function (k) { op({ op: 'ajustar', id: b.id, opciones: { tipoRecuadro: k } }); }));
          p.appendChild(lbl('Color del recuadro'));
          p.appendChild(el('div', { class: 'ce-colores' }, [el('button', { type: 'button', class: 'c-auto' + (!b.color ? ' on' : ''), title: 'Automático', onclick: function () { op({ op: 'ajustar', id: b.id, opciones: { color: null } }); } }, ['A'])].concat(D.colores.map(function (c) {
            return el('button', { type: 'button', class: 'c-' + c + (b.color === c ? ' on' : ''), title: c, onclick: function () { op({ op: 'ajustar', id: b.id, opciones: { color: c } }); } });
          }))));
        }
        ayudasTexto(p, b);
        break;
      }
      case 'ejemplo': {
        var ti = campo('titulo', b.titulo, { max: 140 }), pa = campo('pasos', b.pasos.join('\n'), { area: true, rows: 7 }), re = campo('resultado', b.resultado, { area: true, rows: 3, max: 800 });
        form.appendChild(lbl('Título')); form.appendChild(ti); form.appendChild(lbl('Pasos (uno por renglón)')); form.appendChild(pa); form.appendChild(lbl('Resultado')); form.appendChild(re);
        form.appendChild(botonGuardar(function () { guardar({ titulo: ti.value, pasos: lineasA(pa.value), resultado: re.value }); }));
        ayudasTexto(p, b); break;
      }
      case 'formula': {
        var ex = campo('expresion', b.expresion, { max: 160 }), dn = campo('donde', b.donde.map(function (d) { return d[0] + ' | ' + d[1]; }).join('\n'), { area: true, rows: 5 });
        form.appendChild(lbl('Fórmula')); form.appendChild(ex); form.appendChild(lbl('Dónde (símbolo | significado, uno por renglón)')); form.appendChild(dn);
        form.appendChild(botonGuardar(function () { guardar({ expresion: ex.value, donde: pares(dn.value) }); })); break;
      }
      case 'tabla': {
        var tt = campo('titulo', b.titulo, { max: 160 }), cu = campo('tabla', [b.columnas.join(' | ')].concat(b.filas.map(function (f) { return f.join(' | '); })).join('\n'), { area: true, rows: 8, max: 5000 });
        form.appendChild(lbl('Título')); form.appendChild(tt); form.appendChild(lbl('Celdas: la primera línea son los títulos; separá las columnas con |')); form.appendChild(cu);
        form.appendChild(botonGuardar(function () { var l = lineasA(cu.value).map(function (r) { return r.split('|').map(function (c) { return c.trim(); }); }); guardar({ titulo: tt.value, columnas: l[0] || [], filas: l.slice(1) }); })); break;
      }
      case 'conceptos': {
        var cc = campo('items', b.items.map(function (i) { return i.termino + ' | ' + i.texto; }).join('\n'), { area: true, rows: 8, max: 3000 });
        form.appendChild(lbl('Conceptos (término | explicación, uno por renglón)')); form.appendChild(cc);
        form.appendChild(botonGuardar(function () { guardar({ items: pares(cc.value).map(function (pp, i) { return { termino: pp[0], texto: pp[1], icono: (b.items[i] || {}).icono }; }) }); })); break;
      }
      case 'columnas': {
        var ct = campo('titulo', b.titulo, { max: 140 }), ci2 = campo('items', b.items.map(function (i) { return i.titulo + ' | ' + i.texto; }).join('\n'), { area: true, rows: 5, max: 2000 });
        form.appendChild(lbl('Título (opcional)')); form.appendChild(ct); form.appendChild(lbl('Columnas: 2 o 3 renglones, «título | texto»')); form.appendChild(ci2);
        form.appendChild(botonGuardar(function () { guardar({ titulo: ct.value, items: pares(ci2.value).map(function (pp) { return { titulo: pp[0], texto: pp[1] }; }) }); })); break;
      }
      case 'linea': {
        var lt = campo('titulo', b.titulo, { max: 140 }), modo = b.modo;
        var lh = campo('hitos', b.hitos.map(function (h) { return [h.fecha, h.titulo, h.texto].join(' | '); }).join('\n'), { area: true, rows: 7, max: 3000 });
        form.appendChild(lbl('Título (opcional)')); form.appendChild(lt);
        form.appendChild(seg([['horizontal', 'Horizontal (pasos)'], ['vertical', 'Vertical (historia)']], modo, function (k) { modo = k; form.querySelectorAll('.ce-seg button').forEach(function (x, i) { x.classList.toggle('on', i === (k === 'horizontal' ? 0 : 1)); }); }));
        form.appendChild(lbl('Hitos: uno por renglón, «fecha u hora | título | texto»')); form.appendChild(lh);
        form.appendChild(botonGuardar(function () { guardar({ titulo: lt.value, modo: modo, hitos: lineasA(lh.value).map(function (r) { var c = r.split('|').map(function (x) { return x.trim(); }); return { fecha: c[0] || '', titulo: c[1] || '', texto: c.slice(2).join(' | ') }; }) }); })); break;
      }
      case 'checklist': {
        var kt = campo('titulo', b.titulo, { max: 140 }), ki = campo('items', b.items.join('\n'), { area: true, rows: 6, max: 2000 });
        form.appendChild(lbl('Título (opcional)')); form.appendChild(kt); form.appendChild(lbl('Cosas para tildar, una por renglón')); form.appendChild(ki);
        form.appendChild(botonGuardar(function () { guardar({ titulo: kt.value, items: lineasA(ki.value) }); })); break;
      }
      case 'diagrama': {
        var ep = campo('epigrafe', b.epigrafe, { max: 240 });
        form.appendChild(lbl('Epígrafe')); form.appendChild(ep);
        form.appendChild(botonGuardar(function () { guardar({ epigrafe: ep.value }); }));
        form.appendChild(botonIA('Que la IA escriba el epígrafe', function () { ia('epigrafe', b.id); }));
        p.appendChild(lbl('Cambiar el dibujo')); p.appendChild(gridBanco(function (k) { guardar({ dibujo: k }); }, b.dibujo));
        break;
      }
      case 'imagen': {
        var ei = campo('epigrafe', b.epigrafe, { max: 240 });
        form.appendChild(lbl('Epígrafe')); form.appendChild(ei);
        form.appendChild(botonGuardar(function () { guardar({ epigrafe: ei.value }); }));
        form.appendChild(botonIA('Que la IA escriba el epígrafe', function () { ia('epigrafe', b.id); }));
        p.appendChild(lbl('Cambiar la imagen'));
        p.appendChild(el('div', { class: 'ce-acc' }, [el('button', { type: 'button', class: 'ce-btn', onclick: function () { subirImagen(function (img) { guardar({ url: img.url, ancho: img.ancho, alto: img.alto }); }); } }, [ic('upload'), 'Subir de mi compu o celular'])]));
        p.appendChild(nota('Antes de publicar, revisá que las fotos no muestren caras de alumnos sin autorización ni datos personales. Las imágenes no se mandan a la IA.', 'shield'));
        break;
      }
      case 'recorte': {
        var rt = campo('titulo', b.titulo, { max: 80 }), rc = campo('consigna', b.consigna, { area: true, rows: 3, max: 600 });
        form.appendChild(lbl('Título')); form.appendChild(rt); form.appendChild(lbl('Consigna (opcional)')); form.appendChild(rc);
        form.appendChild(botonGuardar(function () { guardar({ titulo: rt.value, consigna: rc.value }); }));
        p.appendChild(nota('Se muestra tal cual lo dio el profe. Cita: ' + (b.cita || 'sin datos'), 'content_cut'));
        break;
      }
      case 'noticia': {
        // Lo citado de la nota no se edita (es textual); sí la pregunta para pensar.
        var np = campo('pregunta', b.pregunta, { area: true, rows: 3, max: 400 });
        form.appendChild(lbl('Para pensar')); form.appendChild(np);
        form.appendChild(botonGuardar(function () { guardar({ pregunta: np.value }); }));
        p.appendChild(nota('Cita textual de ' + (b.sitio || 'la nota') + (b.fecha ? ' (' + b.fecha.split('-').reverse().join('/') + ')' : '') + ': el título, la bajada y el párrafo no se cambian.', 'newspaper'));
        break;
      }
      case 'separador':
        form.appendChild(lbl('Estilo'));
        form.appendChild(seg([['linea', 'Línea'], ['puntos', 'Puntos'], ['espacio', 'Espacio']], b.estilo, function (k) { guardar({ estilo: k }); })); break;
      case 'actividad': {
        var at = campo('titulo', b.titulo, { max: 160 });
        form.appendChild(lbl('Título de la actividad')); form.appendChild(at);
        form.appendChild(botonGuardar(function () { op({ op: 'reemplazar', id: b.id, nuevo: { tipo: 'actividad', titulo: at.value } }); }));
        p.appendChild(nota('Para cambiar un ejercicio, tocalo. Para sumar uno, usá «+ Agregar aquí» → Ejercicio.', 'info'));
        break;
      }
    }
    opcionesBloque(p, b);
  }

  function ayudasTexto(p, b) {
    if (!D.ia) return;
    p.appendChild(lbl('Ayuda de la IA'));
    var acc = [{ a: 'simplificar', t: 'Simplificar', icono: 'compress' }, { a: 'ampliar', t: 'Ampliar', icono: 'expand' }, { a: 'ejemplo', t: 'Agregar un ejemplo', icono: 'lightbulb' },
      { a: 'adaptar', t: 'Para un año más chico', icono: 'school' }, { a: 'vinetas', t: 'Pasar a viñetas', icono: 'format_list_bulleted' }, { a: 'ortografia', t: 'Corregir ortografía', icono: 'spellcheck' }];
    p.appendChild(el('div', { class: 'ce-chips' }, acc.map(function (x) { return el('button', { type: 'button', disabled: !D.quedan, onclick: function () { ia(x.a, b.id); } }, [ic(x.icono), x.t]); })));
  }

  function opcionesBloque(p, b) {
    p.appendChild(lbl('Tamaño y ubicación'));
    var tam = typeof b.tamano === 'number' ? b.tamano : ({ S: 40, M: 65, L: 100 }[b.tamano] || (b.tipo === 'imagen' ? 65 : 100));
    p.appendChild(seg([['S', 'Chico'], ['M', 'Mediano'], ['L', 'Ancho completo']], ({ 40: 'S', 65: 'M', 100: 'L' })[tam] || '', function (k) { op({ op: 'ajustar', id: b.id, opciones: { tamano: k } }); }));
    var rg = el('input', { type: 'range', min: 20, max: 100, step: 5, value: tam, class: 'ce-rango', 'aria-label': 'Tamaño' }), vv = el('span', { text: tam + ' %' });
    rg.oninput = function () { vv.textContent = rg.value + ' %'; };
    rg.onchange = function () { op({ op: 'ajustar', id: b.id, opciones: { tamano: Number(rg.value) } }); };
    p.appendChild(el('div', { class: 'ce-rg' }, [el('span', { text: 'o arrastrá:' }), rg, vv]));
    p.appendChild(seg([['izq', 'Izquierda'], ['centro', 'Centrado'], ['der', 'Derecha']], b.alinear || 'centro', function (k) { op({ op: 'ajustar', id: b.id, opciones: { alinear: k } }); }));
    if (tam <= 60) p.appendChild(el('div', { class: 'ce-ayuda', text: 'A la izquierda o a la derecha, el texto que sigue se acomoda al lado.' }));
    p.appendChild(lbl('Más opciones'));
    p.appendChild(el('div', { class: 'ce-chips' }, [
      el('button', { type: 'button', class: b.hojaNueva ? 'on' : '', onclick: function () { op({ op: 'ajustar', id: b.id, opciones: { hojaNueva: !b.hojaNueva } }); } }, [ic('insert_page_break'), b.hojaNueva ? 'Empieza en hoja nueva ✓' : 'Empezar en hoja nueva']),
      el('button', { type: 'button', class: b.oculto ? 'on' : '', onclick: function () { op({ op: 'ajustar', id: b.id, opciones: { oculto: !b.oculto } }); } }, [ic(b.oculto ? 'visibility' : 'visibility_off'), b.oculto ? 'Mostrar también al alumno' : 'Solo para el docente']),
    ]));
  }

  function panelCapitulo(p, x, cerrar) {
    p.appendChild(el('h2', {}, [ic('bookmark'), 'Capítulo', cerrar]));
    var ti = campo('titulo', x.cap.titulo, { max: 140 }), it = campo('intro', x.cap.intro, { area: true, rows: 5, max: 700 });
    p.appendChild(lbl('Título')); p.appendChild(ti); p.appendChild(lbl('Introducción')); p.appendChild(it);
    p.appendChild(el('button', { type: 'button', class: 'ce-btn pri', onclick: function () { op({ op: 'reemplazar', id: x.cap.id, nuevo: { titulo: ti.value, intro: it.value } }); } }, [ic('check'), 'Guardar']));
  }

  // ── Ejercicios ──
  var VACIO = {
    vf: function () { return { afirmacion: 'Escribí la afirmación.', respuesta: true }; },
    completar: function () { return { texto: 'Escribí la frase con ______ donde va la respuesta.', respuesta: 'respuesta' }; },
    multiple: function () { return { pregunta: 'Escribí la pregunta.', opciones: ['Opción 1', 'Opción 2', 'Opción 3'], correcta: 0 }; },
    unir: function () { return { pares: [['Concepto 1', 'Significado 1'], ['Concepto 2', 'Significado 2'], ['Concepto 3', 'Significado 3']] }; },
    caso: function () { return { situacion: 'Describí la situación.', preguntas: ['Primera pregunta'], respuesta: 'Respuesta esperada.' }; },
    esquema: function () { return { dibujo: 'placa', consigna: 'Escribí el nombre de cada parte numerada.' }; },
    ordenar: function () { return { consigna: 'Numerá los pasos en el orden correcto.', pasos: ['Primer paso', 'Segundo paso', 'Tercer paso'] }; },
    codigo: function () { return { codigo: 'print("Hola")', respuesta: 'Hola' }; },
    desarrollo: function () { return { pregunta: 'Escribí la consigna.', respuesta: 'Respuesta esperada.' }; },
  };
  function resumenItem(tipo, i) {
    switch (tipo) {
      case 'vf': return [i.afirmacion, '✓ ' + (i.respuesta ? 'Verdadero' : 'Falso')];
      case 'completar': return [i.texto, '✓ ' + i.respuesta];
      case 'multiple': return [i.pregunta, '✓ ' + (i.opciones[i.correcta] || '')];
      case 'unir': return [i.pares.map(function (p) { return p[0]; }).join(' · '), '✓ ' + i.pares.length + ' pares'];
      case 'caso': return [i.situacion, '✓ ' + i.preguntas.length + ' preguntas'];
      case 'esquema': return [i.consigna, '✓ dibujo: ' + i.dibujo];
      case 'ordenar': return [i.consigna, '✓ ' + i.pasos.length + ' pasos'];
      case 'codigo': return [i.codigo, '✓ ' + i.respuesta];
      case 'desarrollo': return [i.pregunta, '✓ ' + i.respuesta];
    }
    return ['', ''];
  }
  function formItem(tipo, i, listo) {
    var f = el('div', { class: 'ce-itf' }), g;
    switch (tipo) {
      case 'vf': { var a = campo('a', i.afirmacion, { area: true, rows: 2, max: 300 }); var v = seg([['V', 'Verdadero'], ['F', 'Falso']], i.respuesta ? 'V' : 'F', function (k) { i.respuesta = k === 'V'; v.querySelectorAll('button').forEach(function (bb) { bb.classList.toggle('on', bb.textContent[0] === k); }); });
        f.append(lbl('Afirmación'), a, v); g = function () { return { afirmacion: a.value, respuesta: i.respuesta }; }; break; }
      case 'completar': { var t = campo('t', i.texto, { area: true, rows: 2, max: 300 }), r = campo('r', i.respuesta, { max: 160 }); f.append(lbl('Frase (poné ______ donde va la respuesta)'), t, lbl('Respuesta'), r); g = function () { return { texto: t.value, respuesta: r.value }; }; break; }
      case 'multiple': { var q = campo('q', i.pregunta, { area: true, rows: 2, max: 300 }), o = campo('o', i.opciones.join('\n'), { area: true, rows: 4, max: 900 }), c = el('select', { class: 'ce-in' });
        i.opciones.forEach(function (op_, k) { var e = el('option', { value: k, text: 'Correcta: ' + (k + 1) + '. ' + op_ }); if (k === i.correcta) e.selected = true; c.appendChild(e); });
        f.append(lbl('Pregunta'), q, lbl('Opciones (una por renglón)'), o, c); g = function () { return { pregunta: q.value, opciones: lineasA(o.value), correcta: Number(c.value) }; }; break; }
      case 'unir': { var pp = campo('p', i.pares.map(function (x) { return x[0] + ' | ' + x[1]; }).join('\n'), { area: true, rows: 6, max: 1500 }); f.append(lbl('Pares (concepto | significado)'), pp); g = function () { return { pares: pares(pp.value) }; }; break; }
      case 'caso': { var s = campo('s', i.situacion, { area: true, rows: 5, max: 1200 }), pr = campo('pr', i.preguntas.join('\n'), { area: true, rows: 4, max: 1500 }), rr = campo('rr', i.respuesta, { area: true, rows: 3, max: 1200 });
        f.append(lbl('Situación'), s, lbl('Preguntas (una por renglón)'), pr, lbl('Respuesta esperada (solo docente)'), rr); g = function () { return { situacion: s.value, preguntas: lineasA(pr.value), respuesta: rr.value }; }; break; }
      case 'esquema': { var dd = el('select', { class: 'ce-in' }); D.esquemas.forEach(function (k) { var e = el('option', { value: k, text: { edificio: 'Edificio', placa: 'Placa madre', gabinete: 'Gabinete de la PC', robot: 'Robot' }[k] || k }); if (k === i.dibujo) e.selected = true; dd.appendChild(e); });
        var cs = campo('c', i.consigna, { max: 200 }); f.append(lbl('Dibujo'), dd, lbl('Consigna'), cs); g = function () { return { dibujo: dd.value, consigna: cs.value }; }; break; }
      case 'ordenar': { var co = campo('c', i.consigna, { max: 200 }), ps = campo('p', i.pasos.join('\n'), { area: true, rows: 6, max: 2000 }); f.append(lbl('Consigna'), co, lbl('Pasos en el orden CORRECTO (en la hoja salen mezclados)'), ps); g = function () { return { consigna: co.value, pasos: lineasA(ps.value) }; }; break; }
      case 'codigo': { var cd = campo('c', i.codigo, { area: true, rows: 6, max: 1200 }), cr = campo('r', i.respuesta, { area: true, rows: 2, max: 300 }); cd.classList.add('mono'); f.append(lbl('Código'), cd, lbl('Lo que muestra la pantalla'), cr); g = function () { return { codigo: cd.value, respuesta: cr.value }; }; break; }
      case 'desarrollo': { var dq = campo('q', i.pregunta, { area: true, rows: 3, max: 600 }), dr = campo('r', i.respuesta, { area: true, rows: 3, max: 1200 }); f.append(lbl('Consigna'), dq, lbl('Respuesta esperada (solo docente)'), dr); g = function () { return { pregunta: dq.value, respuesta: dr.value }; }; break; }
    }
    f.appendChild(el('div', { class: 'ce-acc' }, [el('button', { type: 'button', class: 'ce-btn pri', onclick: function () { listo(g()); } }, [ic('check'), 'Listo']), el('button', { type: 'button', class: 'ce-btn', onclick: function () { listo(null); } }, ['Cancelar'])]));
    return f;
  }
  function panelEjercicio(p, x, cerrar) {
    var e = x.ejercicio, tipo = e.tipo;
    p.appendChild(el('h2', {}, [ic(ICONO_TIPO[tipo]), D.tiposEj[tipo], cerrar]));
    p.appendChild(el('div', { class: 'ce-sub', text: x.bloque.titulo + ' · ' + x.cap.titulo }));
    var guardarItems = function (items) { op({ op: 'reemplazar', id: e.id, nuevo: { tipo: tipo, items: items, consigna: e.consigna } }); };
    var multi = ['vf', 'completar', 'multiple', 'desarrollo', 'codigo'].indexOf(tipo) >= 0;
    if (multi) {
      p.appendChild(lbl('Cantidad de preguntas'));
      p.appendChild(el('div', { class: 'ce-cant-f' }, [el('div', { class: 'ce-cant' }, [
        el('button', { type: 'button', text: '−', disabled: e.items.length <= 1, onclick: function () { guardarItems(e.items.slice(0, -1)); } }),
        el('b', { text: String(e.items.length) }),
        el('button', { type: 'button', text: '+', disabled: !(D.ia && D.quedan), title: D.ia ? 'La IA escribe una más' : 'Sin IA: usá «Escribir una yo»', onclick: function () { ia('sumar', e.id, { cantidad: 1 }); } })]),
        el('span', { class: 'ce-ayuda', text: D.ia ? 'al sumar, la IA escribe las nuevas' : '' })]));
    }
    if (D.ia) {
      p.appendChild(lbl('Cambiar por otro tipo'));
      p.appendChild(el('div', { class: 'ce-chips' }, Object.keys(D.tiposEj).map(function (k) {
        return el('button', { type: 'button', class: k === tipo ? 'on' : '', disabled: k === tipo || !D.quedan, onclick: function () { ia('tipo', e.id, { tipo: k }); } }, [ic(ICONO_TIPO[k]), D.tiposEj[k]]);
      })));
    }
    p.appendChild(lbl(multi ? 'Preguntas' : 'Contenido'));
    var lista = el('div'); p.appendChild(lista);
    e.items.forEach(function (it, k) {
      var rs = resumenItem(tipo, it);
      var fila = el('div', { class: 'ce-item' }, [el('div', { class: 't' }, [el('div', { text: rs[0] }), el('small', { text: rs[1] })]),
        el('div', { class: 'a' }, [
          el('button', { type: 'button', title: 'Editar', onclick: function () { fila.replaceWith(formItem(tipo, JSON.parse(JSON.stringify(it)), function (nuevo) { if (!nuevo) return panel(); var l = e.items.slice(); l[k] = nuevo; guardarItems(l); })); } }, [ic('edit')]),
          multi && e.items.length > 1 ? el('button', { type: 'button', title: 'Subir', disabled: k === 0, onclick: function () { var l = e.items.slice(); l.splice(k - 1, 0, l.splice(k, 1)[0]); guardarItems(l); } }, [ic('arrow_upward')]) : null,
          multi && e.items.length > 1 ? el('button', { type: 'button', title: 'Borrar', onclick: function () { guardarItems(e.items.filter(function (_, j) { return j !== k; })); } }, [ic('delete')]) : null])]);
      lista.appendChild(fila);
    });
    if (multi) p.appendChild(el('button', { type: 'button', class: 'ce-btn ce-dash', onclick: function () { var f = formItem(tipo, VACIO[tipo](), function (nuevo) { if (!nuevo) return panel(); guardarItems(e.items.concat([nuevo])); }); this.replaceWith(f); } }, [ic('add'), 'Escribir una pregunta yo']));
    if (D.ia) {
      p.appendChild(lbl('Pedile a la IA'));
      var ind = campo('ind', '', { area: true, rows: 2, max: 500, ph: 'Ej.: «que una pregunta sea sobre la mesa vibradora del taller»' });
      p.appendChild(ind);
      p.appendChild(el('div', { class: 'ce-acc' }, [
        multi ? botonIA('Agregar 2 preguntas', function () { ia('sumar', e.id, { cantidad: 2, texto: ind.value }); }) : null,
        botonIA('Rehacer todo', function () { ia('rehacer', e.id, { texto: ind.value }); }, 'autorenew')]));
    }
    p.appendChild(nota('La clave se actualiza sola y sigue siendo solo para vos. Si el ejercicio crece, las páginas se reacomodan.', 'lock'));
  }

  // ── Agregar ──
  function cerrarMenu() { $('ceMenu').hidden = true; }
  function abrirMenu(pieza, boton) {
    var m = $('ceMenu'); m.textContent = '';
    var despues = idDe(pieza), cap = pieza.dataset.c;
    var x = buscar(despues);
    var agregarBloque = function (bloque) { cerrarMenu(); op({ op: 'agregar', despuesDe: despues, bloque: bloque }); };
    var opciones = [
      [{ icono: 'notes' }, 'Texto', '#202124', function () { agregarBloque({ tipo: 'texto', texto: 'Escribí acá el texto.' }); }],
      [{ icono: 'image' }, 'Imagen o foto', '#1a73e8', function () { cerrarMenu(); subirImagen(function (img) { agregarBloque({ tipo: 'imagen', url: img.url, ancho: img.ancho, alto: img.alto, tamano: 'M' }); }); }],
      [{ icono: 'photo_library' }, 'Imagen guardada', '#0b8043', function () { bancoImagenes(m, function (img) { agregarBloque({ tipo: 'imagen', url: img.url, ancho: img.ancho, alto: img.alto, tamano: 'M', epigrafe: img.epigrafe }); }); }],
      [{ icono: 'category' }, 'Dibujo del banco', '#e8710a', function () { m.textContent = ''; m.appendChild(el('div', { class: 'mt', text: 'Elegí un dibujo' })); m.appendChild(gridBanco(function (k) { agregarBloque({ tipo: 'diagrama', dibujo: k, epigrafe: '' }); })); }],
      [{ icono: 'horizontal_rule' }, 'Separador', '#5f6368', function () { agregarBloque({ tipo: 'separador', estilo: 'linea' }); }],
      [{ icono: 'lightbulb' }, 'Recuadro', '#d97706', function () { agregarBloque({ tipo: 'clave', texto: 'Escribí acá la idea importante.' }); }],
      [{ icono: 'sticky_note_2' }, 'Nota para el docente', '#6d28d9', function () { agregarBloque({ tipo: 'nota', texto: 'Tiempo estimado, orientaciones y materiales para esta parte.' }); }],
      [{ icono: 'view_column' }, 'Columnas', '#c2410c', function () { agregarBloque({ tipo: 'columnas', titulo: '', items: [{ titulo: 'Primera', texto: 'Escribí acá.' }, { titulo: 'Segunda', texto: 'Escribí acá.' }] }); }],
      [{ icono: 'timeline' }, 'Línea de tiempo', '#c2410c', function () { agregarBloque({ tipo: 'linea', titulo: '', modo: 'horizontal', hitos: [{ fecha: '9:30', titulo: 'Inicio', texto: '' }, { fecha: '10:00', titulo: 'Actividad', texto: '' }, { fecha: '11:00', titulo: 'Cierre', texto: '' }] }); }],
      [{ icono: 'checklist' }, 'Lista para tildar', '#15803d', function () { agregarBloque({ tipo: 'checklist', titulo: '', items: ['Primera cosa para controlar', 'Segunda'] }); }],
      [{ icono: 'table' }, 'Tabla', '#188038', function () { agregarBloque({ tipo: 'tabla', titulo: '', columnas: ['Columna 1', 'Columna 2'], filas: [['', ''], ['', '']].map(function () { return ['…', '…']; }) }); }],
      [{ icono: 'edit_square' }, 'Ejercicio', '#7c3aed', function () { menuEjercicio(m, despues, x); }],
      [{ icono: 'auto_awesome' }, 'Pedirle a la IA', '#1a73e8', function () { menuIA(m, despues); }],
    ];
    m.appendChild(el('div', { class: 'mt', text: 'Agregar aquí' }));
    m.appendChild(el('div', { class: 'mg' }, opciones.map(function (o) {
      var off = o[1] === 'Pedirle a la IA' && !(D.ia && D.quedan);
      return el('button', { type: 'button', class: o[1] === 'Pedirle a la IA' ? 'ia' : '', disabled: off, onclick: o[3] }, [el('span', { class: 'material-symbols-outlined', style: 'color:' + o[2], text: o[0].icono }), o[1]]);
    })));
    m.hidden = false;
    var r = boton.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(window.innerWidth - m.offsetWidth - 8, r.left + r.width / 2 - m.offsetWidth / 2)) + 'px';
    m.style.top = Math.max(8, Math.min(window.innerHeight - m.offsetHeight - 8, r.bottom + 6)) + 'px';
  }
  function menuEjercicio(m, despues, x) {
    m.textContent = '';
    var tipo = 'vf', quien = D.ia && D.quedan ? 'ia' : 'yo';
    m.appendChild(el('div', { class: 'mt', text: 'Agregar un ejercicio' }));
    var grid = el('div', { class: 'mg mg2' });
    var pintarG = function () { grid.textContent = ''; Object.keys(D.tiposEj).forEach(function (k) { grid.appendChild(el('button', { type: 'button', class: k === tipo ? 'on' : '', onclick: function () { tipo = k; pintarG(); } }, [ic(ICONO_TIPO[k]), D.tiposEj[k]])); }); };
    pintarG(); m.appendChild(grid);
    var sobre = campo('sobre', '', { area: true, rows: 2, max: 400, ph: '¿Sobre qué? (opcional) Ej.: comparar adobe y hormigón armado en el sismo de 1985' });
    var dif = 'Media';
    m.appendChild(sobre);
    m.appendChild(seg([['Fácil', 'Fácil'], ['Media', 'Media'], ['Desafío', 'Desafío ★']], dif, function (k) { dif = k; m.querySelectorAll('.ce-seg')[0].querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b.textContent.indexOf(k) === 0); }); }));
    if (D.ia) m.appendChild(seg([['ia', 'Que lo arme la IA'], ['yo', 'Lo escribo yo']], quien, function (k) { quien = k; m.querySelectorAll('.ce-seg')[1].querySelectorAll('button').forEach(function (b, i) { b.classList.toggle('on', (i === 0) === (k === 'ia')); }); }));
    m.appendChild(el('button', { type: 'button', class: 'ce-btn pri ce-full', onclick: function () {
      cerrarMenu();
      if (quien === 'ia' && D.ia) return ia('ejercicio', despues, { tipo: tipo, texto: [sobre.value, 'Dificultad: ' + dif].filter(Boolean).join('. ') });
      var ej = { tipo: tipo, items: [VACIO[tipo]()] };
      if (x && (x.tipo === 'ejercicio' || x.bloque && x.bloque.tipo === 'actividad')) op({ op: 'agregar', despuesDe: despues, ejercicio: ej });
      else op({ op: 'agregar', despuesDe: despues, bloque: { tipo: 'actividad', titulo: 'Actividad', ejercicios: [ej] } });
    } }, [ic('add'), 'Agregar ejercicio']));
  }
  function menuIA(m, despues) {
    m.textContent = '';
    m.appendChild(el('div', { class: 'mt', text: 'Pedirle a la IA' }));
    var t = campo('t', '', { area: true, rows: 3, max: 500, ph: 'Ej.: «Agregá una explicación corta de qué es un estribo, con un ejemplo de la obra»' });
    m.appendChild(t);
    m.appendChild(el('button', { type: 'button', class: 'ce-btn pri ce-full', onclick: function () { if (!t.value.trim()) return t.focus(); cerrarMenu(); ia('libre', despues, { texto: t.value }); } }, [ic('auto_awesome'), 'Agregar']));
    m.appendChild(el('div', { class: 'ce-ayuda', text: 'Hoy te quedan ' + D.quedan + ' pedidos.' }));
    setTimeout(function () { t.focus(); }, 50);
  }
  function gridBanco(fn, actual) {
    var g = el('div', { class: 'ce-banco' });
    D.banco.forEach(function (c) {
      var b = el('button', { type: 'button', class: c.id === actual ? 'on' : '', title: c.nombre, onclick: function () { fn(c.id); } });
      var th = el('div', { class: 'th' }); th.innerHTML = BANCO.dibujar(c.id, c.id === 'linea_tiempo' ? [['1', 'Hito', 'Descripción'], ['2', 'Hito', 'Descripción']] : undefined);   // SVG del banco propio
      b.appendChild(th); b.appendChild(el('span', { text: c.nombre })); g.appendChild(b);
    });
    return g;
  }
  // Imágenes y capturas que el Armador IA guardó en el banco (specs/armador-ia.spec.md).
  function bancoImagenes(m, fn) {
    m.textContent = '';
    m.appendChild(el('div', { class: 'mt', text: 'Imágenes guardadas' }));
    var q = el('input', { type: 'search', class: 'ce-in', placeholder: 'Buscar: calibre, circuito, ladrillo…', style: 'width:100%;margin-bottom:8px' });
    var g = el('div', { class: 'ce-banco', style: 'display:grid;grid-template-columns:repeat(3,1fr);gap:6px;max-height:300px;overflow:auto;min-width:300px' });
    m.appendChild(q); m.appendChild(g);
    var t = null;
    async function cargar() {
      g.textContent = '';
      g.appendChild(el('div', { text: 'Buscando…', style: 'grid-column:1/-1;color:#5f6368;font-size:13px' }));
      try {
        var r = await fetch('/cuadernillos/banco/buscar?q=' + encodeURIComponent(q.value.trim()), { credentials: 'same-origin' }).then(function (x) { return x.json(); });
        g.textContent = '';
        if (!r.imagenes || !r.imagenes.length) return g.appendChild(el('div', { text: q.value ? 'No hay imágenes con eso.' : 'Todavía no hay imágenes guardadas.', style: 'grid-column:1/-1;color:#5f6368;font-size:13px' }));
        r.imagenes.forEach(function (i) {
          var cred = i.fuente && i.fuente.nombre ? ' (Fuente: ' + i.fuente.nombre + (i.fuente.pagina ? ', p. ' + i.fuente.pagina : '') + ')' : '';
          g.appendChild(el('button', { type: 'button', title: i.titulo, style: 'padding:0;border:1px solid #dadce0;border-radius:8px;background:#fff;cursor:pointer;overflow:hidden;aspect-ratio:4/3',
            onclick: function () { cerrarMenu(); fn({ url: i.url, ancho: i.ancho, alto: i.alto, epigrafe: (i.titulo + cred).slice(0, 200) }); } },
            [el('img', { src: i.url, alt: i.titulo, loading: 'lazy', style: 'width:100%;height:100%;object-fit:contain' })]));
        });
      } catch (e) { g.textContent = ''; g.appendChild(el('div', { text: 'No se pudo buscar.', style: 'grid-column:1/-1;color:#c5221f' })); }
    }
    q.oninput = function () { clearTimeout(t); t = setTimeout(cargar, 300); };
    cargar(); setTimeout(function () { q.focus(); }, 50);
  }
  function subirImagen(fn) {
    var inp = $('ceArchivo'); inp.value = '';
    inp.onchange = async function () {
      var f = inp.files[0]; if (!f) return;
      if (f.size > 8 * 1024 * 1024) return aviso('La imagen pesa más de 8 MB.', true);
      var fd = new FormData(); fd.append('imagen', f);
      estado('Subiendo imagen…');
      try { var r = await api('/cuadernillos/' + ID + '/imagen', fd, true); fn(r); } catch (e) { aviso(e.message, true); estado('Guardado'); }
    };
    inp.click();
  }

  // ── Barra superior ──
  function cabecera() {
    var s = $('cePlantilla'); s.textContent = '';
    Object.keys(D.plantillas).forEach(function (k) { var o = el('option', { value: k, text: D.plantillas[k] }); if (k === D.plantilla) o.selected = true; s.appendChild(o); });
    s.onchange = async function () {
      try { await api('/cuadernillos/' + ID + '/plantilla', { plantilla: s.value }); D.plantilla = s.value; $('plCss').href = s.value === 'revista' ? 'data:text/css,' : '/css/cuadernillo/' + s.value + '.css'; setTimeout(pintar, 120); aviso('Diseño cambiado.'); }
      catch (e) { aviso(e.message, true); }
    };
    $('ceDeshacer').onclick = async function () {
      if (ocupado) return; ocupado = true;
      try { var r = await api('/cuadernillos/' + ID + '/deshacer', {}); D.piezas = r.piezas; D.historial = r.historial; $('ceTitulo').textContent = D.piezas.titulo; pintar(); panel(); aviso('Listo, se deshizo el último cambio.'); }
      catch (e) { aviso(e.message, true); } finally { ocupado = false; }
    };
    $('ceTitulo').onclick = function () {
      var p = $('cePanel'); sel = null; marcar(); p.textContent = '';
      p.appendChild(el('h2', {}, [ic('title'), 'Portada']));
      var t = campo('titulo', D.piezas.titulo, { max: 120 }), st = campo('subtitulo', D.piezas.subtitulo, { area: true, rows: 3, max: 240 });
      p.append(lbl('Título'), t, lbl('Subtítulo'), st, el('button', { type: 'button', class: 'ce-btn pri', onclick: async function () { var r = await op({ op: 'titulo', titulo: t.value, subtitulo: st.value }, false); if (r) $('ceTitulo').textContent = D.piezas.titulo; } }, [ic('check'), 'Guardar']));
    };
    $('ceVersiones').onclick = versiones;
    novedadBiblioteca();
    if ($('cePublicar')) $('cePublicar').onclick = async function () {
      var b = this;
      if (!b.dataset.ok) { b.dataset.ok = '1'; aviso('Se publica la edición del alumno (sin respuestas, notas ni bloques «Solo para el docente») como actividad borrador, oculta hasta que la muestres. Tocá de nuevo para confirmar.'); setTimeout(function () { delete b.dataset.ok; }, 8000); return; }
      delete b.dataset.ok; b.disabled = true;
      try { var r = await api('/cuadernillos/' + ID + '/publicar', {}); D.activity = r.activity; aviso(r.actualizado ? 'Listo: se actualizó el adjunto de la actividad.' : 'Listo: quedó como actividad borrador (oculta) en la materia, con el cuadernillo adjunto.'); }
      catch (e) { aviso(e.message, true); } finally { b.disabled = false; }
    };
  }

  // ── Versiones (specs/cuadernillo-ia.spec.md, Ampliación 2 §4) ──
  async function versiones() {
    var p = $('cePanel'); sel = null; marcar(); p.textContent = '';
    p.appendChild(el('h2', {}, [ic('history'), 'Versiones']));
    p.appendChild(nota('Cada cambio queda guardado con quién lo hizo. Podés ver cualquier versión y volver a ella (eso también se puede deshacer).', 'info'));
    var nom = el('input', { type: 'text', class: 'ce-in', maxlength: '80', placeholder: 'Ej.: Antes del examen de diciembre' });
    p.append(lbl('Guardar esta versión con un nombre'), el('div', { style: 'display:flex;gap:6px' }, [nom, el('button', { type: 'button', class: 'ce-btn pri', onclick: async function () {
      if (!nom.value.trim()) return nom.focus();
      try { await api('/cuadernillos/' + ID + '/versiones', { nombre: nom.value }); aviso('Versión guardada.'); versiones(); } catch (e) { aviso(e.message, true); } } }, [ic('bookmark_add'), 'Guardar'])]));
    var lista = el('div', { class: 'ce-vers', text: 'Cargando…' }); p.appendChild(lista);
    var r;
    try { r = await api('/cuadernillos/' + ID + '/versiones'); } catch (e) { lista.textContent = e.message; return; }
    lista.textContent = '';
    var VERSION_ICONOS = {
      mano: 'edit', ia: 'auto_awesome', documento: 'description', dcp: 'fact_check', biblioteca: 'local_library', armador: 'precision_manufacturing', restaurar: 'restore', importado: 'upload_file', copia: 'content_copy'
    };
    r.versiones.forEach(function (v, i) {
      var cuando = window.Fecha ? Fecha.diaMesHora(v.fecha) : '';   // public/js/fecha.js (hora de Mendoza)
      lista.appendChild(el('div', { class: 'ce-ver' + (i === 0 ? ' act' : '') }, [
        el('div', { class: 'ce-ver-ic' }, [ic(VERSION_ICONOS[v.origen] || 'edit')]),
        el('div', { class: 'ce-ver-tx' }, [el('b', { text: 'Versión ' + v.numero + (v.nombre ? ' · «' + v.nombre + '»' : '') + (i === 0 ? ' (actual)' : '') }),
          el('span', { text: v.resumen || v.origenTexto }), el('small', { text: [v.autor, cuando].filter(Boolean).join(' · ') })]),
        el('div', { class: 'ce-ver-acc' }, [el('a', { class: 'ce-btn', href: '/cuadernillos/' + ID + '/versiones/' + v.id + '/ver', target: '_blank', rel: 'noopener', title: 'Ver esta versión' }, [ic('visibility')]),
          i === 0 ? null : el('button', { type: 'button', class: 'ce-btn', title: 'Volver a esta versión', onclick: async function () {
            var b = this; if (!b.dataset.ok) { b.dataset.ok = '1'; aviso('Tocá de nuevo para volver a la versión ' + v.numero + '. Se puede deshacer.'); setTimeout(function () { delete b.dataset.ok; }, 6000); return; }
            try { var x = await api('/cuadernillos/' + ID + '/versiones/' + v.id + '/volver', {}); D.piezas = x.piezas; D.historial++; $('ceTitulo').textContent = D.piezas.titulo; pintar(); aviso('Listo: volviste a la versión ' + v.numero + '.'); versiones(); }
            catch (e) { aviso(e.message, true); } } }, [ic('restore')])])]));
    });
  }
  // Novedades de la biblioteca: si el cuadernillo de la biblioteca cambió, se puede sumar lo nuevo.
  function novedadBiblioteca() {
    var n = D.novedadBiblioteca, vieja = $('ceNovBib');
    if (vieja) vieja.remove();
    if (!n) return;
    var caja = el('div', { class: 'ce-novbib', id: 'ceNovBib' }, [ic('local_library'),
      el('div', {}, [el('b', { text: 'Hay una versión nueva en la biblioteca' }), el('span', { text: n.bloques + ' bloque' + (n.bloques > 1 ? 's' : '') + ' nuevo' + (n.bloques > 1 ? 's' : '') + ' en: ' + n.capitulos.join(', ') + '. Lo que vos cambiaste no se toca.' })]),
      el('a', { class: 'ce-btn', href: '/cuadernillos/' + D.base + '/ver', target: '_blank', rel: 'noopener' }, [ic('visibility'), 'Ver la biblioteca']),
      el('button', { type: 'button', class: 'ce-btn pri', onclick: async function () {
        try { var r = await api('/cuadernillos/' + ID + '/biblioteca/sumar', {}); D.piezas = r.piezas; D.historial++; D.novedadBiblioteca = null; pintar(); novedadBiblioteca(); aviso('Listo: se sumaron ' + r.sumados + ' bloques a tu cuadernillo.'); }
        catch (e) { aviso(e.message, true); } } }, [ic('add'), 'Sumar a mi cuadernillo']),
      el('button', { type: 'button', class: 'ce-btn', onclick: async function () { try { await api('/cuadernillos/' + ID + '/biblioteca/ignorar', {}); D.novedadBiblioteca = null; novedadBiblioteca(); } catch (e) { aviso(e.message, true); } } }, ['Ahora no'])]);
    $('ceCentro').prepend(caja);
  }

  // ── Inicio ──
  document.addEventListener('click', function (ev) {
    var m = $('ceMenu');
    if (!m.hidden && ev.target.isConnected && !m.contains(ev.target) && !ev.target.closest('.ce-mas')) cerrarMenu();
    var p = ev.target.closest('#ceHojas .pz');
    if (p && !ev.target.closest('.ce-mas') && (p.dataset.b || p.dataset.e)) { seleccionar(idDe(p)); }
  });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { cerrarMenu(); seleccionar(null); } });
  $('ceCentro').addEventListener('scroll', posicionarBarra, { passive: true });
  window.addEventListener('resize', function () { zoom(); posicionarBarra(); });

  api('/cuadernillos/' + ID + '/data').then(function (d) {
    D = d; cabecera(); zoom();
    var go = function () { pintar(); panel(); };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(go); else go();
  }).catch(function (e) { $('ceHojas').textContent = e.message; });
})();
