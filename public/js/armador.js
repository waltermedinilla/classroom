// Armador IA (superadmin) — specs/armador-ia.spec.md. Todo se pinta con textContent.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  // Dentro del Centro de IA la pestaña la fija la sección (window.AR_TAB); ir a otra pestaña es ir a
  // otra sección del Centro.
  var D = null, TAB = window.AR_TAB || (location.hash || '#piloto').slice(1), POLL = null;
  // Libros elegidos en «Libros y archivos»: sobreviven a los repintados (la página se actualiza sola cada 4 s).
  var ELEGIDOS = {}, FUENTES_VISTAS = '';
  var SECCION_DE = { piloto: 'piloto', tareas: 'tareas', trabajos: 'trabajos', fuentes: 'libros', banco: 'banco', biblioteca: 'materias', conexiones: 'conexiones' };
  function irA(tab) {
    if (window.AR_TAB) { location.href = '/superadmin/ia?s=' + (SECCION_DE[tab] || 'hoy'); return true; }
    TAB = tab; history.replaceState(null, '', '#' + tab); return false;
  }

  var TIPOS = {
    imagenes:    { t: 'Extraer imágenes', d: 'Saca las figuras de libros PDF, descarta adornos y las etiqueta.', icono: 'image_search', c: '#0b8043', vision: true, fuentes: true },
    capturas:    { t: 'Guardar capturas', d: 'Mira cada página y recorta lo importante (tablas, esquemas, resúmenes).', icono: 'screenshot_region', c: '#e8710a', vision: true, fuentes: true },
    cuadernillo: { t: 'Armar cuadernillo', d: 'Escribe un cuadernillo según el DCP de una materia, con ejercicios y respuestas.', icono: 'auto_stories', c: '#1a73e8' },
    ejercicios:  { t: 'Ejercicios', d: 'Saca los ejercicios que traen los libros al banco de ejercicios, o agrega ejercicios nuevos a un cuadernillo a partir de un apunte.', icono: 'edit_square', c: '#7c3aed', fuentes: true },
    control_dcp: { t: 'Control contra el DCP', d: 'Revisa qué aprendizajes del DCP cubre un cuadernillo y qué falta.', icono: 'fact_check', c: '#188038' },
    libre:       { t: 'Libre', d: 'Tu prompt sobre los archivos que elijas. Devuelve texto.', icono: 'chat', c: '#5f6368', fuentes: true },
  };
  // Indicaciones que se completan solas al crear una tarea (o si quedaron vacías): se pueden cambiar.
  // Se SUMAN a las reglas fijas de cada tipo (formato, contrato del cuadernillo, sin datos de alumnos).
  // Indicaciones por defecto (config/armadorPrompts.js, llegan en /datos): se completan solas al crear una tarea.
  var PROMPTS = {};
  var EJ = { vf: 'Verdadero o falso', completar: 'Completar', multiple: 'Opción múltiple', unir: 'Unir con flechas', caso: 'Caso práctico', esquema: 'Rotular esquema', ordenar: 'Ordenar pasos', codigo: 'Código', desarrollo: 'Desarrollo' };
  var ESTADOS = { cola: ['En cola', 'am'], corriendo: ['Trabajando', 'az'], listo: ['Listo', 'ok'], error: ['Error', 'no'], cancelado: ['Cancelado', ''] };

  // ── Utilidades ──
  function el(tag, a, hijos) {
    var e = document.createElement(tag);
    Object.keys(a || {}).forEach(function (k) {
      var v = a[k];
      if (v == null || v === false) return;
      if (k === 'text') e.textContent = v; else if (k === 'class') e.className = v; else if (k.slice(0, 2) === 'on') e[k] = v; else if (k === 'value') e.value = v; else if (k === 'checked' || k === 'disabled' || k === 'selected') e[k] = !!v; else e.setAttribute(k, v === true ? '' : v);
    });
    (hijos || []).forEach(function (h) { if (h != null && h !== false) e.appendChild(typeof h === 'string' ? document.createTextNode(h) : h); });
    return e;
  }
  var ic = function (n) { return el('span', { class: 'material-symbols-outlined', text: n }); };
  function btn(texto, icono, fn, cls) { return el('button', { type: 'button', class: 'ar-btn ' + (cls || ''), onclick: fn }, [icono ? ic(icono) : null, texto]); }
  function chip(t, cls) { return el('span', { class: 'ar-chip ' + (cls || ''), text: t }); }
  async function api(url, body, form) {
    var o = body === undefined ? {} : { method: 'POST', headers: form ? {} : { 'Content-Type': 'application/json' }, body: form ? body : JSON.stringify(body) };
    var r = await fetch(url, Object.assign({ credentials: 'same-origin' }, o));
    var d = {}; try { d = await r.json(); } catch (e) { /* sin cuerpo */ }
    if (!r.ok) throw new Error(d.error || 'Error ' + r.status);
    return d;
  }
  function toast(t) { var x = $('arToast'); x.textContent = t; x.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { x.hidden = true; }, 3200); }
  var usd = function (n) { return 'US$ ' + (Number(n) || 0).toFixed(n && n < 0.1 ? 4 : 2); };
  var peso = function (b) { return b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.round(b / 1024) + ' KB'; };
  var fecha = function (f) { return f ? Fecha.diaMesHora(f) : ''; };   // public/js/fecha.js (hora de Mendoza)
  function dialogo(titulo, cuerpo, pie) {
    $('arDlgTit').textContent = titulo;
    var c = $('arDlgCuerpo'); c.textContent = '';
    c.appendChild(cuerpo);
    if (pie) c.appendChild(el('div', { class: 'ar-pie' }, pie));
    $('arDlg').hidden = false;
  }
  var cerrar = function () { $('arDlg').hidden = true; };
  $('arDlgX').onclick = cerrar;
  $('arDlg').onclick = function (ev) { if (ev.target === $('arDlg')) cerrar(); };
  function campo(etiqueta, input, ayuda) { return el('label', {}, [etiqueta, input, ayuda ? el('small', { class: 'ar-ayuda', text: ayuda }) : null]); }
  // Para grupos de casillas o tarjetas: un <label> no puede tener otros <label> adentro (el clic marca el que no es).
  function grupo(etiqueta, cont, ayuda) { return el('div', { class: 'ar-grupo', role: 'group', 'aria-label': etiqueta }, [el('span', { text: etiqueta }), cont, ayuda ? el('small', { class: 'ar-ayuda', text: ayuda }) : null]); }
  function select(opciones, valor) { var s = el('select', { class: 'ar-in' }); opciones.forEach(function (o) { s.appendChild(el('option', { value: o[0], text: o[1], selected: String(o[0]) === String(valor) })); }); return s; }
  var conexion = function (id) { return D.conexiones.filter(function (c) { return c.id === id; })[0]; };

  // ── Carga ──
  async function cargar() {
    var primera = !D;
    D = await api('/superadmin/armador/datos'); PROMPTS = D.prompts || {};
    // El banco tiene su propia búsqueda: no se repinta solo (se perdería lo que se está escribiendo).
    kpis(); avisos();
    var nRev = D.cuadernillos.filter(function (c) { return c.estado === 'revision'; }).length;
    $('arTabCuad').textContent = 'Cuadernillos' + (nRev ? ' (' + nRev + ' para revisar)' : '');
    // El banco y el piloto tienen formularios: no se repintan solos (se perdería lo que se está escribiendo).
    // Libros y archivos: solo se repinta si cambió algo (si no, se movía la página y se perdía lo elegido).
    var fv = TAB === 'fuentes' ? JSON.stringify(D.fuentes) : '';
    if (TAB === 'fuentes' && !primera && fv === FUENTES_VISTAS) { /* nada nuevo */ }
    else if (primera || (TAB !== 'banco' && TAB !== 'piloto')) { var y = window.scrollY; pintar(); if (!primera) window.scrollTo(0, y); }
    else if (TAB === 'piloto') pilotoVivo();
    FUENTES_VISTAS = fv;
    var activos = D.trabajos.some(function (t) { return t.estado === 'cola' || t.estado === 'corriendo'; }) || (D.piloto && D.piloto.encendido);
    clearTimeout(POLL);
    if (activos) POLL = setTimeout(function () { cargar().catch(function () {}); }, 4000);
  }
  function kpis() {
    var k = $('arKpis'); k.textContent = '';
    var ok = D.conexiones.filter(function (c) { return c.probadoOk; }).length;
    [[ok + '/' + D.conexiones.length, 'conexiones probadas'], [D.tareas.length, 'tareas'], [D.banco, 'imágenes en el banco'], [usd(D.gastoMes), 'gastado este mes']].forEach(function (x) {
      k.appendChild(el('div', { class: 'ar-k' }, [el('b', { text: String(x[0]) }), el('span', { text: x[1] })]));
    });
  }
  function avisos() {
    var a = $('arAvisos'); a.textContent = '';
    if (!D.conexiones.length) a.appendChild(el('div', { class: 'az' }, [ic('info'), el('span', { text: 'Primer paso: en «Conexiones» cargá la clave de tu proveedor de IA (DeepSeek, OpenAI, Claude, Gemini u otro compatible). La clave se guarda cifrada y nunca se vuelve a mostrar.' })]));
    var h = D.herramientas || {};
    if (h.pdftoppm === false || h.pdfimages === false) a.appendChild(el('div', { class: 'am' }, [ic('warning'), el('span', { text: 'Faltan las herramientas de PDF en el servidor (poppler-utils). Sin ellas no se pueden leer páginas ni extraer imágenes de los libros.' })]));
  }
  function pintar() {
    document.querySelectorAll('#arTabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === TAB); });
    var p = $('arPanel'); p.textContent = '';
    ({ piloto: tabPiloto, tareas: tabTareas, trabajos: tabTrabajos, fuentes: tabFuentes, banco: tabBanco, biblioteca: tabBiblioteca, conexiones: tabConexiones }[TAB] || tabTareas)(p);
  }
  // Al cambiar de pestaña se pinta enseguida y se trae lo último del servidor (un trabajo pudo terminar).
  document.querySelectorAll('#arTabs button').forEach(function (b) { b.onclick = function () { TAB = b.dataset.tab; history.replaceState(null, '', '#' + TAB); pintar(); cargar().catch(function () {}); }; });

  // ── Piloto automático ──
  var PL_EST = { fila: ['En fila', 'am'], armando: ['Armando', 'az'], controlando: ['Controlando el DCP', 'az'], completando: ['Completando lo que falta', 'az'],
    revisar: ['Para revisar', 'ok'], reusado: ['Copiado de otra escuela', 'ok'], salteada: ['Salteada', ''], frenada: ['Frenada', 'no'] };
  var DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  async function guardarPiloto(cambios, aviso) {
    try { var r = await api('/superadmin/armador/piloto', cambios); D.piloto = r.piloto; if (aviso) toast(aviso); pilotoVivo(); return true; }
    catch (e) { toast(e.message); return false; }
  }
  function tabPiloto(p) {
    var P = D.piloto, tareas = function (tipo) { return [['', '— elegí —']].concat(D.tareas.filter(function (t) { return t.tipo === tipo; }).map(function (t) { return [t.id, t.nombre + ' · ' + t.modelo]; })); };
    var sw = el('input', { type: 'checkbox', checked: P.encendido, id: 'plSw' });
    sw.onchange = async function () { if (!(await guardarPiloto({ encendido: sw.checked }, sw.checked ? 'Piloto encendido.' : 'Piloto pausado.'))) sw.checked = !sw.checked; };
    p.appendChild(el('div', { class: 'ar-barra' }, [el('label', { class: 'pl-sw' }, [sw, el('span', { class: 'pl-sl' }), el('b', { text: 'Piloto automático' })]), el('div', { id: 'plEstado', class: 'ar-meta' })]));
    var flujo = el('div', { class: 'pl-flujo' });
    [['1 · Arma el cuadernillo', 'Según el DCP, la base de conocimiento y el banco de imágenes.'], ['2 · Lo controla contra el DCP', 'Qué aprendizajes cubre y cuáles faltan.'],
      ['3 · Completa lo que falta', 'Si cubre menos del mínimo, suma explicaciones y ejercicios.'], ['4 · Queda para revisar', 'En «Cuadernillos»: vos lo pasás a la biblioteca.']].forEach(function (x, i) {
      if (i) flujo.appendChild(el('div', { class: 'pl-fl', text: '→' }));
      flujo.appendChild(el('div', { class: 'pl-paso' }, [el('b', { text: x[0] }), el('span', { text: x[1] })]));
    });
    var izq = el('div', {}, [flujo, el('div', { id: 'plKpis', class: 'ar-kpis', style: 'margin:12px 0' }), el('div', { id: 'plFila' })]);
    // Ajustes
    var esc = select([['', '— elegí la escuela —']].concat(D.escuelas.map(function (e) { return [e.id, e.nombre]; })), P.school);
    var secs = el('div', { class: 'ar-meta' });
    function pintarSectores() {
      secs.textContent = '';
      var e = D.escuelas.filter(function (x) { return x.id === esc.value; })[0];
      var disp = e && e.sectores.length ? e.sectores : D.plan.map(function (s) { return s.id; });
      D.plan.filter(function (s) { return disp.indexOf(s.id) >= 0; }).forEach(function (s) { secs.appendChild(el('label', { class: 'chk' }, [el('input', { type: 'checkbox', value: s.id, checked: !P.sectores.length || P.sectores.indexOf(s.id) >= 0 }), s.nombre])); });
    }
    esc.onchange = pintarSectores; pintarSectores();
    var red = select(tareas('cuadernillo'), P.tareaRedactor), ctl = select(tareas('control_dcp'), P.tareaControl);
    // Si todavía no hay una tarea de ese tipo, la lista queda vacía y no se entiende qué elegir:
    // se explica y se ofrece crearla ahí mismo (se elige sola al guardarla).
    function faltaTarea(sel, tipo, nombre) {
      var caja = el('div', { class: 'ar-ayuda pl-falta' });
      function ver() {
        caja.textContent = '';
        if (sel.options.length > 1) { caja.hidden = true; return; }
        caja.hidden = false;
        caja.appendChild(el('span', { text: 'Todavía no hay ninguna tarea «' + TIPOS[tipo].t + '». ' }));
        caja.appendChild(btn('Crear «' + nombre + '»', 'add', function () {
          editarTarea({ tipo: tipo, nombre: nombre, conexion: D.conexiones[0] && D.conexiones[0].id, temperatura: tipo === 'cuadernillo' ? 0.6 : 0.2, maxTokens: tipo === 'cuadernillo' ? 12000 : 6000, topeUsd: 2, activa: true, precioEntrada: 0, precioSalida: 0 }, function () {
            var lista = tareas(tipo); sel.textContent = '';
            lista.forEach(function (o) { sel.appendChild(el('option', { value: o[0], text: o[1] })); });
            if (lista.length > 1) sel.value = lista[lista.length - 1][0];
            ver(); toast('Listo: elegida. Tocá «Guardar ajustes del piloto».');
          });
        }, 'peq'));
      }
      ver();
      return caja;
    }
    var pag = el('input', { class: 'ar-in', type: 'number', min: 8, max: 40, value: P.paginas }), pla = select([['revista', 'Revista'], ['simple', 'Simple'], ['tecnica', 'Técnico']], P.plantilla);
    var hd = select(Array.from({ length: 24 }, function (_, h) { return [h, (h < 10 ? '0' : '') + h + ':00']; }), P.horaDesde), hh = select(Array.from({ length: 24 }, function (_, h) { return [h, (h < 10 ? '0' : '') + h + ':00']; }), P.horaHasta);
    var dias = el('div', { class: 'ar-meta' });
    DIAS.forEach(function (d, i) { dias.appendChild(el('label', { class: 'chk' }, [el('input', { type: 'checkbox', value: i, checked: !P.dias.length || P.dias.indexOf(i) >= 0 }), d])); });
    var alv = select([[1, '1 (más económico)'], [2, '2'], [3, '3 (más rápido)']], P.aLaVez || 2), nmax = el('input', { class: 'ar-in', type: 'number', min: 1, max: 50, value: P.maxDia }), tdia = el('input', { class: 'ar-in', type: 'number', min: 0, step: 0.5, value: P.topeDiaUsd }), tmes = el('input', { class: 'ar-in', type: 'number', min: 0, step: 1, value: P.topeMesUsd });
    var cob = el('input', { class: 'ar-in', type: 'number', min: 0, max: 100, value: P.coberturaMin }), vue = el('input', { class: 'ar-in', type: 'number', min: 0, max: 5, value: P.maxVueltas });
    var reu = el('input', { type: 'checkbox', checked: P.reusar });
    var der = el('div', { class: 'ar-form' }, [
      el('div', { class: 'ar-card' }, [el('h4', { text: 'Qué materias' }), campo('Escuela (una por vez)', esc), campo('Sectores', secs), el('div', { class: 'fila' }, [campo('Páginas', pag), campo('Diseño', pla)]),
        el('label', { class: 'chk' }, [reu, 'Si otra escuela ya lo tiene, copiarlo (sin gasto)'])]),
      el('div', { class: 'ar-card' }, [el('h4', { text: 'Con qué tareas' }), campo('Redactor (Armar cuadernillo)', red), faltaTarea(red, 'cuadernillo', 'Redactor'), campo('Controlador (Control contra el DCP)', ctl), faltaTarea(ctl, 'control_dcp', 'Controlador'),
        el('div', { class: 'fila' }, [campo('Cobertura mínima del DCP (%)', cob), campo('Vueltas para completar', vue)])]),
      el('div', { class: 'ar-card' }, [el('h4', { text: 'Cuándo y cuánto' }), el('div', { class: 'fila' }, [campo('Desde', hd), campo('Hasta', hh)]),
        el('small', { class: 'ar-ayuda', text: 'Hora de Mendoza. Igual desde y hasta = todo el día. Con DeepSeek, evitá de 22 a 1 y de 3 a 7 (cobra doble).' }), campo('Días', dias),
        el('div', { class: 'fila' }, [campo('Materias a la vez', alv), campo('Cuadernillos por día', nmax), campo('Tope por día (US$)', tdia), campo('Tope por mes (US$)', tmes)]),
        el('small', { class: 'ar-ayuda', text: 'Con más materias a la vez termina antes, pero gasta más rápido el límite de 5 horas de OpenCode Go (el 20 % del mes). Los topes valen igual.' })]),
      btn('Guardar ajustes del piloto', 'save', function () {
        var marc = function (c) { return Array.prototype.map.call(c.querySelectorAll('input:checked'), function (i) { return i.value; }); };
        guardarPiloto({ school: esc.value, sectores: marc(secs), paginas: pag.value, plantilla: pla.value, tareaRedactor: red.value, tareaControl: ctl.value, coberturaMin: cob.value, maxVueltas: vue.value,
          horaDesde: hd.value, horaHasta: hh.value, dias: marc(dias).length === 7 ? [] : marc(dias).map(Number), maxDia: nmax.value, aLaVez: alv.value, topeDiaUsd: tdia.value, topeMesUsd: tmes.value, reusar: reu.checked }, 'Ajustes guardados.');
      }, 'pri'),
    ]);
    p.appendChild(el('div', { class: 'pl-grid' }, [izq, der]));
    pilotoVivo();
  }
  // Lo que cambia solo (estado, gasto, fila): se repinta sin tocar el formulario.
  function pilotoVivo() {
    var P = D.piloto, e = $('plEstado'), f = $('plFila'), k = $('plKpis');
    if (!e || !f) return;
    if ($('plSw')) $('plSw').checked = P.encendido;
    e.textContent = '';
    e.appendChild(el('span', { class: 'ar-chip ' + (P.encendido ? 'ok' : ''), text: P.encendido ? 'Encendido' : 'Apagado' }));
    if (P.estadoTexto) e.appendChild(el('span', { text: P.estadoTexto }));
    if (P.pausadoHasta && new Date(P.pausadoHasta) > new Date()) e.appendChild(el('span', { class: 'ar-chip am', text: 'Pausado hasta ' + fecha(P.pausadoHasta) }));
    k.textContent = '';
    var listos = P.cola.filter(function (x) { return x.estado === 'revisar' || x.estado === 'reusado'; }).length, fila = P.cola.filter(function (x) { return x.estado === 'fila'; }).length;
    [[usd(P.gastoHoy), 'hoy (tope ' + usd(P.topeDiaUsd) + ')'], [usd(P.gastoMes), 'este mes (tope ' + usd(P.topeMesUsd) + ')'], [listos, 'listos para revisar'], [fila, 'en la fila']].forEach(function (x) {
      k.appendChild(el('div', { class: 'ar-k' }, [el('b', { text: String(x[0]) }), el('span', { text: x[1] })]));
    });
    f.textContent = '';
    if (!P.school) { f.appendChild(el('div', { class: 'ar-vacio', text: 'Elegí la escuela y las tareas a la derecha, guardá y encendelo.' })); return; }
    if (!P.cola.length) { f.appendChild(el('div', { class: 'ar-vacio', text: 'No hay materias del plan para esa escuela. Revisá los sectores en Ideas IA → Plan.' })); return; }
    var tb = el('tbody'), act = function (m, a) { return async function () { try { var r = await api('/superadmin/armador/piloto/materia', { planMateria: m, accion: a }); D.piloto = r.piloto; pilotoVivo(); } catch (er) { toast(er.message); } }; };
    P.cola.forEach(function (x) {
      var E = PL_EST[x.estado] || [x.estado, ''];
      var acc = el('div', { class: 'ar-acc' });
      if (x.cuadernillo && ['revisar', 'reusado', 'salteada'].indexOf(x.estado) >= 0) acc.appendChild(el('a', { class: 'ar-btn peq', href: '/cuadernillos/' + x.cuadernillo, target: '_blank' }, [ic('edit'), 'Abrir']));
      if (x.estado === 'fila') { acc.appendChild(btn('', 'arrow_upward', act(x.planMateria, 'subir'), 'peq')); acc.appendChild(btn('', 'arrow_downward', act(x.planMateria, 'bajar'), 'peq')); acc.appendChild(btn('Saltear', null, act(x.planMateria, 'saltear'), 'peq')); }
      if (x.estado === 'frenada' || (x.estado === 'salteada' && !x.cuadernillo)) acc.appendChild(btn('Reintentar', 'replay', act(x.planMateria, 'reintentar'), 'peq'));
      // Un paso que falló (y el piloto va a reintentar solo): se puede reintentar ya o saltear la materia.
      if (['armando', 'controlando', 'completando'].indexOf(x.estado) >= 0 && x.errores > 0 && !x.corriendo) { acc.appendChild(btn('Reintentar', 'replay', act(x.planMateria, 'reintentar'), 'peq')); acc.appendChild(btn('Saltear', null, act(x.planMateria, 'saltear'), 'peq')); }
      if (x.estado === 'frenada') acc.appendChild(btn('Saltear', null, act(x.planMateria, 'saltear'), 'peq'));
      tb.appendChild(el('tr', {}, [el('td', {}, [el('b', { text: x.nombre }), x.especialidad ? el('div', { class: 'ar-esp', text: x.especialidad }) : null, x.mensaje ? el('div', { class: 'ar-meta', text: x.mensaje }) : null]), el('td', { text: x.anio ? x.anio + '.°' : '' }),
        el('td', {}, [el('span', { class: 'ar-chip ' + E[1], text: E[0] + (x.estado === 'completando' || x.vueltas ? ' (' + x.vueltas + ')' : '') }), x.avance != null ? el('div', { class: 'ar-prog', style: 'margin-top:5px' }, [el('i', { style: 'width:' + x.avance + '%' })]) : null]),
        el('td', { text: x.dcp == null ? '—' : x.dcp + ' %' }), el('td', { text: x.costo ? usd(x.costo) : '—' }), el('td', {}, [acc])]));
    });
    f.appendChild(el('div', { class: 'ar-scroll' }, [el('table', { class: 'ar-tabla' }, [el('thead', {}, [el('tr', {}, ['Materia', 'Año', 'Estado', 'DCP', 'Costo', ''].map(function (h) { return el('th', { text: h }); }))]), tb])]));
    f.appendChild(el('p', { class: 'ar-ayuda', style: 'margin-top:8px', text: 'Orden: primero las marcadas «en preparación» en el plan, después de 1.° a 7.° año. Nunca toca lo que la escuela ya tiene en la biblioteca.' }));
  }

  // ── Tareas ──
  function tabTareas(p) {
    p.appendChild(el('div', { class: 'ar-barra' }, [el('p', { text: 'Cada tarea es un modelo de la IA con un trabajo fijo y tus indicaciones. Por ejemplo: «un modelo de visión que saque y etiquete las imágenes de los libros» u «otro que arme el cuadernillo según el DCP».' }),
      el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, [
        D.conexiones.some(function (c) { return c.proveedor === 'opencode_go'; }) ? btn('Modelos recomendados', 'auto_awesome', recomendados) : null,
        btn('Nueva tarea', 'add', function () { editarTarea(null); }, 'pri')])]));
    if (!D.tareas.length) return p.appendChild(el('div', { class: 'ar-vacio', text: D.conexiones.length ? 'Todavía no hay tareas. Creá la primera.' : 'Primero cargá una conexión con tu clave.' }));
    var g = el('div', { class: 'ar-grid' });
    D.tareas.forEach(function (t) {
      var T = TIPOS[t.tipo] || TIPOS.libre, c = conexion(t.conexion);
      g.appendChild(el('div', { class: 'ar-card' }, [
        el('h4', {}, [el('span', { class: 'ar-ic', style: 'background:' + T.c }, [ic(T.icono)]), el('span', { text: t.nombre })]),
        el('div', { class: 'ar-meta' }, [chip(T.t, 'az'), chip(t.modelo), c ? el('span', { text: c.nombre }) : chip('sin conexión', 'no'), t.activa ? null : chip('pausada', 'am')]),
        el('div', { class: 'ar-prompt', text: t.prompt || ('Indicaciones por defecto: ' + (PROMPTS[t.tipo] || '').split('\n')[0]) }),
        el('div', { class: 'ar-meta', text: 'Tope por trabajo: ' + usd(t.topeUsd) + (t.precioEntrada ? ' · ' + t.precioEntrada + ' / ' + t.precioSalida + ' US$ por millón' : ' · sin precios cargados') }),
        el('div', { class: 'ar-acc' }, [btn('Lanzar', 'play_arrow', function () { lanzar(t); }, 'pri peq'), btn('Editar', 'edit', function () { editarTarea(t); }, 'peq'),
          btn('Borrar', 'delete', async function (ev) { var b = ev.currentTarget; if (!b.dataset.ok) { b.dataset.ok = 1; b.lastChild.textContent = '¿Seguro?'; return; } await api('/superadmin/armador/tareas/' + t.id + '/borrar', {}); cargar(); }, 'peq rojo')]),
      ]));
    });
    p.appendChild(g);
  }

  // Los mejores modelos de OpenCode Go para cada tarea (config/armadorRecomendados.js).
  async function recomendados() {
    var c = D.conexiones.filter(function (x) { return x.proveedor === 'opencode_go'; })[0];
    var f = el('div'), cerrar = function () { $('arDlg').hidden = true; };
    f.appendChild(el('p', { class: 'ar-ayuda', text: 'Buscando qué modelos tiene tu cuenta de OpenCode Go…' }));
    dialogo('Modelos recomendados · OpenCode Go', f, [btn('Cancelar', null, cerrar)]);
    var r;
    try { r = await api('/superadmin/armador/recomendados?conexion=' + c.id); } catch (e) { f.textContent = e.message; return; }
    f.textContent = '';
    f.appendChild(el('p', { class: 'ar-ayuda', text: 'Elegidos el 9/12/2026 entre los modelos de Go que no guardan lo que se les manda y funcionan con la plataforma. Para cada tarea se usa el mejor que tu cuenta tenga habilitado' + (r.verificado ? ' (verificado recién).' : ' (no se pudo consultar la cuenta: se proponen igual).') + ' Se cambia solo el modelo: tus indicaciones quedan.' }));
    var tb = el('tbody');
    r.tareas.forEach(function (x) {
      var T = TIPOS[x.tipo] || TIPOS.libre;
      tb.appendChild(el('tr', {}, [
        el('td', {}, [el('b', { text: T.t }), el('div', { class: 'ar-meta', text: x.actual ? 'Hoy: ' + x.actual.modelo : 'Hoy: no hay tarea (se crea)' })]),
        el('td', {}, [x.modelo ? el('span', { class: 'ar-chip ok', text: x.modelo }) : el('span', { class: 'ar-chip no', text: 'Ninguno habilitado' }), x.precio ? el('div', { class: 'ar-meta', text: 'US$ ' + x.precio[0] + ' / ' + x.precio[1] + ' por millón' }) : null]),
        el('td', { class: 'ar-meta', style: 'white-space:normal;min-width:240px;line-height:1.4', text: x.porque })]));
    });
    f.appendChild(el('div', { class: 'ar-scroll' }, [el('table', { class: 'ar-tabla' }, [el('thead', {}, [el('tr', {}, ['Tarea', 'Modelo', 'Por qué'].map(function (h) { return el('th', { text: h }); }))]), tb])]));
    f.appendChild(el('p', { class: 'ar-meta', style: 'margin-top:8px', text: 'Base de conocimiento: ' + r.embeddings.modelo + ' (si todavía no tiene modelo). ' + r.embeddings.porque }));
    dialogo('Modelos recomendados · OpenCode Go', f, [btn('Cancelar', null, cerrar), btn('Usar estos modelos', 'check', async function (ev) {
      ev.currentTarget.disabled = true;
      try { var x = await api('/superadmin/armador/recomendados', { conexion: c.id }); cerrar(); await cargar(); toast('Listo: ' + x.hechos.join(' · ')); }
      catch (e) { toast(e.message); ev.currentTarget.disabled = false; }
    }, 'pri')]);
  }
  function editarTarea(t, alGuardar) {
    if (!D.conexiones.length) { if (!irA('conexiones')) pintar(); return toast('Primero cargá una conexión.'); }
    t = t || { tipo: 'imagenes', conexion: D.conexiones[0].id, temperatura: 0.4, maxTokens: 6000, topeUsd: 1, activa: true, precioEntrada: 0, precioSalida: 0 };
    var tipo = t.tipo, f = el('div', { class: 'ar-form' });
    var nombre = el('input', { class: 'ar-in', value: t.nombre || '', placeholder: 'Ej.: Etiquetador de imágenes', maxlength: 80 });
    var tipos = el('div', { class: 'ar-tipos' });
    var prompt = el('textarea', { class: 'ar-in', maxlength: 6000, placeholder: PROMPTS[tipo] });
    prompt.value = t.prompt || PROMPTS[tipo] || '';   // si no escribiste nada, aparecen las de por defecto
    function pintarTipos() {
      tipos.textContent = '';
      Object.keys(TIPOS).forEach(function (k) {
        var T = TIPOS[k];
        tipos.appendChild(el('button', { type: 'button', class: 'ar-tipo' + (k === tipo ? ' on' : ''), onclick: function () { var deAntes = prompt.value.trim() === '' || prompt.value === PROMPTS[tipo]; tipo = k; prompt.placeholder = PROMPTS[k]; if (deAntes) prompt.value = PROMPTS[k]; pintarTipos(); avisoVision(); } },
          [el('span', { class: 'ar-ic', style: 'background:' + T.c }, [ic(T.icono)]), el('div', {}, [el('b', { text: T.t }), el('small', { text: T.d })])]));
      });
    }
    var con = select(D.conexiones.map(function (c) { return [c.id, c.nombre]; }), t.conexion);
    var mod = el('select', { class: 'ar-in' }), modMano = el('input', { class: 'ar-in', placeholder: 'o escribí el id del modelo', value: '' });
    var avis = el('div', { class: 'ar-ayuda' });
    function pintarModelos() {
      mod.textContent = '';
      var c = conexion(con.value), lista = c ? c.modelos : [];
      if (!lista.length) mod.appendChild(el('option', { value: '', text: '(traé los modelos en «Conexiones» o escribilo abajo)' }));
      lista.forEach(function (m) { mod.appendChild(el('option', { value: m.id, text: m.id + (m.vision ? '  · ve imágenes' : ''), selected: m.id === t.modelo })); });
      if (t.modelo && !lista.some(function (m) { return m.id === t.modelo; })) modMano.value = t.modelo;
      avisoVision();
    }
    function avisoVision() {
      var c = conexion(con.value), id = modMano.value.trim() || mod.value;
      var m = c && c.modelos.filter(function (x) { return x.id === id; })[0];
      avis.textContent = TIPOS[tipo].vision && m && !m.vision ? '⚠ Esta tarea necesita un modelo que vea imágenes, y este no está marcado así (lo podés marcar en «Conexiones»).' : '';
    }
    con.onchange = pintarModelos; mod.onchange = avisoVision; modMano.oninput = avisoVision;
    var temp = el('input', { class: 'ar-in', type: 'number', step: '0.1', min: 0, max: 2, value: t.temperatura });
    var mt = el('input', { class: 'ar-in', type: 'number', step: '500', min: 256, max: 64000, value: t.maxTokens });
    var pe = el('input', { class: 'ar-in', type: 'number', step: '0.01', min: 0, value: t.precioEntrada });
    var ps = el('input', { class: 'ar-in', type: 'number', step: '0.01', min: 0, value: t.precioSalida });
    var tope = el('input', { class: 'ar-in', type: 'number', step: '0.5', min: 0, max: 100, value: t.topeUsd });
    var activa = el('input', { type: 'checkbox', checked: t.activa });
    var err = el('div', { class: 'ar-err' });
    pintarTipos(); pintarModelos();
    [campo('Nombre', nombre), el('div', {}, [el('div', { class: 'ar-ayuda', text: '¿Qué hace?', style: 'margin:0 0 6px' }), tipos]),
      el('div', { class: 'fila' }, [campo('Conexión', con), campo('Modelo', mod)]), modMano, avis,
      campo('Indicaciones (prompt)', prompt, 'Se suman a las reglas fijas de la tarea (formato, contrato del cuadernillo, sin datos de alumnos): no las reemplazan.'),
      el('div', { class: 'fila' }, [campo('Temperatura', temp), campo('Máx. tokens por respuesta', mt), campo('US$ por millón (entrada)', pe), campo('US$ por millón (salida)', ps), campo('Tope por trabajo (US$)', tope)]),
      el('label', { class: 'chk' }, [activa, 'Activa']), err].forEach(function (x) { f.appendChild(x); });
    dialogo(t.id ? 'Editar tarea' : 'Nueva tarea', f, [btn('Cancelar', null, cerrar), btn('Guardar', 'save', async function () {
      try {
        await api('/superadmin/armador/tareas', { id: t.id, nombre: nombre.value, tipo: tipo, conexion: con.value, modelo: modMano.value.trim() || mod.value, prompt: prompt.value,
          temperatura: temp.value, maxTokens: mt.value, precioEntrada: pe.value, precioSalida: ps.value, topeUsd: tope.value, activa: activa.checked });
        cerrar(); toast('Tarea guardada.'); cargar().then(function () { if (alGuardar) alGuardar(); });
      } catch (e) { err.textContent = e.message; }
    }, 'pri')]);
  }

  // ── Lanzar un trabajo ──
  function lanzar(t) {
    var T = TIPOS[t.tipo], f = el('div', { class: 'ar-form' }), sel = {};
    f.appendChild(el('div', { class: 'ar-meta' }, [chip(T.t, 'az'), chip(t.modelo), el('span', { text: 'Tope: ' + usd(t.topeUsd) })]));
    if (T.fuentes || t.tipo === 'cuadernillo') {
      // Selector de archivos: tarjetas con buscador; cada una dice qué páginas ya se procesaron con este
      // tipo de tarea y ofrece «Seguir desde…», para no pagar dos veces por las mismas páginas.
      var caja = el('div', { class: 'ar-fsel' }), lista = el('div', { class: 'ar-fsel-lista' }), resumen = el('div', { class: 'ar-ayuda' });
      var aptas = D.fuentes.filter(function (x) { return !T.vision || x.tipo === 'pdf' || (t.tipo === 'imagenes' && x.tipo === 'imagen'); });
      if (!aptas.length) caja.appendChild(el('div', { class: 'ar-ayuda', text: 'No hay archivos subidos' + (T.vision ? ' en PDF' : '') + '. Subilos en «Libros y archivos».' }));
      var buscarF = el('input', { class: 'ar-in', type: 'search', placeholder: 'Buscar por título, autor o etiqueta', 'aria-label': 'Buscar archivos' });
      if (aptas.length > 4) caja.appendChild(buscarF);
      caja.appendChild(lista);
      var sinA = function (x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
      function contar() {
        var n = 0, pags = 0;
        Object.keys(sel).forEach(function (k) { var s2 = sel[k]; s2.card.classList.toggle('on', s2.chk.checked); if (s2.chk.checked) { n++; pags += Math.max(0, (+s2.h.value || 0) - (+s2.d.value || 0) + 1); } });
        resumen.textContent = n ? n + (n === 1 ? ' archivo' : ' archivos') + (pags ? ' · ' + pags + ' páginas elegidas' : '') + (T.vision ? '. Cada página se manda como imagen y cuesta.' : '.') : (t.tipo === 'cuadernillo' ? 'Opcional: elegí libros o apuntes para que el Redactor los use de fuente.' : 'Elegí al menos un archivo.');
      }
      aptas.forEach(function (x) {
        var fi = x.ficha || {}, u = x.uso || {};
        var rangos = t.tipo === 'imagenes' ? u.rangosImagenes : t.tipo === 'capturas' ? u.rangosCapturas : t.tipo === 'ejercicios' ? u.rangosEjercicios : [];
        var hecho = (rangos || []).map(function (r) { return r[0] === r[1] ? r[0] : r[0] + '–' + r[1]; }).join(', ');
        var ultima = (rangos || []).reduce(function (a, r) { return Math.max(a, r[1]); }, 0);
        var chk = el('input', { type: 'checkbox', 'aria-label': 'Usar ' + (fi.titulo || x.nombre) });
        var d = el('input', { class: 'ar-in', type: 'number', min: 1, max: x.paginas || 1, value: ultima && ultima < x.paginas ? ultima + 1 : 1, 'aria-label': 'Desde la página' });
        var h = el('input', { class: 'ar-in', type: 'number', min: 1, max: x.paginas || 1, value: x.paginas ? (T.vision ? Math.min(x.paginas, (+d.value) + 119) : x.paginas) : 1, 'aria-label': 'Hasta la página' });
        var nota = T.vision
          ? (hecho ? 'Ya se ' + (t.tipo === 'imagenes' ? 'sacaron ' + u.imagenes + ' imágenes' : 'guardaron ' + u.capturas + ' capturas') + ' de las págs. ' + hecho + '.' : 'Todavía no se sacó nada de este archivo.')
          : t.tipo === 'ejercicios' ? (hecho ? 'Ya se sacaron ' + u.ejercicios + ' ejercicios de las págs. ' + hecho + '.' : (u.ejercicios ? u.ejercicios + ' ejercicios en el banco.' : 'Todavía no se sacaron ejercicios.')) : (fi.resumen || '');
        var rango = x.paginas ? el('div', { class: 'ar-fsel-rango' }, ['Páginas', d, 'a', h,
          ultima && ultima < x.paginas ? el('button', { type: 'button', class: 'ar-btn peq', text: 'Seguir desde la ' + (ultima + 1), onclick: function () { d.value = ultima + 1; h.value = Math.min(x.paginas, ultima + 120); chk.checked = true; contar(); } }) : null,
          el('button', { type: 'button', class: 'ar-btn peq', text: 'Todo', onclick: function () { d.value = 1; h.value = x.paginas; chk.checked = true; contar(); } })]) : null;
        var card = el('label', { class: 'ar-fsel-card' }, [chk, el('div', { class: 'ar-fsel-cuerpo' }, [
          el('div', {}, [el('b', { text: fi.titulo || x.nombre }), el('span', { class: 'ar-meta', text: [fi.autor, x.paginas ? x.paginas + ' págs.' : '', x.tipo.toUpperCase()].filter(Boolean).join(' · ') })]),
          nota ? el('div', { class: 'ar-ayuda', text: nota }) : null,
          (fi.etiquetas || []).length ? el('div', { class: 'ar-fsel-tags' }, fi.etiquetas.slice(0, 5).map(function (e2) { return el('span', { class: 'ar-chip', text: e2 }); })) : null,
          rango])]);
        [d, h].forEach(function (i2) { i2.addEventListener('input', function () { chk.checked = true; contar(); }); });
        chk.addEventListener('change', contar);
        sel[x.id] = { chk: chk, d: d, h: h, card: card, texto: sinA([fi.titulo, x.nombre, fi.autor].concat(fi.etiquetas || []).join(' ')) };
        lista.appendChild(card);
      });
      buscarF.addEventListener('input', function () { var q = sinA(buscarF.value.trim()); Object.keys(sel).forEach(function (k) { sel[k].card.hidden = !!q && sel[k].texto.indexOf(q) < 0 && !sel[k].chk.checked; }); });
      caja.appendChild(resumen); contar();
      f.appendChild(grupo(t.tipo === 'cuadernillo' ? 'Archivos de apoyo (opcional)' : 'Archivos', caja, ''));
    }
    var P = {}, escuela, materia, cuad;
    if (t.tipo === 'cuadernillo') {
      escuela = select(D.escuelas.map(function (e) { return [e.id, e.nombre]; }));
      materia = el('select', { class: 'ar-in' });
      var pintarMaterias = function () {
        materia.textContent = '';
        var e = D.escuelas.filter(function (x) { return x.id === escuela.value; })[0], sect = e && e.sectores.length ? e.sectores : D.plan.map(function (s) { return s.id; });
        D.plan.filter(function (s) { return sect.indexOf(s.id) >= 0; }).forEach(function (s) {
          var g = el('optgroup', { label: s.nombre });
          s.materias.forEach(function (m) { g.appendChild(el('option', { value: m.id, text: m.anio + '.° · ' + m.nombre })); });
          materia.appendChild(g);
        });
      };
      escuela.onchange = pintarMaterias; pintarMaterias();
      P.paginas = el('input', { class: 'ar-in', type: 'number', min: 8, max: 40, value: 20 });
      P.enfoque = select([['equilibrado', 'Equilibrado'], ['teoria', 'Más teoría'], ['practica', 'Más práctica']]);
      P.plantilla = select([['revista', 'Revista'], ['simple', 'Simple'], ['tecnica', 'Técnico']]);
      P.ejes = el('textarea', { class: 'ar-in', placeholder: 'Opcional: temas o ejes a cubrir. Si lo dejás vacío, se guía por el DCP.', style: 'min-height:60px' });
      P.observaciones = el('textarea', { class: 'ar-in', placeholder: 'Opcional: algo más que tenga que saber (nivel del grupo, recursos del taller…)', style: 'min-height:60px' });
      [el('div', { class: 'fila' }, [campo('Escuela', escuela), campo('Materia del plan', materia)]), el('div', { class: 'fila' }, [campo('Páginas', P.paginas), campo('Enfoque', P.enfoque), campo('Diseño', P.plantilla)]),
        campo('Ejes', P.ejes), campo('Observaciones', P.observaciones),
        el('div', { class: 'ar-ayuda', text: 'Queda como borrador «en revisión» en la pestaña Cuadernillos: lo revisás, lo corregís y lo pasás a la biblioteca para que lo vean los docentes.' })].forEach(function (x) { f.appendChild(x); });
    }
    if (t.tipo === 'ejercicios' || t.tipo === 'control_dcp') {
      var opcC = D.cuadernillos.map(function (c) { return [c.id, c.titulo + (c.materia ? ' · ' + c.materia : '') + (c.estado === 'revision' ? ' (en revisión)' : '')]; });
      // Ejercicios sin cuadernillo: se SACAN los que trae el libro y van al banco de ejercicios.
      if (t.tipo === 'ejercicios') opcC.unshift(['', '— Ninguno: sacar los ejercicios del libro al banco de ejercicios —']);
      cuad = select(opcC);
      f.appendChild(campo('Cuadernillo', cuad, t.tipo === 'ejercicios' ? 'Sin cuadernillo, se transcriben los ejercicios que trae el libro (con su respuesta, tema y página) al banco de ejercicios, y el Redactor los usa al armar. Con un cuadernillo, se agrega una actividad nueva a cada capítulo (se puede deshacer desde el editor).' : 'El resultado queda guardado en el cuadernillo.'));
    }
    if (t.tipo === 'ejercicios') {
      P.tipos = {};
      var cj = el('div', { class: 'ar-meta' });
      Object.keys(EJ).forEach(function (k) { var c = el('input', { type: 'checkbox', checked: ['vf', 'multiple', 'completar', 'caso'].indexOf(k) >= 0 }); P.tipos[k] = c; cj.appendChild(el('label', { class: 'chk' }, [c, EJ[k]])); });
      P.cantidad = el('input', { class: 'ar-in', type: 'number', min: 1, max: 500, value: 40 });
      f.appendChild(grupo('Tipos de ejercicio', cj)); f.appendChild(campo('Cantidad (ejercicios del libro, o ítems nuevos si elegiste cuadernillo)', P.cantidad)); f.appendChild(todoCheck());
    }
    if (t.tipo === 'imagenes' || t.tipo === 'capturas') {
      P.cantidad = el('input', { class: 'ar-in', type: 'number', min: 1, max: t.tipo === 'imagenes' ? 150 : 120, value: t.tipo === 'imagenes' ? 40 : 30 });
      f.appendChild(campo('Máximo de ' + (t.tipo === 'imagenes' ? 'imágenes' : 'capturas') + ' a guardar', P.cantidad)); f.appendChild(todoCheck());
      f.appendChild(el('div', { class: 'ar-ayuda', text: 'Las imágenes salen de libros con derechos de autor: cada una guarda de qué libro y página salió, y al usarla en un cuadernillo se agrega la fuente al epígrafe. Usalas solo con fines educativos dentro de la escuela.' }));
    }
    // «Todo lo que encuentre»: sin máximo (cantidad 0); lo frena el tope de gasto de la tarea.
    function todoCheck() {
      P.todo = el('input', { type: 'checkbox', checked: true });
      var sync = function () { P.cantidad.disabled = P.todo.checked; };
      P.todo.addEventListener('change', sync); setTimeout(sync);
      return el('label', { class: 'chk' }, [P.todo, 'Todo lo que encuentre (sin máximo; lo frena el tope de gasto de la tarea: ' + usd(t.topeUsd) + ')']);
    }
    var err = el('div', { class: 'ar-err' }); f.appendChild(err);
    dialogo('Lanzar: ' + t.nombre, f, [btn('Cancelar', null, cerrar), btn('Lanzar', 'play_arrow', async function (ev) {
      var b = ev.currentTarget; b.disabled = true;
      try {
        var fuentes = Object.keys(sel).filter(function (k) { return sel[k].chk.checked; }).map(function (k) { return { id: k, desde: sel[k].d.value, hasta: sel[k].h.value }; });
        var par = {};
        ['paginas', 'enfoque', 'plantilla', 'ejes', 'observaciones', 'cantidad'].forEach(function (k) { if (P[k]) par[k] = P[k].value; });
        if (P.tipos) par.tipos = Object.keys(P.tipos).filter(function (k) { return P.tipos[k].checked; });
        if (P.todo && P.todo.checked) par.cantidad = 0;
        await api('/superadmin/armador/trabajos', { tarea: t.id, fuentes: fuentes, parametros: par,
          destino: { school: escuela ? escuela.value : (cuad && cuad.value ? (D.cuadernillos.filter(function (c) { return c.id === cuad.value; })[0] || {}).school : null), planMateria: materia ? materia.value : '', cuadernillo: cuad && cuad.value ? cuad.value : null } });
        cerrar(); toast('Trabajo en marcha.'); if (!irA('trabajos')) cargar();
      } catch (e) { err.textContent = e.message; b.disabled = false; }
    }, 'pri')]);
  }

  // ── Trabajos ──
  function tabTrabajos(p) {
    p.appendChild(el('div', { class: 'ar-barra' }, [el('p', { text: 'Los trabajos corren en el servidor, hasta 3 a la vez. Podés cerrar esta página: siguen solos.' }), btn('Actualizar', 'refresh', cargar, 'peq')]));
    if (!D.trabajos.length) return p.appendChild(el('div', { class: 'ar-vacio', text: 'Todavía no se lanzó ningún trabajo. Andá a «Tareas» y tocá «Lanzar».' }));
    var tb = el('tbody');
    D.trabajos.forEach(function (t) {
      var E = ESTADOS[t.estado] || ['?', ''], T = TIPOS[t.tarea.tipo] || TIPOS.libre;
      var acc = t.parametros && t.parametros.accion;
      if (acc === 'temario') T = { t: 'Temario del DCP' }; else if (acc === 'completar') T = { t: 'Completar lo que falta' };
      tb.appendChild(el('tr', { style: 'cursor:pointer', onclick: function () { detalle(t.id); } }, [
        el('td', { text: fecha(t.creado) }),
        el('td', {}, [el('b', { text: t.tarea.nombre }), el('div', { class: 'ar-meta' }, [chip(T.t), el('span', { text: t.tarea.modelo })])]),
        el('td', { text: t.fuentes.map(function (f) { return f.nombre; }).join(', ') || '—', style: 'max-width:240px' }),
        el('td', {}, [chip(E[0], E[1]), t.estado === 'corriendo' ? el('div', { class: 'ar-prog', style: 'margin-top:6px' }, [el('i', { style: 'width:' + t.avance + '%' })]) : null]),
        el('td', { style: 'font-size:12.5px;max-width:280px' }, [t.error || t.resultado.texto || '', t.estado === 'error' ? el('div', { class: 'ar-meta', style: 'color:#1a73e8', text: t.piloto ? 'Tocá para reintentar o saltear la materia' : 'Tocá para reintentar' }) : null]),
        el('td', { text: usd(t.costo), style: 'white-space:nowrap' }),
      ]));
    });
    p.appendChild(el('div', { class: 'ar-scroll' }, [el('table', { class: 'ar-tabla' }, [el('thead', {}, [el('tr', {}, ['Cuándo', 'Tarea', 'Archivos', 'Estado', 'Resultado', 'Costo'].map(function (h) { return el('th', { text: h }); }))]), tb])]));
  }
  async function detalle(id) {
    var d = await api('/superadmin/armador/trabajos/' + id), t = d.trabajo, E = ESTADOS[t.estado] || ['?', ''];
    var c = el('div', { class: 'ar-form' });
    c.appendChild(el('div', { class: 'ar-meta' }, [chip(E[0], E[1]), chip(t.tarea.modelo), el('span', { text: t.tarea.conexion + ' · ' + usd(t.costo) + ' · ' + fecha(t.creado) })]));
    var ul = el('ul', { class: 'ar-pasos' });
    var ICP = { hecho: 'check_circle', actual: 'progress_activity', error: 'error', pendiente: 'radio_button_unchecked' };
    t.pasos.forEach(function (p) { ul.appendChild(el('li', { class: p.estado }, [ic(ICP[p.estado] || 'radio_button_unchecked'), p.texto])); });
    c.appendChild(ul);
    if (t.error) c.appendChild(el('div', { class: 'ar-err', text: t.error }));
    if (t.respuestaFallida && t.estado === 'error') c.appendChild(el('details', { class: 'ar-crudo' }, [el('summary', { text: 'Ver lo que contestó la IA' }), el('pre', { text: t.respuestaFallida })]));
    if (t.resultado.texto) c.appendChild(el('div', { class: 'ar-res', text: t.resultado.texto }));
    if (t.resultado.informe) {
      var inf = t.resultado.informe, tb = el('tbody');
      inf.items.forEach(function (x) { tb.appendChild(el('tr', {}, [el('td', {}, [chip({ cubierto: 'Cubierto', parcial: 'Parcial', falta: 'Falta' }[x.estado], { cubierto: 'ok', parcial: 'am', falta: 'no' }[x.estado])]), el('td', {}, [el('b', { text: x.aprendizaje }), el('div', { class: 'ar-meta', text: [x.eje, x.donde].filter(Boolean).join(' · ') })])])); });
      c.appendChild(el('table', { class: 'ar-tabla ar-dcp' }, [tb]));
      if (inf.sugerencias.length) c.appendChild(el('div', { class: 'ar-res', text: 'Sugerencias:\n• ' + inf.sugerencias.join('\n• ') }));
    }
    if (d.imagenes.length) { var g = el('div', { class: 'ar-banco' }); d.imagenes.forEach(function (i) { g.appendChild(tarjetaImagen(i)); }); c.appendChild(g); }
    var pie = [];
    if (t.resultado.cuadernillo) pie.push(el('a', { class: 'ar-btn pri', href: '/cuadernillos/' + t.resultado.cuadernillo, target: '_blank' }, [ic('edit'), 'Abrir el cuadernillo']));
    if (t.estado === 'cola' || t.estado === 'corriendo') pie.push(btn('Cancelar trabajo', 'stop_circle', async function () { await api('/superadmin/armador/trabajos/' + id + '/cancelar', {}); if (window.ciBarra) window.ciBarra(); cerrar(); toast('Se pidió cancelar.'); cargar(); }, 'rojo'));
    // Qué hacer con uno que falló o se canceló: repetirlo (con la misma tarea u otra del mismo tipo,
    // por ejemplo con otro modelo) o, si es del piloto, reintentar o saltear la materia.
    if (t.estado === 'error' || t.estado === 'cancelado') {
      if (t.piloto) {
        var mat = function (accion, ok) { return async function () { try { var r = await api('/superadmin/armador/piloto/materia', { planMateria: t.destino.planMateria, accion: accion }); D.piloto = r.piloto; cerrar(); toast(ok); if (window.ciBarra) window.ciBarra(); cargar(); } catch (e) { toast(e.message); } }; };
        pie.unshift(btn('Saltear la materia', 'skip_next', mat('saltear', 'Salteada: el piloto sigue con la próxima.')));
        pie.unshift(btn('Reintentar la materia', 'replay', mat('reintentar', 'Listo: el piloto la retoma en unos segundos.'), 'pri'));
      } else {
        var mismas = D.tareas.filter(function (x) { return x.tipo === t.tarea.tipo && x.activa !== false; });
        var otra = mismas.length > 1 ? select(mismas.map(function (x) { return [x.id, x.nombre + ' · ' + x.modelo]; }), t.tareaId) : null;
        if (otra) c.appendChild(el('div', { class: 'ar-reintentar' }, [campo('Reintentar con', otra, 'Podés elegir otra tarea del mismo tipo, por ejemplo con otro modelo.')]));
        pie.unshift(btn('Reintentar', 'replay', async function () {
          try { await api('/superadmin/armador/trabajos/' + id + '/repetir', { tarea: otra ? otra.value : undefined }); cerrar(); toast('Trabajo en marcha otra vez.'); if (window.ciBarra) window.ciBarra(); cargar(); } catch (e) { toast(e.message); }
        }, 'pri'));
      }
    }
    pie.push(btn('Cerrar', null, cerrar));
    dialogo(t.tarea.nombre, c, pie);
  }

  // ── Archivos de trabajo ──
  function tabFuentes(p) {
    var inp = el('input', { type: 'file', multiple: true, hidden: true, accept: '.pdf,.doc,.docx,.odt,.txt,.md,.png,.jpg,.jpeg,.webp,.xlsx,.pptx' });
    var drop = el('div', { class: 'ar-drop' }, [ic('upload_file'), el('div', { text: 'Arrastrá acá libros, apuntes o exámenes (PDF, Word, imágenes, texto) o tocá para elegir. Hasta 200 MB cada uno.' })]);
    async function subir(files) {
      if (!files.length) return;
      var fd = new FormData(); Array.prototype.forEach.call(files, function (f) { fd.append('archivos', f); });
      drop.lastChild.textContent = 'Subiendo ' + files.length + ' archivo(s)…';
      try {
        var r = await api('/superadmin/armador/fuentes', fd, true);
        var partes = [];
        if (r.n) partes.push(r.n === 1 ? '1 archivo subido' : r.n + ' archivos subidos');
        if (r.repetidas && r.repetidas.length) partes.push('ya estaba' + (r.repetidas.length > 1 ? 'n' : '') + ': ' + r.repetidas.join(', '));
        if (r.n && !r.fichas) partes.push('para que la IA arme la ficha, creá una tarea de texto (por ejemplo el Redactor)');
        toast(partes.join(' · ') + '.'); drop.lastChild.textContent = 'Arrastrá acá libros, apuntes o exámenes (PDF, Word, imágenes, texto) o tocá para elegir. Hasta 200 MB cada uno.'; cargar();
      } catch (e) { drop.lastChild.textContent = e.message; }
    }
    drop.onclick = function () { inp.click(); }; inp.onchange = function () { subir(inp.files); };
    drop.ondragover = function (ev) { ev.preventDefault(); drop.classList.add('sobre'); }; drop.ondragleave = function () { drop.classList.remove('sobre'); };
    drop.ondrop = function (ev) { ev.preventDefault(); drop.classList.remove('sobre'); subir(ev.dataTransfer.files); };
    p.appendChild(drop); p.appendChild(inp);
    p.appendChild(el('div', { class: 'ar-barra' }, [el('p', { class: 'ar-ayuda', text: 'Estos archivos quedan guardados fuera de la parte pública del servidor: no se pueden bajar por un enlace y no se comparten con las escuelas.' }),
      btn('Traer los PDF de los docentes', 'cloud_download', traerDocentes, 'peq')]));
    if (!D.fuentes.length) return;
    // Los que se subieron antes de las fichas (o cuya ficha falló): un botón para ponerlos al día.
    var faltan = D.fuentes.filter(function (f) { return !f.ficha || ['lista', 'pendiente'].indexOf(f.ficha.estado) < 0; }).length;
    if (faltan) p.appendChild(el('div', { class: 'ar-aviso' }, [el('span', { text: faltan === 1 ? '1 archivo no tiene ficha todavía.' : faltan + ' archivos no tienen ficha todavía.' }),
      btn('Etiquetar los que faltan', 'sell', async function (ev) { var b2 = ev.currentTarget; b2.disabled = true; try { var r = await api('/superadmin/armador/fuentes/etiquetar', {}); toast((r.fichas === 1 ? 'Armando 1 ficha' : 'Armando ' + r.fichas + ' fichas') + (r.sacados ? ' · se sacaron ' + r.sacados + ' libro(s) repetido(s)' : '') + '.'); if (window.ciBarra) window.ciBarra(); cargar(); } catch (e) { toast(e.message); b2.disabled = false; } }, 'peq')]));
    var lst = el('div', { class: 'ar-libros' });
    // Elegir varios libros y lanzarles varias tareas de una vez.
    var elegidos = {};
    var nSel = el('span', { class: 'ar-meta' });
    var todosChk = el('input', { type: 'checkbox', 'aria-label': 'Elegir todos los libros' });
    var bLote = btn('Lanzar tareas', 'play_arrow', function () { lote(Object.keys(elegidos).filter(function (k) { return elegidos[k].checked; })); }, 'pri peq');
    var actualizarSel = function () {
      var ids = Object.keys(elegidos).filter(function (k) { return elegidos[k].checked; });
      nSel.textContent = ids.length ? (ids.length === 1 ? '1 libro elegido' : ids.length + ' libros elegidos') : 'Elegí libros para lanzarles tareas a todos juntos';
      bLote.hidden = !ids.length; bLote.lastChild.textContent = ids.length > 1 ? 'Lanzar tareas a los ' + ids.length : 'Lanzar tareas';
      todosChk.checked = ids.length && ids.length === Object.keys(elegidos).length;
    };
    todosChk.addEventListener('change', function () { Object.keys(elegidos).forEach(function (k) { elegidos[k].checked = todosChk.checked; if (todosChk.checked) ELEGIDOS[k] = 1; else delete ELEGIDOS[k]; }); actualizarSel(); });
    lst.appendChild(el('div', { class: 'ar-libros-cab' }, [el('label', { class: 'chk' }, [todosChk, 'Elegir todos']), el('span', { style: 'flex:1' }), nSel, bLote]));
    var rg = function (rs) { return (rs || []).map(function (r) { return r[0] === r[1] ? r[0] : r[0] + '–' + r[1]; }).join(', '); };
    D.fuentes.forEach(function (f) {
      var fi = f.ficha || {}, u = f.uso || {};
      var hecho = [];
      if (u.imagenes || (u.rangosImagenes || []).length) hecho.push(el('span', { class: 'ar-chip ok' }, [ic('photo'), ' ' + u.imagenes + (u.imagenes === 1 ? ' imagen' : ' imágenes') + ((u.rangosImagenes || []).length ? ' · págs. ' + rg(u.rangosImagenes) : '')]));
      if (u.capturas || (u.rangosCapturas || []).length) hecho.push(el('span', { class: 'ar-chip ok' }, [ic('screenshot_region'), ' ' + u.capturas + (u.capturas === 1 ? ' captura' : ' capturas') + ((u.rangosCapturas || []).length ? ' · págs. ' + rg(u.rangosCapturas) : '')]));
      if (u.escuelas) hecho.push(el('span', { class: 'ar-chip' }, [ic('travel_explore'), ' En la base de ' + u.escuelas + (u.escuelas === 1 ? ' escuela' : ' escuelas')]));
      if (u.cuadernillos) hecho.push(el('span', { class: 'ar-chip' }, ['Usado en ' + u.cuadernillos + (u.cuadernillos === 1 ? ' cuadernillo' : ' cuadernillos')]));
      var estadoFicha = fi.estado === 'pendiente' ? el('span', { class: 'ar-chip' }, ['Etiquetando…']) : fi.estado === 'error' ? el('span', { class: 'ar-chip no', title: fi.error || '' }, ['La ficha falló']) : null;
      if (u.ejercicios || (u.rangosEjercicios || []).length) hecho.push(el('span', { class: 'ar-chip ok' }, [ic('assignment'), ' ' + u.ejercicios + (u.ejercicios === 1 ? ' ejercicio' : ' ejercicios') + ((u.rangosEjercicios || []).length ? ' · págs. ' + rg(u.rangosEjercicios) : '')]));
      elegidos[f.id] = el('input', { type: 'checkbox', class: 'ar-libro-chk', checked: !!ELEGIDOS[f.id], 'aria-label': 'Elegir ' + (fi.titulo || f.nombre), onchange: function (ev) { if (ev.target.checked) ELEGIDOS[f.id] = 1; else delete ELEGIDOS[f.id]; actualizarSel(); } });
      lst.appendChild(el('div', { class: 'ar-libro' }, [
        elegidos[f.id],
        ic(f.tipo === 'pdf' ? 'menu_book' : f.tipo === 'imagen' ? 'image' : 'description'),
        el('div', { class: 'ar-libro-c' }, [
          el('div', {}, [el('b', { text: fi.titulo || f.nombre }), el('div', { class: 'ar-meta', text: [fi.autor, f.paginas ? f.paginas + ' págs.' : f.tipo.toUpperCase(), f.bytes ? peso(f.bytes) : ''].filter(Boolean).join(' · ') })]),
          fi.resumen ? el('div', { class: 'ar-libro-r', text: fi.resumen }) : null,
          (fi.etiquetas || []).length || (fi.sectores || []).length ? el('div', { class: 'ar-libro-t' }, (fi.etiquetas || []).map(function (e2) { return el('span', { class: 'ar-chip', text: e2 }); }).concat((fi.sectores || []).map(function (s2) { return el('span', { class: 'ar-chip az', text: s2.nombre }); }))) : null,
          f.parecido || estadoFicha ? el('div', { class: 'ar-libro-t' }, [f.parecido ? el('span', { class: 'ar-chip am', text: (f.parecido.exacto ? 'Es el mismo archivo que «' : 'Parece el mismo libro que «') + f.parecido.nombre + '»' }) : null, estadoFicha]) : null,
          hecho.length ? el('div', { class: 'ar-libro-t' }, hecho) : el('div', { class: 'ar-meta', text: 'Todavía no se sacaron imágenes ni capturas.' }),
          f.origen && f.origen.autor ? el('div', { class: 'ar-meta', text: 'Lo subió ' + f.origen.autor + (f.origen.curso ? ' en ' + f.origen.curso : '') + (f.origen.actividad ? ' (actividad «' + f.origen.actividad + '»)' : '') }) : null,
          f.archivo && f.archivo !== f.nombre ? el('div', { class: 'ar-meta', text: 'Archivo: ' + f.archivo }) : null,
        ]),
        el('div', { class: 'ar-libro-a' }, [el('span', { class: 'ar-meta', text: fecha(f.creado) }),
          btn('Borrar', 'delete', async function (ev) { var b = ev.currentTarget; if (!b.dataset.ok) { b.dataset.ok = 1; b.lastChild.textContent = '¿Seguro?'; return; } await api('/superadmin/armador/fuentes/' + f.id + '/borrar', {}); cargar(); }, 'peq rojo')]),
      ]));
    });
    p.appendChild(lst);
    actualizarSel();
  }

  // Traer los PDF que los docentes adjuntaron a sus actividades (no las entregas de los alumnos ni los
  // archivos privados de la base de conocimiento de cada docente).
  async function traerDocentes() {
    var f = el('div', { class: 'ar-form' });
    f.appendChild(el('div', { class: 'ar-vacio', text: 'Buscando…' }));
    dialogo('Traer los PDF de los docentes', f, [btn('Cerrar', null, cerrar)]);
    var d; try { d = await api('/superadmin/armador/docentes-pdf'); } catch (e) { f.textContent = e.message; return; }
    f.textContent = '';
    f.appendChild(el('div', { class: 'ar-ayuda', text: 'Son los PDF que los docentes adjuntaron a sus actividades. Se copian acá (el original queda donde está) y la IA les arma la ficha. No se listan las entregas de los alumnos ni los archivos privados de la base de conocimiento de cada docente.' }));
    if (!d.archivos.length) { f.appendChild(el('div', { class: 'ar-vacio', text: 'No hay PDF adjuntos en las actividades.' })); return; }
    var q = el('input', { class: 'ar-in', type: 'search', placeholder: 'Buscar por nombre, docente, curso o escuela' });
    var todos = el('input', { type: 'checkbox' }), lista = el('div', { class: 'ar-fsel-lista' }), chks = [];
    var nuevos = d.archivos.filter(function (a) { return !a.traido; }).length;
    var resumen = el('div', { class: 'ar-ayuda' });
    var contar = function () { var n = chks.filter(function (c) { return c.chk.checked; }).length; resumen.textContent = n ? (n === 1 ? '1 archivo elegido' : n + ' archivos elegidos') : 'Elegí los que quieras traer.'; };
    d.archivos.forEach(function (a) {
      var chk = el('input', { type: 'checkbox', disabled: a.traido, onchange: contar });
      var card = el('label', { class: 'ar-fsel-card' + (a.traido ? ' ya' : '') }, [chk, el('div', { class: 'ar-fsel-cuerpo' }, [
        el('div', {}, [el('b', { text: a.nombre }), el('span', { class: 'ar-meta', text: peso(a.bytes) + (a.traido ? ' · ya está en Libros y archivos' : '') })]),
        el('div', { class: 'ar-ayuda', text: [a.docente, a.curso, a.escuela].filter(Boolean).join(' · ') + (a.actividad ? ' · actividad «' + a.actividad + '»' : '') })])]);
      chks.push({ chk: chk, card: card, a: a, texto: [a.nombre, a.docente, a.curso, a.escuela, a.actividad].join(' ').toLowerCase() });
      lista.appendChild(card);
    });
    todos.addEventListener('change', function () { chks.forEach(function (c) { if (!c.a.traido && !c.card.hidden) c.chk.checked = todos.checked; }); contar(); });
    q.addEventListener('input', function () { var t2 = q.value.trim().toLowerCase(); chks.forEach(function (c) { c.card.hidden = !!t2 && c.texto.indexOf(t2) < 0; }); });
    f.appendChild(q); f.appendChild(el('label', { class: 'chk' }, [todos, 'Elegir todos los que faltan (' + nuevos + ')'])); f.appendChild(lista); f.appendChild(resumen); contar();
    var err = el('div', { class: 'ar-err' }); f.appendChild(err);
    var pie = document.querySelector('#arDlg .ar-pie');
    if (pie) pie.insertBefore(btn('Traer', 'cloud_download', async function (ev) {
      var b = ev.currentTarget, urls = chks.filter(function (c) { return c.chk.checked; }).map(function (c) { return c.a.url; });
      if (!urls.length) { err.textContent = 'Elegí al menos un archivo.'; return; }
      b.disabled = true; b.lastChild.textContent = 'Trayendo ' + urls.length + '…';
      try { var r = await api('/superadmin/armador/docentes-pdf/traer', { urls: urls }); cerrar(); toast((r.n === 1 ? '1 archivo traído' : r.n + ' archivos traídos') + (r.repetidas.length ? ' · ' + r.repetidas.length + ' ya estaban' : '') + (r.n && r.fichas ? ' · armando sus fichas' : '') + '.'); if (window.ciBarra) window.ciBarra(); cargar(); }
      catch (e) { err.textContent = e.message; b.disabled = false; b.lastChild.textContent = 'Traer'; }
    }, 'pri'), pie.firstChild);
  }

  // Lanzar varias tareas a varios libros: un trabajo por libro y tarea (POST /trabajos-lote).
  function lote(ids) {
    var aptas = D.tareas.filter(function (t) { return t.activa !== false && ['imagenes', 'capturas', 'ejercicios', 'libre'].indexOf(t.tipo) >= 0; });
    var f = el('div', { class: 'ar-form' }), chks = {};
    if (!aptas.length) f.appendChild(el('div', { class: 'ar-ayuda', text: 'No hay tareas de imágenes, capturas, ejercicios o libres. Crealas en Configuración → Tareas.' }));
    var cajaT = el('div', { class: 'ar-lote-tareas' });
    aptas.forEach(function (t) {
      var c = conexion(t.conexion), m = c && (c.modelos || []).filter(function (x) { return x.id === t.modelo; })[0];
      var malVision = TIPOS[t.tipo].vision && m && !m.vision;
      chks[t.id] = el('input', { type: 'checkbox', disabled: malVision });
      cajaT.appendChild(el('label', { class: 'chk' }, [chks[t.id], TIPOS[t.tipo].t + ' · ' + t.nombre, el('span', { class: 'ar-meta', text: ' · ' + t.modelo + (t.tipo === 'ejercicios' ? ' · al banco de ejercicios' : '') + (malVision ? ' · su modelo no ve imágenes' : '') })]));
    });
    f.appendChild(grupo('Qué hacer (podés elegir varias)', cajaT));
    var pSeguir = el('input', { type: 'radio', name: 'lotePag', checked: true }), pTodo = el('input', { type: 'radio', name: 'lotePag' });
    f.appendChild(grupo('Páginas', el('div', {}, [el('label', { class: 'chk' }, [pSeguir, 'Seguir donde quedó cada libro (no repite páginas ya hechas)']), el('label', { class: 'chk' }, [pTodo, 'Todo el libro'])])));
    var cTodo = el('input', { type: 'radio', name: 'loteCant', checked: true }), cHasta = el('input', { type: 'radio', name: 'loteCant' }), cN = el('input', { class: 'ar-in', type: 'number', min: 1, max: 500, value: 40, style: 'width:80px' });
    f.appendChild(grupo('Cantidad', el('div', {}, [el('label', { class: 'chk' }, [cTodo, 'Todo lo que encuentre (lo frena el tope de gasto de cada tarea)']), el('label', { class: 'chk' }, [cHasta, 'Hasta', cN, 'por libro y tarea'])])));
    var cuenta = el('div', { class: 'ar-ayuda' });
    var contar = function () { var n = Object.keys(chks).filter(function (k) { return chks[k].checked; }).length; cuenta.textContent = n ? 'Se crean hasta ' + (n * ids.length) + ' trabajos (' + ids.length + (ids.length === 1 ? ' libro' : ' libros') + ' × ' + n + (n === 1 ? ' tarea' : ' tareas') + '). Corren de a 3 y el resto espera su turno.' : 'Elegí al menos una tarea.'; };
    Object.keys(chks).forEach(function (k) { chks[k].addEventListener('change', contar); }); contar();
    f.appendChild(cuenta);
    var err = el('div', { class: 'ar-err' }); f.appendChild(err);
    dialogo('Lanzar tareas a ' + (ids.length === 1 ? '1 libro' : ids.length + ' libros'), f, [btn('Cancelar', null, cerrar), btn('Lanzar', 'play_arrow', async function (ev) {
      var b = ev.currentTarget; b.disabled = true;
      try {
        var r = await api('/superadmin/armador/trabajos-lote', { fuentes: ids, tareas: Object.keys(chks).filter(function (k) { return chks[k].checked; }), paginas: pTodo.checked ? 'todo' : 'seguir', cantidad: cTodo.checked ? 0 : cN.value });
        cerrar();
        ELEGIDOS = {};
        toast((r.lanzados === 1 ? '1 trabajo en marcha' : r.lanzados + ' trabajos en marcha') + (r.salteados ? ' · ' + r.salteados + ' ya estaban hechos enteros' : '') + (r.avisos && r.avisos.length ? ' · ' + r.avisos.join(' · ') : '') + '.');
        if (window.ciBarra) window.ciBarra(); cargar();
      } catch (e) { err.textContent = e.message; b.disabled = false; }
    }, 'pri')]);
  }

  // ── Banco de imágenes ──
  function tarjetaImagen(i) {
    var ORIG = { docente: ['Del material del profe', 'az'], web: ['Nota de actualidad', 'am'] }[i.origen];
    return el('button', { type: 'button', class: 'ar-img', onclick: function () { editarImagen(i); } }, [el('img', { src: i.url, alt: i.titulo, loading: 'lazy' }),
      el('div', {}, [ORIG ? chip(ORIG[0], ORIG[1]) : null, el('b', { text: i.titulo || '(sin título)' }), el('small', { text: (i.fuente && i.fuente.nombre ? i.fuente.nombre + (i.autor ? ' · Prof. ' + i.autor : '') + (i.fuente.pagina ? ' · p. ' + i.fuente.pagina : '') : i.tipo) })])]);
  }
  function tabBanco(p) {
    var q = el('input', { class: 'ar-in', type: 'search', placeholder: 'Buscar por título o etiqueta…', style: 'max-width:340px' });
    var g = el('div', { class: 'ar-banco' }), ORIGEN = BANCO_ORIGEN, chipsO = el('div', { class: 'ci-chips', style: 'margin:0 0 10px' });
    p.appendChild(el('div', { class: 'ar-barra' }, [q, el('p', { text: 'Los docentes las ven en el editor del cuadernillo, en «Agregar → Imagen guardada».' }),
      btn('Comprimir las que ya están', 'compress', async function (ev) { var b2 = ev.currentTarget; b2.disabled = true; try { var r = await api('/superadmin/armador/banco/comprimir', {}); toast(r.yaCorria ? 'Ya se está comprimiendo.' : 'Comprimiendo ' + r.imagenes + ' imágenes en segundo plano (WebP, como las subidas de docentes y alumnos).'); } catch (e) { toast(e.message); b2.disabled = false; } }, 'peq')]));
    p.appendChild(chipsO); p.appendChild(g);
    var tm = null;
    async function buscar() {
      var r = await api('/superadmin/armador/banco?q=' + encodeURIComponent(q.value.trim()) + '&origen=' + ORIGEN);
      // Chips por origen: de libros, del material del profe y notas de actualidad.
      chipsO.textContent = '';
      var k = r.cuentas || { libro: 0, docente: 0, web: 0, notas: 0 };
      [['', 'Todas', k.libro + k.docente + k.web], ['libro', 'De libros', k.libro], ['docente', 'Del material del profe', k.docente], ['web', 'Notas de actualidad', k.notas || 0]].forEach(function (o) {
        chipsO.appendChild(el('button', { type: 'button', class: ORIGEN === o[0] ? 'on' : '', onclick: function () { ORIGEN = BANCO_ORIGEN = o[0]; buscar(); } }, [o[1] + ' (' + o[2] + ')']));
      });
      g.textContent = '';
      if (ORIGEN === 'web') { q.hidden = true; return notasWeb(g); }
      q.hidden = false;
      if (!r.imagenes.length) g.appendChild(el('div', { class: 'ar-vacio', style: 'grid-column:1/-1', text: q.value ? 'No hay imágenes con eso.' : 'El banco está vacío. Lanzá una tarea de «Extraer imágenes» o «Guardar capturas».' }));
      r.imagenes.forEach(function (i) { g.appendChild(tarjetaImagen(i)); });
    }
    q.oninput = function () { clearTimeout(tm); tm = setTimeout(buscar, 300); };
    buscar();
  }
  // Notas de actualidad (specs/cuadernillo-fuentes.spec.md, C2): las notas recortadas y la lista de sitios.
  var BANCO_ORIGEN = '';
  async function notasWeb(g) {
    var r = await api('/superadmin/armador/notas');
    var cont = el('div', { style: 'grid-column:1/-1' });
    g.appendChild(cont);
    cont.appendChild(el('p', { class: 'ar-ayuda', text: 'Se toma solo el título, la bajada y el primer párrafo, con fuente, fecha y enlace (derecho de cita). Las fotos, solo de sitios abiertos. Si quitás una nota, sale de los cuadernillos que están en revisión y no se vuelve a usar.' }));
    if (!r.notas.length) cont.appendChild(el('div', { class: 'ar-vacio', text: 'Todavía no hay notas. Se buscan al armar un cuadernillo con «Notas de actualidad».' }));
    var lista = el('div', { class: 'ar-notas' }); cont.appendChild(lista);
    r.notas.forEach(function (n) {
      var f = n.fecha ? window.Fecha.fechaCorta(n.fecha) : '';
      lista.appendChild(el('div', { class: 'ar-nota' }, [
        n.imagen ? el('img', { src: n.imagen, alt: '', loading: 'lazy' }) : null,
        el('div', {}, [el('small', { class: 'ar-nota-fuente', text: n.sitio + (f ? ' · ' + f : '') }), el('b', { text: n.titulo }), el('p', { text: n.bajada || n.parrafo }),
          el('div', { class: 'ar-barra' }, [el('a', { class: 'ar-btn peq', href: n.url, target: '_blank', rel: 'noopener' }, [ic('open_in_new'), 'Ver la nota']),
            btn('Quitar', 'delete', async function (ev) { var b = ev.currentTarget; if (!b.dataset.ok) { b.dataset.ok = 1; b.lastChild.textContent = '¿Quitarla?'; return; }
              var x = await api('/superadmin/armador/notas/' + n.id + '/quitar', {}); toast(x.sacada ? 'Quitada (también de ' + x.sacada + (x.sacada > 1 ? ' lugares' : ' lugar') + ' en cuadernillos en revisión).' : 'Quitada.'); pintar(); }, 'rojo')])])]));
    });
    // Sitios de confianza
    var tb = el('tbody');
    r.sitios.forEach(function (x) {
      tb.appendChild(el('tr', {}, [el('td', {}, [el('b', { text: x.nombre }), el('div', { class: 'ar-meta', text: x.dominio + (x.rss ? ' · con canal RSS' : '') })]),
        el('td', {}, [el('span', { class: 'ar-chip ' + (x.abierto ? 'ok' : ''), text: x.abierto ? 'Abierto: con foto' : 'Diario: sin foto' })]),
        el('td', {}, [btn('Quitar', 'close', async function () { await api('/superadmin/armador/sitios', { quitar: x.id }); pintar(); })])]));
    });
    var dom = el('input', { class: 'ar-in', placeholder: 'dominio, p. ej. unidiversidad.com.ar' }), nom = el('input', { class: 'ar-in', placeholder: 'nombre' }),
      rss = el('input', { class: 'ar-in', placeholder: 'canal RSS (opcional)' }), ab = el('input', { type: 'checkbox' }), er = el('div', { class: 'ar-err' });
    cont.appendChild(el('div', { class: 'ar-card', style: 'margin-top:16px' }, [el('h4', {}, [ic('public'), ' Sitios de confianza']),
      el('p', { class: 'ar-ayuda', text: 'Las notas se buscan solo en estos sitios, de los últimos 12 meses, respetando robots.txt y sin saltear muros de pago. «Abierto» = público o de licencia abierta (se puede usar su foto).' }),
      el('div', { class: 'ar-scroll' }, [el('table', { class: 'ar-tabla' }, [tb])]),
      el('div', { class: 'ar-barra', style: 'margin-top:10px;flex-wrap:wrap' }, [dom, nom, rss, el('label', { class: 'ar-meta', style: 'display:flex;gap:6px;align-items:center' }, [ab, 'Abierto']),
        btn('Agregar', 'add', async function () { try { await api('/superadmin/armador/sitios', { dominio: dom.value, nombre: nom.value, rss: rss.value, abierto: ab.checked }); pintar(); } catch (e) { er.textContent = e.message; } }, 'pri')]), er]));
  }
  function editarImagen(i) {
    var tit = el('input', { class: 'ar-in', value: i.titulo, maxlength: 140 }), des = el('textarea', { class: 'ar-in', style: 'min-height:60px', maxlength: 600 }), tags = el('input', { class: 'ar-in', value: (i.tags || []).join(', ') });
    des.value = i.descripcion || '';
    var err = el('div', { class: 'ar-err' });
    var c = el('div', { class: 'ar-form' }, [el('img', { src: i.url, alt: '', style: 'max-width:100%;max-height:340px;object-fit:contain;background:#f8f9fa;border-radius:10px' }),
      i.fuente && i.fuente.nombre ? el('div', { class: 'ar-meta', text: 'Fuente: ' + i.fuente.nombre + (i.fuente.pagina ? ', página ' + i.fuente.pagina : '') + ' · ' + i.ancho + '×' + i.alto + ' px' }) : null,
      campo('Título', tit), campo('Descripción', des), campo('Etiquetas (separadas por coma)', tags), err]);
    dialogo('Imagen del banco', c, [btn('Quitar del banco', 'delete', async function (ev) { var b = ev.currentTarget; if (!b.dataset.ok) { b.dataset.ok = 1; b.lastChild.textContent = '¿Seguro? (los cuadernillos que ya la usan la conservan)'; return; } await api('/superadmin/armador/banco/' + i.id + '/borrar', {}); cerrar(); cargar(); }, 'rojo'),
      btn('Guardar', 'save', async function () { try { await api('/superadmin/armador/banco/' + i.id, { titulo: tit.value, descripcion: des.value, tags: tags.value }); cerrar(); toast('Guardado.'); pintar(); } catch (e) { err.textContent = e.message; } }, 'pri')]);
  }

  // ── Cuadernillos de la biblioteca ──
  function tabBiblioteca(p) {
    p.appendChild(el('div', { class: 'ar-barra' }, [el('p', { text: 'Lo que arma el Armador queda «en revisión»: los docentes todavía no lo ven. Abrilo, corregilo en el editor y pasalo a la biblioteca.' })]));
    if (!D.cuadernillos.length) return p.appendChild(el('div', { class: 'ar-vacio', text: 'Todavía no hay cuadernillos en la biblioteca.' }));
    var esc = {}; D.escuelas.forEach(function (e) { esc[e.id] = e.nombre; });
    var tb = el('tbody');
    D.cuadernillos.forEach(function (c) {
      var rev = c.estado === 'revision';
      tb.appendChild(el('tr', {}, [el('td', {}, [el('b', { text: c.titulo }), el('div', { class: 'ar-meta', text: [c.materia, esc[c.school]].filter(Boolean).join(' · ') })]),
        el('td', {}, [chip(rev ? 'En revisión' : 'En la biblioteca', rev ? 'am' : 'ok')]),
        el('td', { text: c.dcp == null ? '—' : c.dcp + ' % del DCP' }),
        el('td', {}, [el('div', { class: 'ar-acc' }, [el('a', { class: 'ar-btn peq', href: '/cuadernillos/' + c.id, target: '_blank' }, [ic('edit'), 'Editar']), el('a', { class: 'ar-btn peq', href: '/cuadernillos/' + c.id + '/ver?clave=1', target: '_blank' }, [ic('visibility'), 'Ver']),
          btn(rev ? 'Pasar a la biblioteca' : 'Volver a revisión', rev ? 'library_add_check' : 'undo', async function () { await api('/superadmin/armador/cuadernillos/' + c.id + '/estado', { estado: rev ? 'biblioteca' : 'revision' }); toast(rev ? 'Ya lo ven los docentes de la materia.' : 'Los docentes ya no lo ven.'); cargar(); }, rev ? 'pri peq' : 'peq')])])]));
    });
    p.appendChild(el('div', { class: 'ar-scroll' }, [el('table', { class: 'ar-tabla' }, [el('thead', {}, [el('tr', {}, ['Cuadernillo', 'Estado', 'Control DCP', ''].map(function (h) { return el('th', { text: h }); }))]), tb])]));
  }

  // ── Conexiones ──
  function tabConexiones(p) {
    p.appendChild(el('div', { class: 'ar-barra' }, [el('p', { text: 'Sirve cualquier proveedor con API compatible con OpenAI (también OpenCode Zen y Go). Una conexión puede tener muchos modelos: cada tarea elige el suyo.' }), btn('Nueva conexión', 'add', function () { editarConexion(null); }, 'pri')]));
    if (!D.conexiones.length) return p.appendChild(el('div', { class: 'ar-vacio', text: 'Todavía no hay conexiones.' }));
    var g = el('div', { class: 'ar-grid' });
    D.conexiones.forEach(function (c) {
      var msg = el('div', { class: 'ar-meta', text: c.probadoEn ? (c.probadoOk ? '✓ ' : '✗ ') + (c.probadoMsg || '') + ' · ' + fecha(c.probadoEn) : 'Sin probar todavía.' });
      var mods = el('div', { class: 'ar-meta' });
      c.modelos.slice(0, 8).forEach(function (m) { mods.appendChild(chip(m.id + (m.vision ? ' 👁' : ''), m.vision ? 'az' : '')); });
      if (c.modelos.length > 8) mods.appendChild(el('span', { text: '+' + (c.modelos.length - 8) + ' más' }));
      g.appendChild(el('div', { class: 'ar-card' }, [
        el('h4', {}, [el('span', { class: 'ar-ic', style: 'background:#202124' }, [ic('key')]), el('span', { text: c.nombre })]),
        el('div', { class: 'ar-meta' }, [chip(D.proveedores[c.proveedor] ? D.proveedores[c.proveedor].nombre : c.proveedor), c.tieneClave ? chip('clave ••••' + c.claveFin, 'ok') : chip('sin clave', 'no')]),
        el('div', { class: 'ar-meta', text: c.baseUrl }), mods.childNodes.length ? mods : el('div', { class: 'ar-meta', text: 'Sin modelos: tocá «Traer modelos».' }), msg,
        el('div', { class: 'ar-acc' }, [
          btn('Traer modelos', 'sync', async function (ev) { var b = ev.currentTarget; b.disabled = true; try { await api('/superadmin/armador/conexiones/' + c.id + '/modelos', {}); toast('Modelos actualizados.'); cargar(); } catch (e) { msg.textContent = '✗ ' + e.message; b.disabled = false; } }, 'peq'),
          btn('Probar', 'bolt', function () { probarConexion(c, msg); }, 'peq'),
          btn('Editar', 'edit', function () { editarConexion(c); }, 'peq'),
          btn('Borrar', 'delete', async function (ev) { var b = ev.currentTarget; if (!b.dataset.ok) { b.dataset.ok = 1; b.lastChild.textContent = '¿Seguro?'; return; } try { await api('/superadmin/armador/conexiones/' + c.id + '/borrar', {}); cargar(); } catch (e) { msg.textContent = e.message; } }, 'peq rojo')]),
      ]));
    });
    p.appendChild(g);
  }
  // Probar: con un solo modelo prueba directo; con varios deja elegir cuál (el primero de la lista
  // puede ser uno que la cuenta no tiene habilitado, como pasa en OpenCode Go).
  async function correrPrueba(c, modelo, msg) {
    msg.textContent = 'Probando ' + modelo + '…';
    try { var r = await api('/superadmin/armador/conexiones/' + c.id + '/probar', { modelo: modelo }); toast(r.ok ? 'La conexión funciona.' : 'No funcionó: ' + r.mensaje); cargar(); }
    catch (e) { msg.textContent = '✗ ' + e.message; }
  }
  function probarConexion(c, msg) {
    if (c.modelos.length <= 1) return correrPrueba(c, c.modelos[0] ? c.modelos[0].id : '', msg);
    var usados = D.tareas.filter(function (t) { return t.conexion === c.id; }).map(function (t) { return t.modelo; });
    var previo = (/^(\S+) respondió/.exec(c.probadoMsg || '') || [])[1];
    var elegido = usados[0] || previo || c.modelos[0].id;
    var sel = select(c.modelos.map(function (m) { return [m.id, m.id + (m.vision ? ' 👁' : '') + (usados.indexOf(m.id) >= 0 ? ' (lo usa una tarea)' : '')]; }), elegido);
    dialogo('Probar ' + c.nombre, el('div', {}, [campo('Modelo', sel, 'Se le manda un pedido corto y se mide cuánto tarda en contestar.')]),
      [btn('Cancelar', null, cerrar), btn('Probar', 'bolt', function () { cerrar(); correrPrueba(c, sel.value, msg); }, 'pri')]);
  }
  function editarConexion(c) {
    c = c || { proveedor: 'deepseek', nombre: '', baseUrl: D.proveedores.deepseek.baseUrl, jsonNativo: true, modelos: [] };
    var prov = select(Object.keys(D.proveedores).map(function (k) { return [k, D.proveedores[k].nombre]; }), c.proveedor);
    var nombre = el('input', { class: 'ar-in', value: c.nombre, maxlength: 60, placeholder: 'Ej.: DeepSeek de la plataforma' });
    var url = el('input', { class: 'ar-in', value: c.baseUrl, placeholder: 'https://…/v1' });
    var clave = el('input', { class: 'ar-in', type: 'password', autocomplete: 'off', placeholder: c.tieneClave ? '••••' + c.claveFin + ' (dejalo vacío para no cambiarla)' : 'Pegá acá la clave de la API' });
    var json = el('input', { type: 'checkbox', checked: c.jsonNativo });
    var nota = el('div', { class: 'ar-ayuda', style: 'margin:0' });
    var verNota = function () { var P = D.proveedores[prov.value]; nota.textContent = P && P.nota ? 'ℹ ' + P.nota : ''; };
    prov.onchange = function () { var P = D.proveedores[prov.value]; if (P.baseUrl) url.value = P.baseUrl; json.checked = P.jsonNativo; if (!nombre.value) nombre.placeholder = P.nombre; verNota(); };
    verNota();
    var lista = el('div', { class: 'ar-fuentes-sel' }), modelos = c.modelos.map(function (m) { return { id: m.id, vision: m.vision }; });
    var nuevo = el('input', { class: 'ar-in', placeholder: 'Agregar un modelo a mano (ej.: deepseek-v4-flash)' });
    function pintarModelos() {
      lista.textContent = '';
      if (!modelos.length) lista.appendChild(el('div', { class: 'ar-ayuda', text: 'Guardá la conexión y tocá «Traer modelos», o agregalos a mano.' }));
      modelos.forEach(function (m, i) {
        var v = el('input', { type: 'checkbox', checked: m.vision, onchange: function () { m.vision = v.checked; } });
        lista.appendChild(el('div', { class: 'f' }, [el('span', { text: m.id }), el('label', { class: 'chk' }, [v, 've imágenes']), btn('', 'close', function () { modelos.splice(i, 1); pintarModelos(); }, 'peq')]));
      });
    }
    nuevo.onkeydown = function (ev) { if (ev.key === 'Enter' && nuevo.value.trim()) { ev.preventDefault(); modelos.push({ id: nuevo.value.trim(), vision: false }); nuevo.value = ''; pintarModelos(); } };
    pintarModelos();
    var err = el('div', { class: 'ar-err' });
    var f = el('div', { class: 'ar-form' }, [el('div', { class: 'fila' }, [campo('Proveedor', prov), campo('Nombre', nombre)]), nota, campo('Dirección de la API', url),
      campo('Clave de la API', clave, 'Se guarda cifrada en el servidor y nunca se vuelve a mostrar completa (solo los últimos 4 caracteres).'),
      el('label', { class: 'chk' }, [json, 'El proveedor acepta «respuesta en JSON» (response_format)']),
      campo('Modelos', lista, 'Marcá «ve imágenes» en los modelos de visión: son los que sirven para extraer imágenes y capturas.'), nuevo, err]);
    dialogo(c.id ? 'Editar conexión' : 'Nueva conexión', f, [btn('Cancelar', null, cerrar), btn('Guardar', 'save', async function () {
      try {
        await api('/superadmin/armador/conexiones', { id: c.id, proveedor: prov.value, nombre: nombre.value, baseUrl: url.value, clave: clave.value, jsonNativo: json.checked, modelos: modelos });
        clave.value = ''; cerrar(); toast('Conexión guardada. Ahora tocá «Traer modelos» y «Probar».'); cargar();
      } catch (e) { err.textContent = e.message; }
    }, 'pri')]);
  }

  cargar().catch(function (e) { $('arPanel').textContent = ''; $('arPanel').appendChild(el('div', { class: 'ar-vacio', text: 'No se pudo cargar: ' + e.message })); });
})();
