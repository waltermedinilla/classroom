// Libro de temas (specs/libro-de-temas.spec.md) — el componente del navegador.
// Lo usan la solapa "Libro" de la materia y la pantalla /libro/:courseId (revisión).
// Todo lo que viene del servidor se escapa antes de ir al HTML.
(function () {
  'use strict';

  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var fechaCorta = function (f) { return f ? f.slice(8, 10) + '/' + f.slice(5, 7) : ''; };
  var TIPO_COLOR = { clase: 'cl', virtual: 'vi', evaluacion: 'ev', ausente: 'au', sinActividad: 'sa' };
  var SIN_TEXTO = ['ausente', 'sinActividad'];

  function avisoObjetivo(o) {
    o = String(o || '').trim();
    if (!o) return '';
    if (/\s/.test(o)) return 'Un solo verbo en infinitivo (por ejemplo: "Identificar").';
    if (!/(ar|er|ir|ír)(se)?$/i.test(o)) return 'Tiene que ser un verbo en infinitivo (-ar, -er, -ir).';
    return '';
  }

  async function pedir(url, body) {
    var opts = body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
    var r = await fetch(url, opts);
    var d = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(d.error || 'No se pudo. Probá de nuevo.');
    return d;
  }

  function Libro(root) {
    this.root = root;
    this.id = root.getAttribute('data-course');
    this.base = '/libro/' + this.id;
    this.filtro = 'pendientes';
    this.varios = false;
    this.elegidas = new Set();
    this.abierta = null;
    this.data = null;
  }

  Libro.prototype.cargar = async function (mantenerAbierta) {
    var abierta = mantenerAbierta ? this.abierta : null;
    try {
      this.data = await pedir(this.base + '/data');
    } catch (e) {
      this.root.innerHTML = '<div class="lb-aviso">' + esc(e.message) + '</div>';
      return;
    }
    if (this.data.resumen.pendientes === 0 && this.filtro === 'pendientes' && !this._primera) this.filtro = 'todas';
    this._primera = true;
    this.abierta = abierta;
    this.render();
  };

  Libro.prototype.render = function () {
    var d = this.data, p = d.permisos, self = this;
    var h = '';
    // Encabezado
    h += '<div class="lb-cab"><div><div class="lb-tit">Libro de temas · ' + esc(d.materia) + ' · ' + esc(d.curso) + '</div>'
      + '<div class="lb-sub">' + esc(d.docentes.join(', ') || 'Sin docente') + ' · desde el ' + fechaCorta(d.inicio) + '</div></div>'
      + '<div class="lb-acc"><a class="lb-btn" href="' + this.base + '/imprimir" target="_blank" rel="noopener"><span class="material-symbols-outlined">print</span>Imprimir / PDF</a></div></div>';

    if (d.sinHorario) {
      h += '<div class="lb-aviso">Esta materia no tiene horario cargado, así que el libro no puede armar las filas. '
        + (p.editar ? 'Pedile a secretaría que cargue el horario de la materia.' : 'Cargalo desde Secretaría → Horario oficial → Pasar a las materias.') + '</div>';
      this.root.innerHTML = h;
      return;
    }

    // Atraso a la vista
    var r = d.resumen;
    if (r.pendientes) {
      h += '<div class="lb-atraso"><span class="material-symbols-outlined">schedule</span><div><b>'
        + (p.editar ? 'Tu libro' : 'El libro') + ' está sin llenar desde el ' + fechaCorta(r.sinLlenarDesde) + '</b> — '
        + r.pendientes + (r.pendientes === 1 ? ' módulo pendiente' : ' módulos pendientes') + '</div>'
        + (p.editar ? '<button class="lb-btn pri" data-acc="primera">Ir al primero</button>' : '') + '</div>';
    } else {
      h += '<div class="lb-aldia"><span class="material-symbols-outlined">task_alt</span>Al día: ' + r.completas + ' módulos completos.</div>';
    }

    // Visado
    if (d.visado || p.visar) {
      h += '<div class="lb-visado">';
      if (d.visado) h += '<span class="lb-chip vis"><span class="material-symbols-outlined">verified</span>Visado hasta el ' + fechaCorta(d.visado.hasta) + '</span> <span class="lb-sub">por ' + esc(d.visado.por) + '</span>';
      else h += '<span class="lb-sub">Sin visar.</span>';
      if (p.visar) h += '<span class="lb-visar"><label class="lb-sub">Visar hasta <input type="date" class="lb-in" id="lbVisarHasta" max="' + d.hoy + '" value="' + d.hoy + '"></label>'
        + '<button class="lb-btn pri" data-acc="visar">Visar</button>'
        + (p.reabrir && d.visado ? '<button class="lb-btn" data-acc="reabrir">Reabrir</button>' : '') + '</span>';
      h += '</div>';
    }

    // Barra
    h += '<div class="lb-barra"><div class="lb-seg">'
      + '<button class="' + (this.filtro === 'pendientes' ? 'on' : '') + '" data-filtro="pendientes">Pendientes (' + r.pendientes + ')</button>'
      + '<button class="' + (this.filtro === 'todas' ? 'on' : '') + '" data-filtro="todas">Todo el libro</button></div>';
    if (p.editar) h += '<button class="lb-btn ' + (this.varios ? 'pri' : '') + '" data-acc="varios"><span class="material-symbols-outlined">checklist</span>'
      + (this.varios ? 'Cancelar selección' : 'Llenar varios') + '</button>';
    h += '</div>';

    if (this.varios) {
      h += '<div class="lb-varios"><b>' + this.elegidas.size + '</b> módulos elegidos. Tildá los pendientes y completá una sola vez.'
        + (this.elegidas.size ? ' <button class="lb-btn pri" data-acc="llenarVarios">Completar ' + this.elegidas.size + '</button>' : '') + '</div>';
      if (this.abierta === '__varios__') h += this.editor({ clave: '__varios__', tipoSugerido: 'clase' }, true);
    }

    // Filas
    var filas = d.filas.filter(function (f) { return !f.futura && (self.filtro === 'todas' || f.pendiente); });
    if (!filas.length) {
      h += '<p class="lb-sub" style="padding:12px 4px">' + (this.filtro === 'pendientes' ? 'No hay módulos pendientes. ¡Al día!' : 'Todavía no hay módulos.') + '</p>';
    } else {
      h += '<div class="lb-tabla" role="table"><div class="lb-fila lb-head" role="row"><span></span><span>Fecha</span><span>Objetivo</span><span>Contenido</span><span>Actividades</span><span></span></div>';
      filas.forEach(function (f) { h += self.fila(f); });
      h += '</div>';
    }
    this.root.innerHTML = h;
    this.enlazar();
  };

  Libro.prototype.fila = function (f) {
    var p = this.data.permisos;
    var editable = p.editar && !f.visada && !f.futura;
    var cls = 'lb-fila' + (f.pendiente ? ' pend' : '') + (f.visada ? ' vis' : '') + (this.abierta === f.clave ? ' abierta' : '');
    var h = '<div class="' + cls + '" role="row" id="f-' + esc(f.clave.replace(/\|/g, '-')) + '" data-clave="' + esc(f.clave) + '">';
    h += '<span>' + (this.varios && editable ? '<input type="checkbox" class="lb-tilde" aria-label="Elegir ' + esc(f.fechaCorta) + '"' + (this.elegidas.has(f.clave) ? ' checked' : '') + '>' : '') + '</span>';
    h += '<span class="lb-fecha"><b>' + esc(f.fechaCorta) + '</b><small>' + esc(f.label) + (f.n ? ' · módulo ' + f.n : '') + '</small>';
    if (f.especial) h += '<small class="lb-esp">' + esc(f.especial.nombre || f.especial.tipo) + '</small>';
    if (f.fueraDeHorario) h += '<small class="lb-esp">fuera del horario actual</small>';
    h += '</span>';
    if (f.tipo && SIN_TEXTO.indexOf(f.tipo) >= 0) {
      h += '<span class="lb-span3"><span class="lb-chip ' + TIPO_COLOR[f.tipo] + '">' + esc(this.etiqueta(f.tipo)) + '</span> ' + esc(f.contenido) + '</span>';
    } else if (f.tipo) {
      h += '<span data-l="Objetivo">' + (f.tipo !== 'clase' ? '<span class="lb-chip ' + TIPO_COLOR[f.tipo] + '">' + esc(this.etiqueta(f.tipo)) + '</span> ' : '') + esc(f.objetivo)
        + (f.aviso ? ' <span class="lb-warn" title="' + esc(f.aviso) + '">⚠</span>' : '') + '</span>'
        + '<span data-l="Contenido">' + esc(f.contenido) + '</span><span data-l="Actividades">' + esc(f.actividades) + '</span>';
    } else {
      h += '<span class="lb-span3 lb-pendtxt">' + (f.tipoSugerido === 'virtual' ? 'Pendiente · día virtual' : f.tipoSugerido === 'ausente' ? 'Pendiente · licencia del docente' : 'Pendiente') + '</span>';
    }
    h += '<span class="lb-acciones">';
    if (f.visada) h += '<span class="lb-chip vis" title="Visado">✓ visado</span>';
    if (editable && !this.varios) h += '<button class="lb-btn chico" data-acc="abrir">' + (f.tipo ? 'Editar' : 'Completar') + '</button>';
    if (p.revisar) h += '<button class="lb-btn chico" data-acc="observar" title="Dejar una observación"><span class="material-symbols-outlined">rate_review</span></button>';
    h += '</span>';
    if (f.observaciones && f.observaciones.length) {
      h += '<div class="lb-obs">' + f.observaciones.map(function (o) {
        return '<div><span class="material-symbols-outlined">comment</span><b>' + esc(o.autorNombre) + ':</b> ' + esc(o.texto) + '</div>';
      }).join('') + '</div>';
    }
    if (this.abierta === f.clave) h += this.editor(f, false);
    if (this.abierta === 'obs:' + f.clave) {
      h += '<div class="lb-editor"><textarea class="lb-in" id="lbObs" maxlength="300" rows="2" placeholder="Observación para el docente (por ejemplo: falta el contenido)"></textarea>'
        + '<div class="lb-ed-acc"><button class="lb-btn" data-acc="cerrar">Cancelar</button><button class="lb-btn pri" data-acc="guardarObs">Guardar observación</button></div></div>';
    }
    h += '</div>';
    return h;
  };

  Libro.prototype.etiqueta = function (t) {
    var x = (this.data.tipos || []).filter(function (y) { return y.id === t; })[0];
    return x ? x.label : t;
  };

  Libro.prototype.editor = function (f, varios) {
    var d = this.data, L = d.limites;
    var tipo = f.tipo || f.tipoSugerido || 'clase';
    var obj = f.objetivo || (tipo === 'virtual' ? 'Trabajar' : '');
    var h = '<div class="lb-editor" data-editor="' + esc(f.clave) + '">';
    if (varios) h += '<div class="lb-sub" style="margin-bottom:6px">Lo que escribas se guarda en los <b>' + this.elegidas.size + '</b> módulos elegidos.</div>';
    h += '<div class="lb-tipos" role="radiogroup" aria-label="Tipo de módulo">' + d.tipos.map(function (t) {
      return '<button type="button" role="radio" aria-checked="' + (t.id === tipo) + '" class="' + (t.id === tipo ? 'on' : '') + '" data-tipo="' + t.id + '">' + esc(t.label) + '</button>';
    }).join('') + '</div>';
    var oculto = SIN_TEXTO.indexOf(tipo) >= 0;
    h += '<div class="lb-campos' + (oculto ? ' sin' : '') + '">'
      + '<label class="c-obj">Objetivo <small class="lb-cont" data-for="objetivo"></small><input class="lb-in" data-campo="objetivo" maxlength="' + L.objetivo + '" value="' + esc(obj) + '" placeholder="Identificar"><small class="lb-avisoobj"></small></label>'
      + '<label class="c-con">Contenido <small class="lb-cont" data-for="contenido"></small><input class="lb-in" data-campo="contenido" maxlength="' + L.contenido + '" value="' + esc(f.contenido) + '" placeholder="Componentes de la placa madre"></label>'
      + '<label class="c-act">Actividades <small class="lb-cont" data-for="actividades"></small><input class="lb-in" data-campo="actividades" maxlength="' + L.actividades + '" value="' + esc(f.actividades) + '" placeholder="Cuadro comparativo en Word"></label>'
      + '</div>';
    h += '<div class="lb-campos-nota' + (oculto ? '' : ' sin') + '"><label>Motivo (opcional) <input class="lb-in" data-campo="nota" maxlength="' + L.contenido + '" value="' + esc(oculto ? f.contenido : '') + '" placeholder="Acto, salida, licencia…"></label></div>';
    h += '<div class="lb-sug" hidden></div>';
    if (d.ia) h += '<div class="lb-ia" hidden><label>Contá en tus palabras qué hicieron <textarea class="lb-in" id="lbIaTexto" rows="2" maxlength="600" placeholder="Vimos diccionarios y armaron la tabla de la Copa en la compu"></textarea></label>'
      + '<div class="lb-ed-acc"><span class="lb-sub">La IA no recibe datos de tus alumnos. Revisá la propuesta antes de guardar.</span><button class="lb-btn pri" data-acc="iaPedir">Proponer</button></div></div>';
    h += '<div class="lb-ed-acc">';
    if (!varios) h += '<button class="lb-btn" data-acc="anterior" title="Copia el módulo anterior">Igual que el anterior</button><button class="lb-btn" data-acc="sugerencias">Sugerencias</button>';
    if (d.ia) h += '<button class="lb-btn" data-acc="iaAbrir"><span class="material-symbols-outlined">auto_awesome</span>Ayudame a redactar</button>';
    h += '<span class="lb-sp"></span><span class="lb-est" role="status"></span>';
    if (!varios && f.tipo) h += '<button class="lb-btn" data-acc="vaciar">Vaciar</button>';
    h += '<button class="lb-btn" data-acc="cerrar">Cancelar</button><button class="lb-btn pri" data-acc="guardar">Guardar</button></div>';
    h += '</div>';
    return h;
  };

  Libro.prototype.enlazar = function () {
    var self = this, root = this.root;
    root.querySelectorAll('[data-filtro]').forEach(function (b) {
      b.onclick = function () { self.filtro = b.getAttribute('data-filtro'); self.render(); };
    });
    root.querySelectorAll('.lb-tilde').forEach(function (c) {
      c.onchange = function () {
        var k = c.closest('[data-clave]').getAttribute('data-clave');
        if (c.checked) self.elegidas.add(k); else self.elegidas.delete(k);
        self.abierta = null; self.render();
      };
    });
    root.querySelectorAll('[data-acc]').forEach(function (b) {
      b.onclick = function (ev) { ev.preventDefault(); self.accion(b.getAttribute('data-acc'), b); };
    });
    var ed = root.querySelector('.lb-editor[data-editor]');
    if (ed) this.enlazarEditor(ed);
  };

  Libro.prototype.enlazarEditor = function (ed) {
    var d = this.data;
    var contar = function () {
      ['objetivo', 'contenido', 'actividades'].forEach(function (k) {
        var i = ed.querySelector('[data-campo="' + k + '"]'), c = ed.querySelector('.lb-cont[data-for="' + k + '"]');
        if (i && c) { c.textContent = i.value.length + '/' + d.limites[k]; c.classList.toggle('lleno', i.value.length >= d.limites[k]); }
      });
      var o = ed.querySelector('[data-campo="objetivo"]');
      ed.querySelector('.lb-avisoobj').textContent = o ? avisoObjetivo(o.value) : '';
    };
    ed.querySelectorAll('input.lb-in').forEach(function (i) { i.addEventListener('input', contar); });
    ed.querySelectorAll('[data-tipo]').forEach(function (b) {
      b.onclick = function () {
        ed.querySelectorAll('[data-tipo]').forEach(function (x) { x.classList.remove('on'); x.setAttribute('aria-checked', 'false'); });
        b.classList.add('on'); b.setAttribute('aria-checked', 'true');
        var t = b.getAttribute('data-tipo'), sin = SIN_TEXTO.indexOf(t) >= 0;
        ed.querySelector('.lb-campos').classList.toggle('sin', sin);
        ed.querySelector('.lb-campos-nota').classList.toggle('sin', !sin);
        var o = ed.querySelector('[data-campo="objetivo"]');
        if (t === 'virtual' && !o.value) o.value = 'Trabajar';
        if (t === 'evaluacion' && !o.value) o.value = 'Evaluar';
        contar();
      };
    });
    contar();
    var primero = ed.querySelector('[data-campo="objetivo"]');
    if (primero && !primero.value) primero.focus();
  };

  Libro.prototype.leerEditor = function (ed) {
    var on = ed.querySelector('[data-tipo].on');
    var tipo = on ? on.getAttribute('data-tipo') : 'clase';
    var val = function (k) { var i = ed.querySelector('[data-campo="' + k + '"]'); return i ? i.value : ''; };
    if (SIN_TEXTO.indexOf(tipo) >= 0) return { tipo: tipo, contenido: val('nota') };
    return { tipo: tipo, objetivo: val('objetivo'), contenido: val('contenido'), actividades: val('actividades') };
  };

  Libro.prototype.ponerEnEditor = function (ed, fila) {
    if (fila.tipo) { var b = ed.querySelector('[data-tipo="' + fila.tipo + '"]'); if (b) b.click(); }
    ['objetivo', 'contenido', 'actividades'].forEach(function (k) {
      var i = ed.querySelector('[data-campo="' + k + '"]');
      if (i && fila[k] != null && fila[k] !== '') { i.value = fila[k]; i.dispatchEvent(new Event('input')); }
    });
  };

  Libro.prototype.accion = async function (acc, btn) {
    var self = this, d = this.data;
    var filaEl = btn.closest('[data-clave]');
    var clave = filaEl ? filaEl.getAttribute('data-clave') : null;
    var ed = btn.closest('.lb-editor');
    var estado = ed ? ed.querySelector('.lb-est') : null;
    var decir = function (m) { if (estado) estado.textContent = m; };
    try {
      if (acc === 'primera') {
        this.filtro = 'pendientes'; this.abierta = d.resumen.primeraPendiente; this.render();
        var el = this.root.querySelector('.lb-fila.abierta'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (acc === 'abrir') { this.abierta = clave; this.render(); }
      else if (acc === 'cerrar') { this.abierta = null; this.render(); }
      else if (acc === 'varios') { this.varios = !this.varios; this.elegidas.clear(); this.abierta = null; this.filtro = 'pendientes'; this.render(); }
      else if (acc === 'llenarVarios') { this.abierta = '__varios__'; this.render(); }
      else if (acc === 'observar') { this.abierta = 'obs:' + clave; this.render(); var t = document.getElementById('lbObs'); if (t) t.focus(); }
      else if (acc === 'guardarObs') {
        var texto = document.getElementById('lbObs').value;
        await pedir(this.base + '/observar', { clave: clave, texto: texto });
        this.abierta = null; await this.cargar();
      } else if (acc === 'guardar') {
        var body = this.leerEditor(ed);
        var claves = ed.getAttribute('data-editor') === '__varios__' ? Array.from(this.elegidas) : [ed.getAttribute('data-editor')];
        body.claves = claves;
        if (ed.dataset.origen) body.origen = ed.dataset.origen;
        btn.disabled = true; decir('Guardando…');
        var r = await pedir(this.base + '/filas', body);
        this.elegidas.clear(); this.varios = false; this.abierta = null;
        await this.cargar();
        if (r.aviso) this.toast('Guardado. Ojo: ' + r.aviso);
        else this.toast(r.guardadas > 1 ? 'Guardados ' + r.guardadas + ' módulos.' : 'Guardado.');
      } else if (acc === 'vaciar') {
        await pedir(this.base + '/vaciar', { clave: ed.getAttribute('data-editor') });
        this.abierta = null; await this.cargar();
      } else if (acc === 'anterior') {
        var i = d.filas.findIndex(function (f) { return f.clave === ed.getAttribute('data-editor'); });
        for (var j = i - 1; j >= 0; j--) {
          if (d.filas[j].completa && d.filas[j].tipo) { this.ponerEnEditor(ed, d.filas[j]); decir('Copiado del ' + d.filas[j].fechaCorta + '.'); return; }
        }
        decir('No hay un módulo anterior completo.');
      } else if (acc === 'sugerencias') {
        var caja = ed.querySelector('.lb-sug');
        var fecha = ed.getAttribute('data-editor').split('|')[0];
        caja.hidden = false; caja.textContent = 'Buscando lo que hiciste ese día…';
        var s = await pedir(this.base + '/sugerencias?fecha=' + encodeURIComponent(fecha));
        if (!s.sugerencias.length) { caja.textContent = 'Ese día no hay actividades publicadas ni clases en la sala en vivo en esta materia.'; return; }
        caja.innerHTML = s.sugerencias.map(function (x, n) {
          return '<div class="lb-sug-it"><span>' + esc(x.texto) + ' — ¿lo usás?</span><button class="lb-btn chico" data-sug="' + n + '">Usar</button></div>';
        }).join('');
        caja.querySelectorAll('[data-sug]').forEach(function (b) {
          b.onclick = function (e) { e.preventDefault(); var x = s.sugerencias[Number(b.getAttribute('data-sug'))]; self.ponerEnEditor(ed, x.fila); ed.dataset.origen = x.origen; decir('Sugerencia aplicada: revisala y guardá.'); };
        });
      } else if (acc === 'iaAbrir') {
        var ia = ed.querySelector('.lb-ia'); ia.hidden = !ia.hidden; if (!ia.hidden) ed.querySelector('#lbIaTexto').focus();
      } else if (acc === 'iaPedir') {
        var tx = ed.querySelector('#lbIaTexto').value;
        var tipoOn = ed.querySelector('[data-tipo].on');
        btn.disabled = true; decir('Pidiendo una propuesta…');
        try {
          var p = await pedir(this.base + '/ia', { texto: tx, tipo: tipoOn ? tipoOn.getAttribute('data-tipo') : 'clase' });
          this.ponerEnEditor(ed, p.propuesta); ed.dataset.origen = 'ia';
          decir('Propuesta lista: revisala y guardá. Te quedan ' + p.quedan + ' pedidos hoy.');
        } finally { btn.disabled = false; }
      } else if (acc === 'visar') {
        var hasta = document.getElementById('lbVisarHasta').value;
        var pend = d.filas.filter(function (f) { return f.pendiente && f.fecha <= hasta; }).length;
        if (pend && !window.confirm('Hay ' + pend + ' módulos sin llenar hasta esa fecha. ¿Visar igual?')) return;
        await pedir(this.base + '/visar', { hasta: hasta });
        await this.cargar(); this.toast('Libro visado hasta el ' + fechaCorta(hasta) + '.');
      } else if (acc === 'reabrir') {
        await pedir(this.base + '/reabrir', {});
        await this.cargar(); this.toast('Libro reabierto.');
      }
    } catch (e) {
      if (btn) btn.disabled = false;
      if (estado) decir(e.message); else this.toast(e.message);
    }
  };

  Libro.prototype.toast = function (m) {
    var t = document.createElement('div');
    t.className = 'lb-toast'; t.setAttribute('role', 'status'); t.textContent = m;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 3500);
  };

  // Carga perezosa: en la materia, recién cuando se abre la solapa.
  function iniciar(root) {
    if (root._libro) return root._libro;
    root._libro = new Libro(root);
    root._libro.cargar();
    return root._libro;
  }
  window.LibroTemas = { iniciar: iniciar };
  document.querySelectorAll('.libro-temas[data-auto]').forEach(iniciar);
})();
