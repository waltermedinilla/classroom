// Ideas con IA — solapa de la materia (specs/ideas-con-ia.spec.md). Todo lo que viene del
// servidor (incluida la respuesta de la IA) se pinta con textContent.
(function () {
  'use strict';
  function el(tag, attrs, hijos) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') e.textContent = attrs[k]; else if (k === 'class') e.className = attrs[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]);
    });
    (hijos || []).forEach(function (h) { if (h) e.appendChild(typeof h === 'string' ? document.createTextNode(h) : h); });
    return e;
  }
  var icono = function (n) { return el('span', { class: 'material-symbols-outlined', text: n }); };
  async function pedir(url, body, crudo) {
    var o = body === undefined ? {} : crudo ? { method: 'POST', body: body } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
    var r = await fetch(url, o); var d = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(d.error || 'No se pudo.'); return d;
  }

  function Ideas(root) { this.root = root; this.id = root.getAttribute('data-course'); this.base = '/ideas/' + this.id; this.form = { tipo: 'tp', tema: '', modulos: 4, modalidad: 'Individual', indicaciones: '' }; this.resultado = null; }

  Ideas.prototype.cargar = async function () {
    try { this.d = await pedir(this.base + '/data'); } catch (e) { this.root.textContent = e.message; return; }
    if (!this.form.tema && this.d.perfil.faltan.length) this.form.tema = this.d.perfil.faltan[0];
    this.pintar();
    var self = this, prog = this.d.programa;
    if (prog && (prog.estado === 'pendiente' || prog.estado === 'procesando' || (prog.estado === 'listo' && !prog.tieneFicha && this.d.ia))) {
      clearTimeout(this._t); this._t = setTimeout(function () { self.cargar(); }, 6000);
    }
  };

  Ideas.prototype.pintar = function () {
    var d = this.d, self = this, r = this.root; r.textContent = '';
    r.appendChild(el('div', { class: 'ii-aviso' }, [icono('info'), el('span', { text: 'Tus pedidos a la IA quedan registrados y la administración de la plataforma puede verlos. A la IA no le llega ningún dato de tus alumnos.' })]));
    if (!d.ia) r.appendChild(el('div', { class: 'ii-aviso', style: 'background:#fef7e0;color:#8a5300' }, [icono('hourglass_top'), el('span', { text: 'La IA todavía no está activada en el servidor: ya podés cargar el programa, y los pedidos se habilitan cuando se active.' })]));

    // Perfil
    var p = d.perfil, perfil = el('div', { class: 'ii-card' }, [el('div', { class: 'ii-h' }, [icono('insights'), 'Perfil de la materia'])]);
    var prog = d.programa;
    perfil.appendChild(el('div', { class: 'ii-sub', text: prog ? ('Programa: ' + prog.nombre + ' · ' + ({ listo: prog.tieneFicha ? 'leído' : 'leído (falta la ficha)', pendiente: 'en espera de lectura…', procesando: 'leyendo…', sinTexto: 'no se pudo sacar texto', sinHerramienta: 'falta una herramienta en el servidor', error: 'error al leer' }[prog.estado] || prog.estado)) : 'Todavía no cargaste el programa.' }));
    if (p.avance != null) {
      perfil.appendChild(el('div', { style: 'margin:10px 0 2px', text: 'Avance del programa' }));
      perfil.appendChild(el('div', { class: 'ii-barra' }, [el('i', { style: 'width:' + p.avance + '%' })]));
      perfil.appendChild(el('div', { class: 'ii-sub', text: p.avance + ' % · ' + p.ejes.filter(function (e) { return e.dado; }).length + ' de ' + p.ejes.length + ' ejes con actividades' }));
      perfil.appendChild(el('div', { style: 'margin:10px 0 6px', text: 'Ya diste' }));
      perfil.appendChild(el('div', { class: 'ii-chips' }, p.ejes.filter(function (e) { return e.dado; }).map(function (e) { return el('span', { class: 'ii-chip v', text: '✓ ' + e.nombre }); })));
      perfil.appendChild(el('div', { style: 'margin:10px 0 6px', text: 'Falta del programa (tocá para pedir una actividad)' }));
      perfil.appendChild(el('div', { class: 'ii-chips' }, p.faltan.map(function (t) { return el('span', { class: 'ii-chip n', text: t, onclick: function () { self.form.tema = t; self.pintar(); } }); })));
    }
    var tipos = Object.keys(p.porTipo);
    if (tipos.length) perfil.appendChild(el('div', { class: 'ii-sub', style: 'margin-top:10px', text: 'Cómo trabajás: ' + tipos.map(function (t) { return ({ tp: 'trabajos prácticos', tarea: 'tareas', evaluacion: 'evaluaciones', clase: 'actividades de clase', guia: 'guías' }[t] || t) + ' (' + p.porTipo[t] + ')'; }).join(', ') + '.' }));
    // Cargar/cambiar el programa
    var file = el('input', { type: 'file', accept: '.pdf,.doc,.docx,.odt,.ppt,.pptx', style: 'display:none', onchange: async function () {
      if (!file.files[0]) return; var fd = new FormData(); fd.append('archivo', file.files[0]);
      est.textContent = 'Subiendo…'; try { await pedir(self.base + '/programa', fd, true); self.cargar(); } catch (e) { est.textContent = e.message; } } });
    var est = el('span', { class: 'ii-est' });
    var acc = el('div', { class: 'ii-acc', style: 'justify-content:flex-start' }, [file, el('button', { class: 'ii-btn', type: 'button', onclick: function () { file.click(); } }, [icono('upload_file'), prog ? 'Cambiar programa' : 'Subir el programa'])]);
    if (d.adjuntos.length) {
      var sel = el('select', { class: 'ii-in', style: 'max-width:260px', 'aria-label': 'Elegir un archivo ya subido' }, [el('option', { value: '', text: 'O elegí uno ya subido…' })].concat(d.adjuntos.map(function (a) { return el('option', { value: a.url, text: a.nombre }); })));
      sel.onchange = async function () { if (!sel.value) return; try { await pedir(self.base + '/programa/elegir', { url: sel.value }); self.cargar(); } catch (e) { est.textContent = e.message; } };
      acc.appendChild(sel);
    }
    acc.appendChild(est); perfil.appendChild(acc);
    // Correcciones y orientación
    var corr = el('textarea', { class: 'ii-in', rows: '2', maxlength: '1000', placeholder: 'Aclaraciones: "Funciones ya lo di en papel"…' }); corr.value = d.correcciones || '';
    var ori = el('select', { class: 'ii-in' }, [el('option', { value: '', text: 'Sin diseño curricular' })].concat(d.orientaciones.map(function (o) { var x = el('option', { value: o, text: o }); if (o === d.orientacion) x.selected = true; return x; })));
    perfil.appendChild(el('label', { class: 'ii-label', text: 'Aclaraciones para la IA' })); perfil.appendChild(corr);
    if (d.orientaciones.length) { perfil.appendChild(el('label', { class: 'ii-label', text: 'Diseño curricular' })); perfil.appendChild(ori); }
    perfil.appendChild(el('div', { class: 'ii-acc' }, [el('button', { class: 'ii-btn', type: 'button', onclick: async function () { try { await pedir(self.base + '/perfil', { correcciones: corr.value, orientacion: ori.value }); est.textContent = 'Guardado.'; } catch (e) { est.textContent = e.message; } } }, ['Guardar aclaraciones'])]));

    // Pedir
    var f = this.form, pedirCard = el('div', { class: 'ii-card' }, [el('div', { class: 'ii-h' }, [icono('auto_awesome'), 'Pedir una actividad'])]);
    pedirCard.appendChild(el('span', { class: 'ii-label', text: 'Tipo' }));
    pedirCard.appendChild(el('div', { class: 'ii-chips' }, Object.keys(d.tipos).map(function (k) { return el('span', { class: 'ii-chip ' + (f.tipo === k ? 'sel' : 'op'), text: d.tipos[k], onclick: function () { f.tipo = k; self.pintar(); } }); })));
    var tema = el('input', { class: 'ii-in', maxlength: '160', placeholder: 'Ej.: Diccionarios', list: 'iiTemas' }); tema.value = f.tema; tema.oninput = function () { f.tema = tema.value; };
    var dl = el('datalist', { id: 'iiTemas' }, p.ejes.map(function (e) { return el('option', { value: e.nombre }); }));
    pedirCard.appendChild(el('label', { class: 'ii-label', text: 'Tema' })); pedirCard.appendChild(tema); pedirCard.appendChild(dl);
    var mod = el('input', { class: 'ii-in', type: 'number', min: '1', max: '12' }); mod.value = f.modulos; mod.oninput = function () { f.modulos = mod.value; };
    var mdl = el('select', { class: 'ii-in' }, d.modalidades.map(function (m) { var o = el('option', { value: m, text: m }); if (m === f.modalidad) o.selected = true; return o; })); mdl.onchange = function () { f.modalidad = mdl.value; };
    pedirCard.appendChild(el('div', { class: 'ii-fila' }, [el('div', {}, [el('label', { class: 'ii-label', text: 'Módulos' }), mod]), el('div', {}, [el('label', { class: 'ii-label', text: 'Modalidad' }), mdl])]));
    var ind = el('textarea', { class: 'ii-in', rows: '2', maxlength: '400', placeholder: 'Con Python. Que integre lo de la Copa Robótica.' }); ind.value = f.indicaciones; ind.oninput = function () { f.indicaciones = ind.value; };
    pedirCard.appendChild(el('label', { class: 'ii-label', text: 'Indicaciones (opcional)' })); pedirCard.appendChild(ind);
    var estP = el('div', { class: 'ii-est', style: 'text-align:center;margin-top:6px', text: d.ia ? ('Hoy te quedan ' + d.quedan + ' pedidos') : '' });
    var bp = el('button', { class: 'ii-btn pri', type: 'button', style: 'width:100%;justify-content:center;margin-top:12px', onclick: async function () {
      bp.disabled = true; estP.textContent = 'La IA está armando la actividad (puede tardar unos segundos)…';
      try { var x = await pedir(self.base + '/pedir', f); self.resultado = { id: x.id, r: x.respuesta }; await self.cargar(); var rr = self.root.querySelector('.ii-res'); if (rr) rr.scrollIntoView({ behavior: 'smooth' }); }
      catch (e) { estP.textContent = e.message; bp.disabled = false; } } }, [icono('auto_awesome'), 'Generar ' + d.tipos[f.tipo].toLowerCase()]);
    if (!d.ia || !d.quedan) bp.disabled = true;
    pedirCard.appendChild(bp); pedirCard.appendChild(estP);

    r.appendChild(el('div', { class: 'ii-grid' }, [perfil, pedirCard]));
    if (this.resultado) r.appendChild(this.tarjeta(this.resultado.id, this.resultado.r));

    // Lo pedido antes y similares
    var abajo = [];
    if (d.pedidos.length) {
      abajo.push(el('div', { class: 'ii-card' }, [el('div', { class: 'ii-h' }, [icono('history'), 'Tus últimos pedidos']), el('div', { class: 'ii-lista' }, d.pedidos.map(function (x) {
        var t = x.respuesta ? x.respuesta.titulo : (x.pedido.tema + (x.error ? ' — ' + x.error : ''));
        return el('div', {}, [el('span', { text: t }), x.respuesta && x.estado !== 'creada' ? el('a', { href: '#', text: 'Abrir', onclick: function (ev) { ev.preventDefault(); self.resultado = { id: x._id, r: x.respuesta }; self.pintar(); } })
          : el('span', { class: 'ii-sub', text: { creada: 'Actividad creada', descartada: 'Descartada', error: 'Error', generada: '' }[x.estado] })]);
      }))]));
    }
    if (d.similares.length) {
      abajo.push(el('div', { class: 'ii-card' }, [el('div', { class: 'ii-h' }, [icono('diversity_3'), 'En otros cursos de esta materia']), el('div', { class: 'ii-lista' }, d.similares.map(function (s) {
        return el('div', {}, [el('b', { text: s.curso }), el('span', { class: 'ii-sub', text: s.titulos.join(' · ') })]);
      }))]));
    }
    if (abajo.length) r.appendChild(el('div', { class: 'ii-grid' }, abajo));
  };

  Ideas.prototype.tarjeta = function (id, res) {
    var self = this, c = el('div', { class: 'ii-card ii-res' });
    c.appendChild(el('span', { class: 'ii-chip n', text: 'Generado por la IA · revisalo antes de publicar' }));
    c.appendChild(el('h3', { text: res.titulo }));
    if (res.tiempo) c.appendChild(el('div', { class: 'ii-sub', text: res.tiempo }));
    if (res.objetivo) { c.appendChild(el('div', { class: 'ii-h', style: 'margin-top:10px', text: 'Objetivo' })); c.appendChild(el('div', { text: res.objetivo })); }
    c.appendChild(el('div', { class: 'ii-h', style: 'margin-top:10px', text: 'Consignas' }));
    c.appendChild(el('ol', {}, res.consignas.map(function (x) { return el('li', { text: x }); })));
    if (res.materiales) c.appendChild(el('div', { class: 'ii-sub', text: 'Materiales: ' + res.materiales }));
    var rub = el('div', {}, [el('div', { class: 'ii-h', text: 'Rúbrica' })].concat(res.rubrica.map(function (x) { return el('div', { style: 'display:flex;justify-content:space-between;border-top:1px solid var(--border);padding:4px 0' }, [el('span', { text: x.criterio }), el('b', { text: x.puntos + ' pts' })]); })));
    var clave = el('div', { class: 'ii-clave' }, [el('div', { class: 'ii-h', style: 'color:#c5221f' }, [icono('lock'), 'Clave de respuestas (solo vos)']), el('pre', { text: res.clave })]);
    c.appendChild(el('div', { class: 'ii-dos' }, [rub, clave]));
    if (res.adaptada) c.appendChild(el('div', { class: 'ii-sub', style: 'margin-top:10px', text: 'Versión más guiada: ' + res.adaptada }));
    var est = el('span', { class: 'ii-est' });
    c.appendChild(el('div', { class: 'ii-acc' }, [est,
      el('a', { class: 'ii-btn', href: '/ideas/pedido/' + id + '/word' }, [icono('download'), 'Word']),
      el('button', { class: 'ii-btn', type: 'button', onclick: async function () { await pedir('/ideas/pedido/' + id + '/descartar', {}).catch(function () {}); self.resultado = null; self.cargar(); } }, ['Descartar']),
      el('button', { class: 'ii-btn ok', type: 'button', onclick: async function () {
        try { await pedir('/ideas/pedido/' + id + '/crear', {}); est.textContent = 'Listo: quedó como actividad borrador (oculta) en Actividades. La clave no se publica.'; this.disabled = true; } catch (e) { est.textContent = e.message; } } }, [icono('assignment_add'), 'Crear como actividad borrador'])]));
    return c;
  };

  function iniciar(root) { if (!root || root._ideas) return; root._ideas = new Ideas(root); root._ideas.cargar(); }
  window.IdeasIA = { iniciar: iniciar };
})();
