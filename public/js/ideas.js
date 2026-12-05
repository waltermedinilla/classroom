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

  function Ideas(root) { this.root = root; this.id = root.getAttribute('data-course'); this.base = '/ideas/' + this.id; this.form = { tipo: 'evaluacion', tema: '', modulos: 2, modalidad: 'Individual', indicaciones: '', diseno: 'visual', periodo: '2', temaHoja: '1', ejercicios: null }; this.paso = 1; this.resultado = null; }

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

    // Pedir: Tipo → Diseño → Ejercicios → Revisar (specs/ideas-con-ia.spec.md, "Ampliación")
    var pedirCard = this.pedirCard();
    if (d.cuadernillos) r.appendChild(this.cuadernillos());
    // Base de conocimiento (specs/base-conocimiento.spec.md): acceso a la página propia.
    if (d.base) r.appendChild(el('div', { class: 'ii-card ii-base', id: 'iiBase' }, [el('div', { class: 'ii-h' }, [icono('travel_explore'), 'Base de conocimiento']),
      el('div', { class: 'ii-sub', text: 'Buscá en tus archivos, en los libros de la escuela y en el DCP. La IA responde diciendo de qué archivo y página lo saca.' }),
      el('div', { class: 'ii-acc' }, [el('a', { class: 'ii-btn pri', href: '/base' }, [icono('search'), 'Buscar']), el('a', { class: 'ii-btn', href: '/base#mios' }, [icono('upload'), 'Subir mis archivos'])])]));
    r.appendChild(perfil);
    r.appendChild(pedirCard);
    if (this.resultado) r.appendChild(this.tarjeta(this.resultado.id, this.resultado.r));

    // Lo pedido antes y similares
    var abajo = [];
    if (d.pedidos.length) {
      abajo.push(el('div', { class: 'ii-card' }, [el('div', { class: 'ii-h' }, [icono('history'), 'Tus últimos pedidos']), el('div', { class: 'ii-lista' }, d.pedidos.map(function (x) {
        var t = x.respuesta ? x.respuesta.titulo : (x.pedido.tema + (x.error ? ' — ' + x.error : ''));
        return el('div', {}, [el('span', { text: t }), x.respuesta && x.estado !== 'creada' ? el('a', { href: '#', text: 'Abrir', onclick: function (ev) { ev.preventDefault(); self.resultado = { id: x._id, r: x.respuesta, diseno: (x.pedido && x.pedido.diseno) || 'visual' }; self.pintar(); } })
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

  // Igual que services/ideasEjercicios.js → ajustarA10.
  function ajustarA10(lista) {
    var tot = function () { return lista.reduce(function (a, e) { return a + e.cantidad * e.puntos; }, 0); }, t = tot();
    if (!t) return;
    lista.forEach(function (e) { e.puntos = Math.max(0.5, Math.round(e.puntos * 10 / t * 2) / 2); });
    var diff = Math.round((10 - tot()) * 2) / 2; if (!diff) return;
    var c = lista.filter(function (e) { return Number.isInteger(diff / e.cantidad / 0.5) && e.puntos + diff / e.cantidad >= 0.5; })
      .sort(function (a, b) { return a.cantidad - b.cantidad || b.cantidad * b.puntos - a.cantidad * a.puntos; });
    if (c.length) c[0].puntos += diff / c[0].cantidad;
  }

  Ideas.prototype.pedirCard = function () {
    var d = this.d, f = this.form, self = this;
    if (!f.ejercicios) f.ejercicios = JSON.parse(JSON.stringify(d.mezclas[f.tipo] || []));
    var c = el('div', { class: 'ii-card' }, [el('div', { class: 'ii-h' }, [icono('auto_awesome'), 'Pedir una actividad'])]);
    var nombres = ['Tipo', 'Diseño', 'Ejercicios', 'Pedir'];
    c.appendChild(el('div', { class: 'ii-pasos' }, nombres.map(function (n, i) {
      var k = i + 1; return el('span', { class: k === self.paso ? 'on' : k < self.paso ? 'ok' : '', onclick: function () { if (k < self.paso) { self.paso = k; self.pintar(); } } }, [el('b', { text: k < self.paso ? '✓' : String(k) }), n]);
    })));
    var cuerpo = el('div'); c.appendChild(cuerpo);
    var sig = function (txt) { return el('button', { class: 'ii-btn pri', type: 'button', onclick: function () { self.paso++; self.pintar(); } }, [txt || 'Siguiente', icono('arrow_forward')]); };
    if (this.paso === 1) {
      cuerpo.appendChild(el('div', { class: 'ii-chips' }, Object.keys(d.tipos).map(function (k) {
        return el('span', { class: 'ii-chip ' + (f.tipo === k ? 'sel' : 'op'), text: d.tipos[k], onclick: function () { f.tipo = k; f.ejercicios = JSON.parse(JSON.stringify(d.mezclas[k] || [])); self.pintar(); } });
      })));
      var tema = el('input', { class: 'ii-in', maxlength: '160', placeholder: 'Ej.: Fuente, placa madre y BIOS', list: 'iiTemas' }); tema.value = f.tema; tema.oninput = function () { f.tema = tema.value; };
      cuerpo.appendChild(el('label', { class: 'ii-label', text: 'Tema' })); cuerpo.appendChild(tema);
      cuerpo.appendChild(el('datalist', { id: 'iiTemas' }, d.perfil.ejes.map(function (e) { return el('option', { value: e.nombre }); })));
      var mod = el('input', { class: 'ii-in', type: 'number', min: '1', max: '12' }); mod.value = f.modulos; mod.oninput = function () { f.modulos = mod.value; };
      var mdl = el('select', { class: 'ii-in' }, d.modalidades.map(function (m) { var o = el('option', { value: m, text: m }); if (m === f.modalidad) o.selected = true; return o; })); mdl.onchange = function () { f.modalidad = mdl.value; };
      cuerpo.appendChild(el('div', { class: 'ii-fila' }, [el('div', {}, [el('label', { class: 'ii-label', text: 'Módulos' }), mod]), el('div', {}, [el('label', { class: 'ii-label', text: 'Modalidad' }), mdl])]));
      cuerpo.appendChild(el('div', { class: 'ii-acc' }, [sig()]));
    } else if (this.paso === 2) {
      cuerpo.appendChild(el('div', { class: 'ii-sub', text: 'Es la misma actividad en tres diseños. Elegí cómo querés que se vea la hoja.' }));
      cuerpo.appendChild(el('div', { class: 'ii-disenos' }, Object.keys(d.disenos).map(function (k) {
        var x = d.disenos[k];
        return el('div', { class: 'ii-dis' + (f.diseno === k ? ' sel' : ''), onclick: function () { f.diseno = k; self.pintar(); } }, [
          el('div', { class: 'ii-th' }, [el('img', { src: '/img/ideas/diseno-' + k + '.webp', alt: 'Diseño ' + x.nombre }), f.diseno === k ? el('span', { class: 'ii-ok' }, [icono('check')]) : null]),
          el('div', { class: 'ii-dn' }, [icono(x.icono), x.nombre]), el('div', { class: 'ii-sub', text: x.desc })]);
      })));
      cuerpo.appendChild(el('div', { class: 'ii-acc' }, [sig()]));
    } else if (this.paso === 3) {
      var seg = function (opts, actual, fn) { return el('div', { class: 'ii-seg' }, Object.keys(opts).map(function (k) { return el('span', { class: actual === k ? 'on' : '', text: opts[k], onclick: function () { fn(k); self.pintar(); } }); })); };
      cuerpo.appendChild(el('div', { class: 'ii-fila2' }, [seg(d.periodos, f.periodo, function (k) { f.periodo = k; }), seg(d.temasHoja, f.temaHoja, function (k) { f.temaHoja = k; })]));
      var temas = d.temasPeriodo[f.periodo || 'integrador'] || [];
      cuerpo.appendChild(el('div', { class: 'ii-sub', style: 'margin:8px 0 4px', text: temas.length ? 'Temas que ya diste en ese período:' : 'Todavía no hay temas registrados para ese período (subí el programa o publicá actividades).' }));
      cuerpo.appendChild(el('div', { class: 'ii-chips' }, temas.map(function (t) { return el('span', { class: 'ii-chip v', text: '✓ ' + t }); })));
      var lista = f.ejercicios, porTipo = {}; lista.forEach(function (e) { porTipo[e.tipo] = e; });
      cuerpo.appendChild(el('div', { class: 'ii-sub', style: 'margin:12px 0 6px', text: lista.length ? 'Ejercicios sugeridos para la materia. Tocá para sumar o sacar y ajustá la cantidad.' : 'Para este tipo la IA arma consignas paso a paso. Si querés, sumá ejercicios.' }));
      cuerpo.appendChild(el('div', { class: 'ii-ejs' }, Object.keys(d.ejercicios).map(function (k) {
        var E = d.ejercicios[k], e = porTipo[k];
        var card = el('div', { class: 'ii-ej' + (e ? ' on' : ''), style: '--c:' + E.color, onclick: function (ev) { if (ev.target.closest('.ii-cant')) return; if (e) f.ejercicios = lista.filter(function (x) { return x !== e; }); else lista.push({ tipo: k, cantidad: 1, puntos: E.pts }); self.pintar(); } },
          [el('div', { class: 'ii-et' }, [icono(E.icono), E.nombre, e ? el('span', { class: 'material-symbols-outlined ii-che', text: 'check_circle' }) : null])]);
        if (e) {
          var cambiar = function (dv) { e.cantidad = Math.max(1, Math.min(E.max, e.cantidad + dv)); self.pintar(); };
          card.appendChild(el('div', { class: 'ii-ep' }, [el('span', { class: 'ii-cant' }, [el('button', { type: 'button', text: '−', onclick: function () { cambiar(-1); } }), el('b', { text: String(e.cantidad) }), el('button', { type: 'button', text: '+', onclick: function () { cambiar(1); } })]),
            el('span', { text: String(e.puntos).replace('.', ',') + (e.cantidad > 1 ? ' c/u' : (e.puntos === 1 ? ' pt' : ' pts')) })]));
        } else card.appendChild(el('div', { class: 'ii-sub', text: 'Tocá para sumar' }));
        return card;
      })));
      var total = lista.reduce(function (a, e) { return a + e.cantidad * e.puntos; }, 0);
      var tot = Math.round(total * 10) / 10;
      cuerpo.appendChild(el('div', { class: 'ii-tot' }, [el('span', {}, ['Total ', el('b', { text: String(tot).replace('.', ',') + ' pts' }), tot === 10 ? ' · aprueba con 7' : ' (conviene que sume 10)']),
        el('button', { class: 'ii-btn', type: 'button', onclick: function () { ajustarA10(lista); self.pintar(); } }, [icono('balance'), 'Ajustar a 10']),
        el('button', { class: 'ii-btn', type: 'button', onclick: function () { f.ejercicios = JSON.parse(JSON.stringify(d.mezclas[f.tipo] || [])); self.pintar(); } }, [icono('auto_awesome'), 'Mezcla sugerida']), sig()]));
    } else {
      var ind = el('textarea', { class: 'ii-in', rows: '2', maxlength: '400', placeholder: 'Con Python. Que integre lo de la Copa Robótica.' }); ind.value = f.indicaciones; ind.oninput = function () { f.indicaciones = ind.value; };
      cuerpo.appendChild(el('div', { class: 'ii-res-pedido', text: d.tipos[f.tipo] + ' · ' + (f.tema || '(sin tema)') + ' · ' + d.disenos[f.diseno].nombre + (f.ejercicios.length ? ' · ' + f.ejercicios.length + ' tipos de ejercicio' : ' · consignas paso a paso') }));
      cuerpo.appendChild(el('label', { class: 'ii-label', text: 'Indicaciones para la IA (opcional)' })); cuerpo.appendChild(ind);
      var estP = el('div', { class: 'ii-est', style: 'text-align:center;margin-top:6px', text: d.ia ? ('Hoy te quedan ' + d.quedan + ' pedidos') : '' });
      var bp = el('button', { class: 'ii-btn pri', type: 'button', style: 'width:100%;justify-content:center;margin-top:12px', onclick: async function () {
        if (!f.tema || f.tema.length < 3) { estP.textContent = 'Volvé al paso 1 y escribí el tema.'; return; }
        bp.disabled = true; estP.textContent = 'La IA está armando la actividad (puede tardar hasta un minuto)…';
        try { var x = await pedir(self.base + '/pedir', f); self.resultado = { id: x.id, r: x.respuesta, diseno: f.diseno }; self.paso = 1; await self.cargar(); var rr = self.root.querySelector('.ii-res'); if (rr) rr.scrollIntoView({ behavior: 'smooth' }); }
        catch (e) { estP.textContent = e.message; bp.disabled = false; } } }, [icono('auto_awesome'), 'Armar ' + d.tipos[f.tipo].toLowerCase()]);
      if (!d.ia || !d.quedan) bp.disabled = true;
      cuerpo.appendChild(bp); cuerpo.appendChild(estP);
    }
    return c;
  };

  // Cuadernillos (specs/cuadernillo-ia.spec.md): biblioteca de la materia y mis copias.
  Ideas.prototype.cuadernillos = function () {
    var self = this, c = el('div', { class: 'ii-card ii-cuad' }, [el('div', { class: 'ii-h' }, [icono('auto_stories'), 'Cuadernillos']),
      el('div', { class: 'ii-sub', text: 'Cuadernillos completos de tu materia, con explicaciones, dibujos y actividades. Tocá «Usar en mi materia» para tener tu copia y cambiar lo que quieras.' })]);
    var cuerpo = el('div', { class: 'ii-est', text: 'Cargando…' }); c.appendChild(cuerpo);
    pedir('/cuadernillos/materia/' + this.id).then(function (x) {
      cuerpo.className = ''; cuerpo.textContent = '';
      var ficha = function (k, propio) {
        var th = el('div', { class: 'ii-cth' }); if (k.portada && x.portadas[k.portada]) th.innerHTML = x.portadas[k.portada];   // SVG del banco propio (no viene del usuario)
        var acc = el('div', { class: 'ii-acc', style: 'margin-top:8px' });
        if (propio) {
          acc.appendChild(el('a', { class: 'ii-btn pri', href: '/cuadernillos/' + k.id }, [icono('edit'), 'Editar']));
          acc.appendChild(el('a', { class: 'ii-btn', href: '/cuadernillos/' + k.id + '/ver', target: '_blank', rel: 'noopener' }, [icono('print'), 'Imprimir']));
        } else {
          acc.appendChild(el('a', { class: 'ii-btn', href: '/cuadernillos/' + k.id + '/ver', target: '_blank', rel: 'noopener' }, [icono('visibility'), 'Ver']));
          acc.appendChild(el('button', { class: 'ii-btn pri', type: 'button', onclick: async function () { this.disabled = true; try { var r = await pedir('/cuadernillos/' + k.id + '/usar', { course: self.id }); location.href = '/cuadernillos/' + r.id; } catch (e) { alertar(e.message); this.disabled = false; } } }, [icono('content_copy'), 'Usar en mi materia']));
        }
        return el('div', { class: 'ii-cf' }, [th, el('div', {}, [el('b', { text: k.titulo }), el('div', { class: 'ii-sub', text: k.capitulos + ' capítulos · ' + k.ejercicios + ' ejercicios' + (propio ? ' · ' + (k.estado === 'publicado' ? 'publicado' : 'borrador') : '') }), acc])]);
      };
      var est = el('div', { class: 'ii-est' }); var alertar = function (m) { est.textContent = m; };
      if (x.mios.length) { cuerpo.appendChild(el('div', { class: 'ii-label', text: 'Mis cuadernillos' })); cuerpo.appendChild(el('div', { class: 'ii-cgrid' }, x.mios.map(function (k) { return ficha(k, true); }))); }
      cuerpo.appendChild(el('div', { class: 'ii-label', text: 'De tu materia' }));
      cuerpo.appendChild(x.biblioteca.length ? el('div', { class: 'ii-cgrid' }, x.biblioteca.map(function (k) { return ficha(k, false); })) : el('div', { class: 'ii-sub', text: 'Todavía no hay cuadernillos para esta materia en la biblioteca.' }));
      if (x.otros.length) { var det = el('details', {}, [el('summary', { class: 'ii-label', text: 'Otros de la escuela (' + x.otros.length + ')' }), el('div', { class: 'ii-cgrid' }, x.otros.map(function (k) { return ficha(k, false); }))]); cuerpo.appendChild(det); }
      cuerpo.appendChild(est);
    }).catch(function (e) { cuerpo.textContent = e.message; });
    return c;
  };

  Ideas.prototype.tarjeta = function (id, res) {
    var self = this, c = el('div', { class: 'ii-card ii-res' }), dis = (this.resultado && this.resultado.diseno) || 'visual';
    c.appendChild(el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, [el('span', { class: 'ii-chip n', text: 'Generado por la IA · revisalo antes de publicar' }),
      el('div', { class: 'ii-seg', style: 'margin-left:auto' }, Object.keys(this.d.disenos).map(function (k) { return el('span', { class: dis === k ? 'on' : '', text: self.d.disenos[k].nombre, onclick: async function () {
        await pedir('/ideas/pedido/' + id + '/diseno', { diseno: k }).catch(function () {}); self.resultado.diseno = k; self.pintar(); } }); }))]));
    c.appendChild(el('h3', { text: res.titulo }));
    var marco = el('div', { class: 'ii-marco' }, [el('iframe', { src: '/ideas/pedido/' + id + '/hoja?diseno=' + dis, title: 'Vista de la hoja', loading: 'lazy' })]);
    c.appendChild(marco);
    var est = el('span', { class: 'ii-est' });
    c.appendChild(el('div', { class: 'ii-acc' }, [est,
      el('a', { class: 'ii-btn', href: '/ideas/pedido/' + id + '/hoja?diseno=' + dis, target: '_blank', rel: 'noopener' }, [icono('print'), 'Ver / imprimir']),
      el('a', { class: 'ii-btn', href: '/ideas/pedido/' + id + '/hoja?clave=1&diseno=' + dis, target: '_blank', rel: 'noopener' }, [icono('lock'), 'Clave']),
      el('a', { class: 'ii-btn', href: '/ideas/pedido/' + id + '/word' }, [icono('download'), 'Word']),
      el('button', { class: 'ii-btn', type: 'button', onclick: async function () { await pedir('/ideas/pedido/' + id + '/descartar', {}).catch(function () {}); self.resultado = null; self.cargar(); } }, ['Descartar']),
      el('button', { class: 'ii-btn ok', type: 'button', onclick: async function () {
        try { await pedir('/ideas/pedido/' + id + '/crear', {}); est.textContent = 'Listo: quedó como actividad borrador (oculta), con la hoja adjunta. La clave no se publica.'; this.disabled = true; } catch (e) { est.textContent = e.message; } } }, [icono('assignment_add'), 'Crear como actividad borrador'])]));
    return c;
  };

  function iniciar(root) { if (!root || root._ideas) return; root._ideas = new Ideas(root); root._ideas.cargar(); }
  window.IdeasIA = { iniciar: iniciar };
})();
