// Inglés con IA — V1, camino visual estilo Duolingo (specs/ingles-ia-voz.spec.md, Ampliación V).
// Todo lo que viene del servidor se pinta con textContent. Las imágenes son URLs propias (/archivos/…).
(function () {
  'use strict';

  function el(tag, attrs, hijos) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'text') e.textContent = v; else if (k === 'class') e.className = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
    });
    (hijos || []).forEach(function (h) { if (h) e.appendChild(typeof h === 'string' ? document.createTextNode(h) : h); });
    return e;
  }
  var icono = function (icon, cls) { var s = el('span', { class: 'material-symbols-outlined' + (cls ? ' ' + cls : ''), text: icon }); s.setAttribute('aria-hidden', 'true'); return s; };
  var iconoGrande = function (icon, color) { var s = icono(icon); s.style.cssText = 'font-size:80px;color:' + color; return s; };
  async function api(url, metodo, body, crudo) {
    var o = { method: metodo || 'GET' };
    if (body !== undefined) { if (crudo) o.body = body; else { o.headers = { 'Content-Type': 'application/json' }; o.body = JSON.stringify(body); } }
    var r = await fetch(url, o); var d = await r.json().catch(function () { return {}; });
    if (!r.ok) { var err = new Error(d.error || 'No se pudo.'); err.datos = d; throw err; }
    return d;
  }
  function aviso(t) { if (window.showToast) window.showToast(t); else alert(t); }

  // ── Voz del navegador (gratis): inglés, normal o lento ─────────────────────────────────────
  var Voz = {
    voz: null,
    elegir: function () {
      if (!('speechSynthesis' in window)) return null;
      var vs = speechSynthesis.getVoices().filter(function (v) { return /^en[-_]/i.test(v.lang); });
      this.voz = vs.find(function (v) { return /en[-_]US/i.test(v.lang) && /google|natural|samantha|zira|aria/i.test(v.name); })
        || vs.find(function (v) { return /en[-_](US|GB)/i.test(v.lang); }) || vs[0] || null;
      return this.voz;
    },
    hay: function () { return 'speechSynthesis' in window && !!(this.voz || this.elegir()); },
    decir: function (t, lento) {
      if (!t || !('speechSynthesis' in window)) return;
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(t);
      u.lang = 'en-US'; if (this.voz || this.elegir()) u.voice = this.voz;
      u.rate = lento ? 0.55 : 0.9;
      speechSynthesis.speak(u);
    },
  };
  if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = function () { Voz.elegir(); };

  // Sonidos cortos de acierto / error, sin archivos.
  var Son = {
    ctx: null,
    tono: function (notas) {
      try {
        this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)();
        var c = this.ctx, t = c.currentTime;
        notas.forEach(function (n, i) {
          var o = c.createOscillator(), g = c.createGain();
          o.type = 'sine'; o.frequency.value = n; g.gain.setValueAtTime(0.0001, t + i * 0.09);
          g.gain.exponentialRampToValueAtTime(0.18, t + i * 0.09 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.09 + 0.22);
          o.connect(g); g.connect(c.destination); o.start(t + i * 0.09); o.stop(t + i * 0.09 + 0.25);
        });
      } catch (e) { /* sin audio */ }
    },
    bien: function () { this.tono([660, 880]); },
    mal: function () { this.tono([300, 220]); },
    fin: function () { this.tono([523, 659, 784, 1047]); },
  };

  function parlante(texto, lento) {
    return el('button', { class: 'ing-parl' + (lento ? ' lento' : ''), type: 'button', title: lento ? 'Escuchar lento' : 'Escuchar', 'aria-label': lento ? 'Escuchar lento' : 'Escuchar',
      onclick: function () { Voz.decir(texto, lento); } }, [icono(lento ? 'slow_motion_video' : 'volume_up')]);
  }

  // ══════════════════════════════════════════════════════════════════════════════════════════
  function Ingles(root) {
    this.root = root; this.id = root.getAttribute('data-course'); this.rol = root.getAttribute('data-rol');
    this.base = '/ingles/' + this.id; this.vista = 'camino'; this.periodo = 'semana';
  }

  Ingles.prototype.cargar = async function () {
    try { this.d = await api(this.base + '/datos'); } catch (e) { this.root.textContent = e.message; return; }
    this.pintar();
  };

  Ingles.prototype.pintar = function () {
    var r = this.root, self = this; r.textContent = '';
    if (this.rol === 'docente') {
      var tabs = el('div', { class: 'ing-tabs', id: 'ingTabs' });
      [['camino', 'route', 'Camino (como lo ven)'], ['unidades', 'edit_note', 'Unidades'], ['progreso', 'monitoring', 'Progreso del curso']].forEach(function (t) {
        tabs.appendChild(el('button', { class: 'ing-tab' + (self.vista === t[0] ? ' on' : ''), type: 'button', onclick: function () { self.vista = t[0]; self.pintar(); } }, [icono(t[1]), t[2]]));
      });
      r.appendChild(tabs);
    }
    var cuerpo = el('div'); r.appendChild(cuerpo);
    if (this.vista === 'unidades') return this.pintarUnidades(cuerpo);
    if (this.vista === 'progreso') return this.pintarProgreso(cuerpo);
    if (this.vista === 'editor') return this.pintarEditor(cuerpo);
    this.pintarCamino(cuerpo);
  };

  // ── Camino ────────────────────────────────────────────────────────────────────────────────
  Ingles.prototype.stats = function () {
    var p = this.d.progreso, a = this.d.ajustes;
    var s = el('div', { class: 'ing-card ing-stats', id: 'ingStats' }, [
      el('span', { class: 'ing-stat ing-fuego', title: 'Racha: días seguidos practicando' }, [icono('local_fire_department'), String(p.racha)]),
      el('span', { class: 'ing-stat ing-xp', title: 'XP de esta semana' }, [icono('bolt'), p.xpSemana + ' XP']),
    ]);
    if (a.vidas && p.vidas != null) s.appendChild(el('span', { class: 'ing-stat ing-cor', title: 'Vidas' }, [icono('favorite'), p.vidas + ' / ' + p.vidasMax]));
    s.appendChild(el('span', { class: 'ing-sub', style: 'margin-left:auto', text: 'Hoy: ' + p.xpHoy + ' de ' + p.tope + ' XP' }));
    return s;
  };

  Ingles.prototype.pintarCamino = function (cuerpo) {
    var d = this.d, self = this;
    var grid = el('div', { class: 'ing-grid' }); cuerpo.appendChild(grid);
    var izq = el('div'), der = el('div', { style: 'display:flex;flex-direction:column;gap:14px' });
    grid.appendChild(izq); grid.appendChild(der);
    izq.appendChild(this.stats());

    var conNodos = d.camino.filter(function (u) { return u.nodos.length; });
    if (!conNodos.length) {
      izq.appendChild(el('div', { class: 'ing-card ing-vacio' }, [icono('map'),
        el('p', { text: this.rol === 'docente' ? 'Todavía no publicaste ninguna unidad. Armá la primera en «Unidades».' : 'Tu docente todavía no publicó ninguna unidad.' }),
        this.rol === 'docente' ? el('button', { class: 'ing-btn pri', type: 'button', onclick: function () { self.vista = 'unidades'; self.pintar(); } }, [icono('add'), 'Armar una unidad']) : null]));
    }
    var colores = ['', 'b1', 'b2', 'b3'];
    var offs = [0, 44, 66, 44, 0, -44, -66, -44];
    conNodos.forEach(function (u, ui) {
      var hechos = u.nodos.filter(function (n) { return n.estado === 'hecho'; }).length;
      var bloque = el('div', { class: 'ing-unidad' }, [
        el('div', { class: 'ing-ban ' + colores[ui % 4] }, [el('div', {}, [el('span', { text: 'Unidad ' + (ui + 1) + ' · ' + u.nivel }), el('b', { text: u.titulo })]),
          el('span', { text: hechos + ' / ' + u.nodos.length })]),
      ]);
      var nodos = el('div', { class: 'ing-nodos' });
      u.nodos.forEach(function (n, i) {
        var ic = n.estado === 'bloqueado' ? 'lock' : n.tipo === 'cofre' ? 'redeem' : n.tipo === 'repaso' ? 'replay' : n.estado === 'hecho' ? 'check' : 'star';
        var nombre = n.tipo === 'cofre' ? 'Cofre de la unidad' : n.tipo === 'repaso' ? 'Repaso' : 'Lección ' + n.numero;
        var b = el('button', { class: 'ing-nodo ' + n.estado + (n.tipo === 'cofre' ? ' cofre' : ''), type: 'button', style: 'margin-left:' + offs[i % offs.length] * 2 + 'px',
          title: nombre + (n.estado === 'bloqueado' ? ' (bloqueada)' : n.estado === 'hecho' ? ' (hecha: repetir)' : ''), 'aria-label': nombre,
          onclick: function () { if (n.estado !== 'bloqueado') self.empezar({ unidad: u.unidad, n: n.n }, nombre); } }, [icono(ic)]);
        if (n.estado === 'actual') b.appendChild(el('span', { class: 'ing-globo', text: 'Empezar' }));
        nodos.appendChild(b);
      });
      bloque.appendChild(nodos);
      izq.appendChild(bloque);
    });

    // Recuperar vidas
    var p = d.progreso;
    if (d.ajustes.vidas && p.vidas != null && p.vidas < p.vidasMax) {
      der.appendChild(el('div', { class: 'ing-card' }, [el('div', { class: 'ing-h' }, [icono('favorite', 'ing-cor'), 'Recuperar vidas']),
        el('p', { class: 'ing-sub', text: 'Repasá tus errores: cada acierto te devuelve una vida. Mañana vuelven todas.' }),
        el('button', { class: 'ing-btn mal', type: 'button', style: 'margin-top:8px', onclick: function () { self.empezar({ tipo: 'vidas' }, 'Recuperar vidas'); } }, [icono('healing'), 'Repasar errores'])]));
    }
    // Ranking
    if (d.ajustes.ranking || this.rol === 'docente') {
      var rk = el('div', { class: 'ing-card', id: 'ingRanking' }, [el('div', { class: 'ing-h' }, [icono('leaderboard'), 'Ranking del curso'])]);
      var sel = el('div', { class: 'ing-tabs', style: 'margin-bottom:8px' });
      [['semana', 'Semana'], ['anio', 'Año']].forEach(function (x) {
        sel.appendChild(el('button', { class: 'ing-tab' + (self.periodo === x[0] ? ' on' : ''), type: 'button', style: 'padding:4px 12px;font-size:13px', onclick: function () { self.periodo = x[0]; self.pintar(); } }, [x[1]]));
      });
      rk.appendChild(sel);
      var lista = el('div', { class: 'ing-rk' }, [el('span', { class: 'ing-sub', text: 'Cargando…' })]);
      rk.appendChild(lista); der.appendChild(rk);
      this.cargarRanking(lista);
    }
    // Insignias
    var tiene = {}; p.insignias.forEach(function (i) { tiene[i.id] = true; });
    var ins = el('div', { class: 'ing-ins' });
    d.insigniasTodas.forEach(function (i) { ins.appendChild(el('div', { class: 'ing-in' + (tiene[i.id] ? '' : ' no'), title: i.titulo }, [icono(i.icono), i.titulo])); });
    der.appendChild(el('div', { class: 'ing-card' }, [el('div', { class: 'ing-h' }, [icono('military_tech'), 'Insignias']), ins]));
    // Palabras
    d.unidades.forEach(function (u) {
      var ch = el('div', { class: 'ing-chips' });
      u.palabras.forEach(function (w) { ch.appendChild(el('span', { class: 'ing-chip' + (w.dominada ? ' v' : ''), title: w.es, text: w.en })); });
      der.appendChild(el('div', { class: 'ing-card' }, [el('div', { class: 'ing-h' }, [icono('dictionary'), u.titulo]),
        el('p', { class: 'ing-sub', style: 'margin:-6px 0 8px', text: 'En verde, las que ya dominás (3 aciertos).' }), ch]));
    });
  };

  Ingles.prototype.cargarRanking = async function (lista) {
    try {
      var rk = await api(this.base + '/ranking?periodo=' + this.periodo);
      lista.textContent = '';
      if (rk.apagado && this.rol !== 'docente') { lista.appendChild(el('span', { class: 'ing-sub', text: 'Tu docente apagó el ranking.' })); return; }
      if (rk.apagado) lista.appendChild(el('span', { class: 'ing-sub', text: 'Está apagado: los alumnos no lo ven.' }));
      if (!rk.top.length) lista.appendChild(el('span', { class: 'ing-sub', text: 'Todavía nadie sumó XP ' + (this.periodo === 'anio' ? 'este año' : 'esta semana') + '.' }));
      var yo = rk.propio && rk.propio.user;
      rk.top.forEach(function (f) {
        lista.appendChild(el('div', { class: f.user === yo ? 'yo' : '' }, [el('span', { class: 'p', text: String(f.puesto) }), el('span', { class: 'n', text: f.nombre }), el('b', { text: f.xp + ' XP' })]));
      });
      if (rk.propio && rk.propio.puesto > 10) {
        lista.appendChild(el('div', { class: 'yo' }, [el('span', { class: 'p', text: String(rk.propio.puesto) }), el('span', { class: 'n', text: rk.propio.nombre }), el('b', { text: rk.propio.xp + ' XP' })]));
      }
    } catch (e) { lista.textContent = e.message; }
  };

  // ── Lección ───────────────────────────────────────────────────────────────────────────────
  Ingles.prototype.empezar = async function (pedido, nombre) {
    var it;
    try { it = await api(this.base + '/empezar', 'POST', pedido); }
    catch (e) {
      if (e.datos && e.datos.sinVidas) { aviso(e.message); this.cargar(); return; }
      aviso(e.message); return;
    }
    new Leccion(this, it, nombre).abrir();
  };

  function Leccion(app, it, nombre) {
    this.app = app; this.it = it; this.nombre = nombre; this.i = 0; this.vidas = it.vidas; this.resp = null; this.estado = 'resp';
  }

  Leccion.prototype.abrir = function () {
    var self = this;
    this.capa = el('div', { class: 'ing-lec', role: 'dialog', 'aria-modal': 'true', 'aria-label': this.nombre });
    this.barra = el('i', { style: 'width:0%' });
    this.corazon = el('span', { class: 'ing-stat ing-cor' });
    this.capa.appendChild(el('div', { class: 'ing-lec-top' }, [
      el('button', { class: 'ing-x', type: 'button', title: 'Salir', 'aria-label': 'Salir de la lección', onclick: function () { self.salir(); } }, [icono('close')]),
      el('div', { class: 'ing-barra' }, [this.barra]), this.corazon]));
    this.body = el('div', { class: 'ing-lec-body' });
    this.pie = el('div', { class: 'ing-lec-pie' });
    this.capa.appendChild(this.body); this.capa.appendChild(this.pie);
    document.body.appendChild(this.capa); document.body.style.overflow = 'hidden';
    this.tecla = function (ev) { self.teclado(ev); };
    document.addEventListener('keydown', this.tecla);
    this.mostrar();
  };

  Leccion.prototype.salir = function (sinPreguntar) {
    if (!sinPreguntar && this.estado !== 'fin' && !confirm('¿Salir de la lección? Lo que llevás no se guarda.')) return;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    document.removeEventListener('keydown', this.tecla);
    this.capa.remove(); document.body.style.overflow = '';
    this.app.cargar();
  };

  Leccion.prototype.pintarVidas = function () {
    this.corazon.textContent = '';
    if (this.vidas == null) return;
    this.corazon.appendChild(icono('favorite')); this.corazon.appendChild(document.createTextNode(String(this.vidas)));
  };

  Leccion.prototype.teclado = function (ev) {
    if (ev.target && /INPUT|TEXTAREA/.test(ev.target.tagName)) return;
    if (ev.key === 'Enter') { ev.preventDefault(); if (this.boton && !this.boton.disabled) this.boton.click(); return; }
    var n = Number(ev.key);
    if (this.estado === 'resp' && n >= 1 && n <= 4 && this.opBotones && this.opBotones[n - 1]) this.opBotones[n - 1].click();
  };

  var CONSIGNA = { imagen: 'Tocá la imagen correcta', escuchar: 'Escuchá y elegí lo que oíste', significado: '¿Qué significa?', completar: 'Completá la frase', ordenar: 'Ordená la frase', pares: 'Uní los pares' };

  Leccion.prototype.mostrar = function () {
    var self = this, e = this.it.ejercicios[this.i];
    this.estado = 'resp'; this.resp = null; this.opBotones = [];
    this.barra.style.width = Math.round((this.i / this.it.ejercicios.length) * 100) + '%';
    this.pintarVidas();
    var b = this.body; b.textContent = '';
    b.appendChild(el('div', { class: 'ing-consigna', text: CONSIGNA[e.tipo] || '' }));
    var listo = function (v) { self.resp = v; self.boton.disabled = v == null; };

    if (e.tipo === 'imagen' || e.tipo === 'significado' || e.tipo === 'escuchar') {
      var dec = el('div', { class: 'ing-decir' }, [parlante(e.decir), parlante(e.decir, true)]);
      if (e.tipo !== 'escuchar' || !Voz.hay()) dec.appendChild(el('b', { text: e.texto || e.decir }));
      b.appendChild(dec);
      var ops = el('div', { class: 'ing-ops' + (e.tipo === 'imagen' ? ' img' : '') });
      e.opciones.forEach(function (o, k) {
        var bt = el('button', { class: 'ing-op', type: 'button', onclick: function () {
          if (self.estado !== 'resp') return;
          self.opBotones.forEach(function (x) { x.classList.remove('sel'); }); bt.classList.add('sel'); listo(o.id);
          if (e.tipo === 'imagen') Voz.decir(e.decir);
        } }, o.imagen ? [el('img', { src: o.imagen, alt: '' })] : [el('span', { class: 'k', text: String(k + 1) }), el('span', { text: o.texto })]);
        bt._id = o.id; self.opBotones.push(bt); ops.appendChild(bt);
      });
      b.appendChild(ops);
      setTimeout(function () { Voz.decir(e.decir); }, 250);
    } else if (e.tipo === 'completar') {
      if (e.guia) b.appendChild(el('div', { class: 'ing-guia', text: e.guia }));
      var hueco = el('span', { class: 'ing-hueco', text: ' ' });
      b.appendChild(el('div', { class: 'ing-frase' }, [e.antes, hueco, e.despues]));
      var ops2 = el('div', { class: 'ing-ops' });
      e.opciones.forEach(function (o, k) {
        var bt = el('button', { class: 'ing-op', type: 'button', onclick: function () {
          if (self.estado !== 'resp') return;
          self.opBotones.forEach(function (x) { x.classList.remove('sel'); }); bt.classList.add('sel'); hueco.textContent = o.texto; listo(o.id);
        } }, [el('span', { class: 'k', text: String(k + 1) }), el('span', { text: o.texto })]);
        bt._id = o.id; self.opBotones.push(bt); ops2.appendChild(bt);
      });
      b.appendChild(ops2);
    } else if (e.tipo === 'ordenar') {
      b.appendChild(el('div', { class: 'ing-decir' }, [parlante(e.decir), el('span', { class: 'ing-guia', style: 'margin:0', text: e.guia || '' })]));
      var linea = el('div', { class: 'ing-linea' }), banco = el('div', { class: 'ing-banco' });
      var elegidas = [];
      var repintar = function () {
        linea.textContent = '';
        elegidas.forEach(function (id, pos) {
          var f = e.fichas.find(function (x) { return x.id === id; });
          linea.appendChild(el('button', { class: 'ing-ficha', type: 'button', text: f.texto, onclick: function () { if (self.estado !== 'resp') return; elegidas.splice(pos, 1); fichasBt[id].classList.remove('usada'); repintar(); } }));
        });
        listo(elegidas.length ? elegidas.slice() : null);
      };
      var fichasBt = {};
      e.fichas.forEach(function (f) {
        var bt = el('button', { class: 'ing-ficha', type: 'button', text: f.texto, onclick: function () { if (self.estado !== 'resp' || bt.classList.contains('usada')) return; elegidas.push(f.id); bt.classList.add('usada'); repintar(); } });
        fichasBt[f.id] = bt; banco.appendChild(bt);
      });
      b.appendChild(linea); b.appendChild(banco);
    } else if (e.tipo === 'pares') {
      var grid = el('div', { class: 'ing-pares' }), izq = null, mapa = {};
      var bIzq = {}, bDer = {};
      var col1 = el('div', { class: 'ing-ops' }), col2 = el('div', { class: 'ing-ops' });
      // Cada par unido lleva su color (el mismo a los dos lados), para ver qué se unió con qué.
      var unir = function () {
        var limpiar = function (bt) { bt.className = 'ing-op'; };
        Object.keys(bIzq).forEach(function (k) { limpiar(bIzq[k]); if (String(izq) === k) bIzq[k].classList.add('sel'); });
        Object.keys(bDer).forEach(function (k) { limpiar(bDer[k]); });
        Object.keys(mapa).forEach(function (k) { var c = 'pc' + (Number(k) % 4); bIzq[k].classList.add(c); bDer[mapa[k]].classList.add(c); });
        listo(Object.keys(mapa).length === e.izquierda.length ? Object.assign({}, mapa) : null);
      };
      e.izquierda.forEach(function (x) {
        bIzq[x.id] = el('button', { class: 'ing-op', type: 'button', text: x.texto, onclick: function () {
          if (self.estado !== 'resp') return; Voz.decir(x.texto);
          if (mapa[x.id] != null) delete mapa[x.id];
          izq = x.id; unir();
        } });
        col1.appendChild(bIzq[x.id]);
      });
      e.derecha.forEach(function (x) {
        bDer[x.id] = el('button', { class: 'ing-op', type: 'button', text: x.texto, onclick: function () {
          if (self.estado !== 'resp' || izq == null) return;
          Object.keys(mapa).forEach(function (k) { if (mapa[k] === x.id) delete mapa[k]; });
          mapa[izq] = x.id; izq = null; unir();
        } });
        col2.appendChild(bDer[x.id]);
      });
      grid.appendChild(col1); grid.appendChild(col2); b.appendChild(grid);
      b.appendChild(el('p', { class: 'ing-guia', style: 'margin-top:12px', text: 'Tocá una palabra en inglés y después su significado. Para cambiar un par, volvé a tocar la palabra.' }));
    }

    this.pie.className = 'ing-lec-pie'; this.pie.textContent = '';
    this.boton = el('button', { class: 'ing-btn pri', type: 'button', disabled: true, onclick: function () { self.comprobar(); } }, ['Comprobar']);
    this.pie.appendChild(el('div', {}, [el('span'), this.boton]));
  };

  Leccion.prototype.comprobar = async function () {
    var self = this, e = this.it.ejercicios[this.i];
    if (this.resp == null || this.estado !== 'resp') return;
    this.estado = 'esperando'; this.boton.disabled = true;
    var r;
    try { r = await api(this.app.base + '/intento/' + this.it.id + '/responder', 'POST', { i: this.i, respuesta: this.resp }); }
    catch (err) { aviso(err.message); this.estado = 'resp'; this.boton.disabled = false; return; }
    this.estado = 'visto';
    if (r.vidas != null) this.vidas = r.vidas;
    this.pintarVidas();
    if (r.ok) Son.bien(); else Son.mal();
    // Marcar opciones
    (this.opBotones || []).forEach(function (bt) {
      bt.disabled = true;
      if (bt._id === r.respuesta) bt.classList.add('bien');
      else if (bt.classList.contains('sel') && !r.ok) bt.classList.add('malo');
    });
    if (e.decir && e.tipo !== 'pares') Voz.decir(e.decir);
    this.barra.style.width = Math.round(((this.i + 1) / this.it.ejercicios.length) * 100) + '%';

    this.pie.className = 'ing-lec-pie ' + (r.ok ? 'bien' : 'malo'); this.pie.textContent = '';
    var fb = el('div', { class: 'ing-fb' }, [icono(r.ok ? 'check_circle' : 'cancel'),
      el('div', {}, [r.ok ? ['¡Bien!', '¡Excelente!', '¡Muy bien!'][Math.floor(Math.random() * 3)] : 'Respuesta correcta:',
        !r.ok ? el('small', { text: r.correcta }) : null])]);
    var fin = r.sinVidas || r.ultimo;
    this.boton = el('button', { class: 'ing-btn ' + (r.ok ? 'pri' : 'mal'), type: 'button', onclick: function () {
      if (r.sinVidas) return self.sinVidas();
      if (r.ultimo) return self.terminar();
      self.i++; self.mostrar();
    } }, [fin && !r.sinVidas ? 'Terminar' : 'Continuar']);
    this.pie.appendChild(el('div', {}, [fb, this.boton]));
    this.boton.focus();
  };

  Leccion.prototype.sinVidas = function () {
    var self = this; this.estado = 'fin';
    this.body.textContent = ''; this.pie.textContent = ''; this.pie.className = 'ing-lec-pie';
    this.body.appendChild(el('div', { class: 'ing-fin' }, [iconoGrande('heart_broken', '#d93025'),
      el('h2', { style: 'color:inherit', text: 'Te quedaste sin vidas' }),
      el('p', { class: 'ing-sub', style: 'font-size:15px', text: 'No pasa nada: repasá tus errores y cada acierto te devuelve una vida. Mañana vuelven todas.' })]));
    this.boton = el('button', { class: 'ing-btn mal', type: 'button', onclick: function () { self.salir(true); self.app.empezar({ tipo: 'vidas' }, 'Recuperar vidas'); } }, [icono('healing'), 'Recuperar vidas']);
    this.pie.appendChild(el('div', {}, [el('button', { class: 'ing-btn', type: 'button', onclick: function () { self.salir(true); } }, ['Más tarde']), this.boton]));
  };

  Leccion.prototype.terminar = async function () {
    var self = this, r;
    this.boton.disabled = true;
    try { r = await api(this.app.base + '/intento/' + this.it.id + '/terminar', 'POST', {}); }
    catch (e) { aviso(e.message); this.boton.disabled = false; return; }
    this.estado = 'fin'; Son.fin();
    this.body.textContent = ''; this.pie.textContent = ''; this.pie.className = 'ing-lec-pie';
    var esVidas = r.tipo === 'vidas';
    var tiles = el('div', { class: 'ing-tiles' }, [
      el('div', { class: 'ing-tile' }, [el('b', { text: 'XP' }), el('span', { text: '+' + r.xp })]),
      el('div', { class: 'ing-tile v' }, [el('b', { text: 'Precisión' }), el('span', { text: r.precision + '%' })]),
      el('div', { class: 'ing-tile a' }, [el('b', { text: 'Racha' }), el('span', { text: r.racha + (r.racha === 1 ? ' día' : ' días') })]),
    ]);
    if (esVidas) tiles.appendChild(el('div', { class: 'ing-tile', style: 'border-color:#d93025' }, [el('b', { style: 'background:#d93025', text: 'Vidas' }), el('span', { text: String(r.vidas) })]));
    var caja = el('div', { class: 'ing-fin' }, [
      iconoGrande(r.precision === 100 ? 'workspace_premium' : 'celebration', '#f9a825'),
      el('h2', { text: esVidas ? '¡Vidas recuperadas!' : r.precision === 100 ? '¡Lección perfecta!' : '¡Lección completa!' }), tiles]);
    if (r.topeAlcanzado) caja.appendChild(el('p', { class: 'ing-sub', text: 'Llegaste al tope de XP de hoy: podés seguir practicando, y mañana sumás de nuevo.' }));
    if (r.insignias && r.insignias.length) {
      var ins = el('div', { class: 'ing-ins', style: 'max-width:360px;margin:12px auto' });
      r.insignias.forEach(function (i) { ins.appendChild(el('div', { class: 'ing-in' }, [icono(i.icono), i.titulo])); });
      caja.appendChild(el('p', { style: 'font-weight:700;margin-top:10px', text: r.insignias.length === 1 ? '¡Insignia nueva!' : '¡Insignias nuevas!' }));
      caja.appendChild(ins);
    }
    if (r.puesto) caja.appendChild(el('p', { class: 'ing-sub', style: 'font-size:15px', text: 'Vas ' + r.puesto + '.º en el ranking de la semana.' }));
    this.body.appendChild(caja);
    this.boton = el('button', { class: 'ing-btn pri', type: 'button', onclick: function () { self.salir(true); } }, ['Continuar']);
    this.pie.appendChild(el('div', {}, [el('span'), this.boton]));
    this.boton.focus();
  };

  // ── Docente: unidades ─────────────────────────────────────────────────────────────────────
  Ingles.prototype.pintarUnidades = function (cuerpo) {
    var self = this, d = this.d;
    var card = el('div', { class: 'ing-card' }, [el('div', { class: 'ing-h' }, [icono('edit_note'), 'Tus unidades',
      el('button', { class: 'ing-btn pri', type: 'button', style: 'margin-left:auto', id: 'ingNueva', onclick: function () { self.editar(null); } }, [icono('add'), 'Nueva unidad'])])]);
    if (!d.mias.length) card.appendChild(el('p', { class: 'ing-sub', text: 'Una unidad es una lista de palabras con su imagen y una frase de ejemplo. Con eso se arman solas las lecciones del camino.' }));
    d.mias.forEach(function (u, i) {
      card.appendChild(el('div', { class: 'ing-fila-u' }, [
        el('div', { style: 'flex:1;min-width:180px' }, [el('b', { text: u.titulo }), el('div', { class: 'ing-sub', text: u.nivel + ' · ' + u.palabras + ' palabras · ' + u.conImagen + ' con imagen · ' + u.conFrase + ' con frase' })]),
        el('span', { class: 'ing-estado' + (u.estado === 'publicada' ? ' pub' : ''), text: u.estado === 'publicada' ? 'Publicada' : 'Borrador' }),
        el('button', { class: 'ing-icono', type: 'button', title: 'Subir', 'aria-label': 'Subir', disabled: i === 0, onclick: function () { self.mover(u.id, -1); } }, [icono('arrow_upward')]),
        el('button', { class: 'ing-icono', type: 'button', title: 'Bajar', 'aria-label': 'Bajar', disabled: i === d.mias.length - 1, onclick: function () { self.mover(u.id, 1); } }, [icono('arrow_downward')]),
        u.estado !== 'publicada' ? el('button', { class: 'ing-icono', type: 'button', title: 'Borrar', 'aria-label': 'Borrar', onclick: function () { self.borrar(u); } }, [icono('delete')]) : null,
        el('button', { class: 'ing-btn', type: 'button', onclick: function () { self.editar(u.id); } }, [icono('edit'), 'Editar']),
      ]));
    });
    cuerpo.appendChild(card);
    cuerpo.appendChild(el('div', { class: 'ing-aviso', style: 'margin-top:12px' }, [icono('info'), el('span', { text: 'Los alumnos ven las unidades publicadas, en este orden. Las lecciones se arman solas: cada 4 palabras una lección, cada dos lecciones un repaso y un cofre al final. A la IA solo le llegan palabras, nunca datos de nadie.' })]));
  };

  Ingles.prototype.mover = async function (id, dir) { try { await api(this.base + '/unidades/' + id + '/mover', 'POST', { dir: dir }); await this.cargar(); } catch (e) { aviso(e.message); } };
  Ingles.prototype.borrar = async function (u) {
    if (!confirm('¿Borrar la unidad «' + u.titulo + '»?')) return;
    try { await api(this.base + '/unidades/' + u.id, 'DELETE'); await this.cargar(); } catch (e) { aviso(e.message); }
  };

  Ingles.prototype.editar = async function (id) {
    if (id) { try { this.ed = await api(this.base + '/unidades/' + id); } catch (e) { aviso(e.message); return; } }
    else this.ed = { id: null, titulo: '', nivel: 'A1', estado: 'borrador', palabras: [] };
    while (this.ed.palabras.length < 4) this.ed.palabras.push({ en: '', es: '', imagen: '', frase: '', fraseEs: '' });
    this.vista = 'editor'; this.pintar();
  };

  Ingles.prototype.pintarEditor = function (cuerpo) {
    var self = this, u = this.ed;
    var titulo = el('input', { class: 'ing-in-t', value: u.titulo, placeholder: 'Unit 4 · Food and drinks', maxlength: '80', id: 'ingTitulo', oninput: function () { u.titulo = titulo.value; } });
    var nivel = el('select', { class: 'ing-in-t', style: 'width:auto', onchange: function () { u.nivel = nivel.value; } });
    ['A1', 'A2', 'B1', 'B2'].forEach(function (n) { nivel.appendChild(el('option', { value: n, text: n, selected: u.nivel === n })); });
    var card = el('div', { class: 'ing-card' }, [
      el('div', { class: 'ing-h' }, [el('button', { class: 'ing-icono', type: 'button', title: 'Volver', 'aria-label': 'Volver', onclick: function () { self.vista = 'unidades'; self.cargar(); } }, [icono('arrow_back')]),
        u.id ? 'Editar unidad' : 'Nueva unidad', el('span', { class: 'ing-estado' + (u.estado === 'publicada' ? ' pub' : ''), style: 'margin-left:8px', text: u.estado === 'publicada' ? 'Publicada' : 'Borrador' })]),
      el('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;align-items:center' }, [el('div', { style: 'flex:1;min-width:220px' }, [titulo]), el('label', { class: 'ing-sub' }, ['Nivel ', nivel])]),
    ]);
    var tabla = el('table', { class: 'ing-tabla edit', style: 'margin-top:12px' });
    tabla.appendChild(el('thead', {}, [el('tr', {}, ['Imagen', 'Palabra en inglés', 'Significado', 'Frase de ejemplo (y su traducción)', ''].map(function (t) { return el('th', { text: t }); }))]));
    var tb = el('tbody'); tabla.appendChild(tb);
    this.filaUI = [];
    var fila = function (w, idx) {
      var mini = el('div', { class: 'ing-mini', title: 'Cambiar la imagen', role: 'button', tabindex: '0' });
      var pintarMini = function () { mini.textContent = ''; if (w.imagen) mini.appendChild(el('img', { src: w.imagen, alt: w.en })); else mini.appendChild(icono('add_photo_alternate')); };
      pintarMini();
      mini.addEventListener('click', function (ev) { ev.stopPropagation(); self.menuImagen(mini, w, pintarMini); });
      var en = el('input', { class: 'ing-in-t', value: w.en, placeholder: 'apple', maxlength: '60', 'aria-label': 'Palabra en inglés', oninput: function () { w.en = en.value; } });
      en.addEventListener('blur', function () { if (w.en && !w.imagen) self.buscarMini(w, pintarMini); });
      var es = el('input', { class: 'ing-in-t', value: w.es, placeholder: 'manzana', maxlength: '80', 'aria-label': 'Significado', oninput: function () { w.es = es.value; } });
      var fr = el('input', { class: 'ing-in-t', value: w.frase, placeholder: 'I eat an apple every day.', maxlength: '160', 'aria-label': 'Frase de ejemplo', oninput: function () { w.frase = fr.value; } });
      var fe = el('input', { class: 'ing-in-t', value: w.fraseEs, placeholder: 'Como una manzana todos los días.', maxlength: '200', style: 'margin-top:4px', 'aria-label': 'Traducción de la frase', oninput: function () { w.fraseEs = fe.value; } });
      var tr = el('tr', {}, [el('td', {}, [mini]), el('td', {}, [en]), el('td', {}, [es]), el('td', { class: 'fr' }, [fr, fe]),
        el('td', {}, [el('button', { class: 'ing-icono', type: 'button', title: 'Quitar', 'aria-label': 'Quitar la palabra', onclick: function () { u.palabras.splice(u.palabras.indexOf(w), 1); self.pintar(); } }, [icono('close')])])]);
      self.filaUI.push({ w: w, mini: mini, pintarMini: pintarMini, fr: fr, fe: fe, es: es });
      tb.appendChild(tr);
    };
    u.palabras.forEach(fila);
    card.appendChild(tabla);

    var ia = this.d.ia;
    card.appendChild(el('div', { class: 'ing-acc' }, [
      el('button', { class: 'ing-btn', type: 'button', onclick: function () { u.palabras.push({ en: '', es: '', imagen: '', frase: '', fraseEs: '' }); self.pintar(); } }, [icono('add'), 'Agregar palabra']),
      el('button', { class: 'ing-btn', type: 'button', onclick: function () { self.pegar(); } }, [icono('content_paste'), 'Pegar una lista']),
      ia ? el('button', { class: 'ing-btn', type: 'button', id: 'ingDibujar', onclick: function (ev) { self.dibujarFaltan(ev.currentTarget); } }, [icono('draw'), 'Dibujar las que faltan']) : null,
      ia ? el('button', { class: 'ing-btn', type: 'button', id: 'ingFrases', onclick: function (ev) { self.sugerirFrases(ev.currentTarget); } }, [icono('auto_awesome'), 'Sugerir frases']) : null,
    ]));
    if (!ia) card.appendChild(el('p', { class: 'ing-sub', style: 'margin-top:8px', text: 'La IA de texto no está configurada en el servidor: podés subir tus imágenes y escribir las frases a mano.' }));
    card.appendChild(el('div', { class: 'ing-acc', style: 'justify-content:flex-end;border-top:1px solid var(--border);padding-top:12px' }, [
      el('span', { class: 'ing-sub', style: 'margin-right:auto', text: 'Para publicar hacen falta al menos 4 palabras con su significado. Sin imagen no hay «Tocá la imagen»; sin frase no hay «Ordená» ni «Completá».' }),
      el('button', { class: 'ing-btn', type: 'button', onclick: function () { self.guardar(u.estado === 'publicada' ? 'publicada' : 'borrador'); } }, [icono('save'), 'Guardar']),
      u.estado === 'publicada'
        ? el('button', { class: 'ing-btn', type: 'button', onclick: function () { self.guardar('borrador'); } }, [icono('unpublished'), 'Pasar a borrador'])
        : el('button', { class: 'ing-btn pri', type: 'button', id: 'ingPublicar', onclick: function () { self.guardar('publicada'); } }, [icono('publish'), 'Publicar']),
    ]));
    cuerpo.appendChild(card);
  };

  Ingles.prototype.menuImagen = function (mini, w, pintarMini) {
    var self = this;
    var viejo = document.querySelector('.ing-menu'); if (viejo) viejo.remove();
    var input = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/gif', style: 'display:none' });
    input.addEventListener('change', function () { if (input.files[0]) self.subir(w, input.files[0], mini, pintarMini); });
    var m = el('div', { class: 'ing-menu' }, [
      this.d.ia ? el('button', { type: 'button', onclick: function () { m.remove(); self.dibujar(w, mini, pintarMini, !!w.imagen); } }, [icono('draw'), w.imagen ? 'Dibujar otra con IA' : 'Dibujar con IA']) : null,
      el('button', { type: 'button', onclick: function () { m.remove(); input.click(); } }, [icono('upload'), 'Subir una imagen mía']),
      w.imagen ? el('button', { type: 'button', onclick: function () { m.remove(); w.imagen = ''; pintarMini(); } }, [icono('hide_image'), 'Quitar la imagen']) : null,
      input]);
    var r = mini.getBoundingClientRect();
    m.style.left = (r.left + window.scrollX) + 'px'; m.style.top = (r.bottom + window.scrollY + 4) + 'px';
    document.body.appendChild(m);
    setTimeout(function () {
      document.addEventListener('click', function cerrar(ev) {
        if (m.contains(ev.target) && ev.target.tagName !== 'BUTTON' && !ev.target.closest('button')) return;
        m.remove(); document.removeEventListener('click', cerrar);
      });
    }, 0);
  };

  Ingles.prototype.buscarMini = async function (w, pintarMini) {
    try { var r = await api(this.base + '/miniaturas', 'POST', { palabras: [w.en] }); if (r[w.en] && !w.imagen) { w.imagen = r[w.en]; pintarMini(); } } catch (e) { /* nada */ }
  };

  Ingles.prototype.dibujar = async function (w, mini, pintarMini, rehacer) {
    if (!w.en) { aviso('Escribí primero la palabra en inglés.'); return false; }
    mini.classList.add('carga');
    try { var r = await api(this.base + '/dibujar', 'POST', { en: w.en, es: w.es, rehacer: !!rehacer }); w.imagen = r.url; pintarMini(); return true; }
    catch (e) { aviso(e.message); return false; }
    finally { mini.classList.remove('carga'); }
  };

  Ingles.prototype.subir = async function (w, archivo, mini, pintarMini) {
    var fd = new FormData(); fd.append('imagen', archivo); fd.append('en', w.en || '');
    mini.classList.add('carga');
    try { var r = await api(this.base + '/subir', 'POST', fd, true); w.imagen = r.url; pintarMini(); }
    catch (e) { aviso(e.message); }
    finally { mini.classList.remove('carga'); }
  };

  Ingles.prototype.dibujarFaltan = async function (bt) {
    var faltan = this.filaUI.filter(function (f) { return f.w.en && !f.w.imagen; });
    if (!faltan.length) { aviso('Todas las palabras ya tienen imagen.'); return; }
    bt.disabled = true;
    for (var i = 0; i < faltan.length; i++) {
      bt.lastChild.textContent = 'Dibujando ' + (i + 1) + ' de ' + faltan.length + '…';
      var ok = await this.dibujar(faltan[i].w, faltan[i].mini, faltan[i].pintarMini, false);
      if (!ok) break;
    }
    bt.disabled = false; bt.lastChild.textContent = 'Dibujar las que faltan';
  };

  Ingles.prototype.sugerirFrases = async function (bt) {
    var u = this.ed;
    var faltan = u.palabras.filter(function (w) { return w.en && (!w.frase || !w.es); });
    if (!faltan.length) { aviso('Todas las palabras ya tienen su frase.'); return; }
    bt.disabled = true; var txt = bt.lastChild.textContent; bt.lastChild.textContent = 'Pensando frases…';
    try {
      var r = await api(this.base + '/sugerir-frases', 'POST', { nivel: u.nivel, palabras: faltan.map(function (w) { return { en: w.en, es: w.es }; }) });
      var n = 0;
      r.frases.forEach(function (f, i) {
        var w = faltan[i]; if (!w) return;
        if (!w.es && f.es) w.es = f.es;
        if (!w.frase && f.frase) { w.frase = f.frase; w.fraseEs = f.fraseEs; n++; }
      });
      this.pintar();
      aviso(n ? 'Listo: ' + n + (n === 1 ? ' frase nueva. Revisala' : ' frases nuevas. Revisalas') + ' antes de publicar.' : 'La IA no trajo frases que sirvan. Probá de nuevo.');
    } catch (e) { aviso(e.message); }
    finally { bt.disabled = false; bt.lastChild.textContent = txt; }
  };

  // "apple = manzana", "apple - manzana", "apple<TAB>manzana", una por línea.
  Ingles.prototype.pegar = function () {
    var t = prompt('Pegá una palabra por renglón, con su significado:\napple = manzana\nbread = pan');
    if (!t) return;
    var u = this.ed;
    u.palabras = u.palabras.filter(function (w) { return w.en || w.es; });
    t.split(/\r?\n/).forEach(function (l) {
      var m = l.split(/\s*(?:=|\t|\s-\s|:)\s*/);
      if (m[0] && m[0].trim()) u.palabras.push({ en: m[0].trim().slice(0, 60), es: (m[1] || '').trim().slice(0, 80), imagen: '', frase: '', fraseEs: '' });
    });
    u.palabras = u.palabras.slice(0, 40);
    this.pintar();
    var self = this;
    var sin = u.palabras.filter(function (w) { return w.en && !w.imagen; }).map(function (w) { return w.en; });
    if (sin.length) api(this.base + '/miniaturas', 'POST', { palabras: sin }).then(function (r) {
      var n = 0; u.palabras.forEach(function (w) { if (!w.imagen && r[w.en]) { w.imagen = r[w.en]; n++; } }); if (n) self.pintar();
    }).catch(function () {});
  };

  Ingles.prototype.guardar = async function (estado) {
    var u = this.ed;
    var cuerpo = { titulo: u.titulo, nivel: u.nivel, estado: estado, palabras: u.palabras.filter(function (w) { return w.en || w.es; }) };
    var incompletas = cuerpo.palabras.filter(function (w) { return !w.en || !w.es; });
    if (incompletas.length && !confirm(incompletas.length + (incompletas.length === 1 ? ' palabra no tiene' : ' palabras no tienen') + ' la palabra o el significado y no se van a guardar. ¿Seguir?')) return;
    try {
      if (!u.id) { var c = await api(this.base + '/unidades', 'POST', cuerpo); u.id = c.id; }
      var r = await api(this.base + '/unidades/' + u.id, 'PUT', cuerpo);
      u.palabras = r.palabras; u.estado = estado;
      aviso(estado === 'publicada' ? 'Unidad publicada: tus alumnos ya la ven.' : 'Guardado.');
      this.d = await api(this.base + '/datos');
      while (u.palabras.length < 4) u.palabras.push({ en: '', es: '', imagen: '', frase: '', fraseEs: '' });
      this.pintar();
    } catch (e) { aviso(e.message); }
  };

  // ── Docente: progreso ─────────────────────────────────────────────────────────────────────
  Ingles.prototype.pintarProgreso = async function (cuerpo) {
    var self = this;
    cuerpo.appendChild(el('p', { class: 'ing-sub', text: 'Cargando…' }));
    var p;
    try { p = await api(this.base + '/progreso'); } catch (e) { cuerpo.textContent = e.message; return; }
    cuerpo.textContent = '';
    var sw = function (clave, texto) {
      var c = el('input', { type: 'checkbox', checked: p.ajustes[clave] });
      c.addEventListener('change', async function () {
        var b = {}; b[clave] = c.checked;
        try { var r = await api(self.base + '/ajustes', 'PUT', b); p.ajustes = r.ajustes; self.d.ajustes = r.ajustes; aviso('Guardado.'); } catch (e) { aviso(e.message); c.checked = !c.checked; }
      });
      return el('label', { class: 'ing-sw' }, [c, texto]);
    };
    cuerpo.appendChild(el('div', { class: 'ing-card', style: 'margin-bottom:14px' }, [el('div', { class: 'ing-h' }, [icono('tune'), 'En esta materia']),
      el('div', { style: 'display:flex;gap:22px;flex-wrap:wrap' }, [sw('vidas', 'Vidas (se recuperan repasando errores)'), sw('ranking', 'Ranking del curso')])]));

    var t = el('table', { class: 'ing-tabla' });
    t.appendChild(el('thead', {}, [el('tr', {}, ['Alumno', 'XP semana', 'XP total', 'Racha', 'Lecciones', 'Precisión', 'Última práctica'].map(function (x) { return el('th', { text: x }); }))]));
    var tb = el('tbody'); t.appendChild(tb);
    p.filas.forEach(function (f) {
      tb.appendChild(el('tr', {}, [
        el('td', {}, [f.nombre, f.inactivo ? el('span', { class: 'ing-estado', style: 'margin-left:6px', title: 'Sin practicar en los últimos 7 días', text: '7 días sin practicar' }) : null]),
        el('td', { text: String(f.xpSemana) }), el('td', { text: String(f.xpTotal) }), el('td', { text: String(f.racha) }), el('td', { text: String(f.lecciones) }),
        el('td', { text: f.precision == null ? '—' : f.precision + '%' }),
        el('td', { text: f.ultima ? (window.Fecha ? window.Fecha.fechaCorta(f.ultima) : String(f.ultima).slice(0, 10)) : 'Nunca' })]));
    });
    if (!p.filas.length) tb.appendChild(el('tr', {}, [el('td', { colspan: '7', class: 'ing-sub', text: 'La materia no tiene alumnos inscriptos.' })]));
    var practicaron = p.filas.filter(function (f) { return !f.inactivo; }).length;
    cuerpo.appendChild(el('div', { class: 'ing-grid' }, [
      el('div', { class: 'ing-card', style: 'overflow-x:auto' }, [el('div', { class: 'ing-h' }, [icono('groups'), 'Alumnos', el('span', { class: 'ing-sub', style: 'margin-left:auto;font-weight:400', text: practicaron + ' de ' + p.filas.length + ' practicaron esta semana' })]), t]),
      el('div', { class: 'ing-card' }, [el('div', { class: 'ing-h' }, [icono('psychology_alt'), 'Lo que más les cuesta']),
        p.dificiles.length ? el('div', { class: 'ing-rk' }, p.dificiles.map(function (w) {
          return el('div', {}, [el('span', { class: 'n' }, [el('b', { text: w.en }), ' · ' + w.es]), el('span', { class: 'ing-sub', text: w.precision + '% bien' })]);
        })) : el('p', { class: 'ing-sub', text: 'Todavía no hay errores para mostrar.' })]),
    ]));
  };

  window.Ingles = {
    iniciar: function (root) {
      if (!root || root._ing) return;
      root._ing = new Ingles(root); root._ing.cargar();
    },
    _: { Voz: Voz },
  };
})();
