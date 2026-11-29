// Cámaras de los alumnos, fase 1: "Solo yo las veo" — specs/camaras-alumnos.spec.md.
//
// Se engancha a window.Transmision (public/js/transmision.js), como el modo dibujo. La sala lo
// llama en cada vuelta del poll con el estado de la transmisión (TxMosaico.pintar(tx)), y
// transmision.js lo llama cuando cambian las pistas (TxMosaico.repintar()).
//
// Todo se pinta con textContent / createElement: los nombres de los alumnos vienen de la base.
(function () {
  'use strict';
  const T = window.Transmision;
  if (!T) return;
  const BASE = window.LR_BASE;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const post = (url, cuerpo) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(cuerpo || {}) });

  const POR_PAGINA = 12;
  const MODOS = {
    apagadas: { titulo: 'Apagadas', icono: 'videocam_off', ayuda: 'Nadie prende la cámara.' },
    docente:  { titulo: 'Solo yo las veo', icono: 'visibility', ayuda: 'Ves a tu clase; los alumnos te ven solo a vos.' },
  };
  let tx = null;
  let pagina = 0;
  const videos = new Map();   // id del productor → <video> (se reusan entre repintadas)

  // ── El docente: el botón del modo y su menú ──────────────────────────────────────────────
  function pintarBotonDocente() {
    const caja = $('txCamarasCaja');
    if (!caja) return;
    const ver = !!(tx && tx.activa && tx.camaras && tx.camaras.puedoCambiar && T.estoyEmitiendo());
    caja.style.display = ver ? '' : 'none';
    if (!ver) { cerrarMenu(); return; }
    const modo = MODOS[tx.camaras.modo] || MODOS.apagadas;
    const b = $('txCamarasAlumnos');
    b.textContent = '';
    b.appendChild(el('span', 'material-symbols-outlined', tx.camaras.modo === 'docente' ? 'groups' : 'group_off'));
    b.appendChild(document.createTextNode(' Cámaras de alumnos: ' + modo.titulo));
    b.setAttribute('aria-pressed', tx.camaras.modo === 'docente' ? 'true' : 'false');
  }

  function cerrarMenu() { const m = $('txCamarasMenu'); if (m) m.hidden = true; }
  function abrirMenu() {
    const m = $('txCamarasMenu');
    m.textContent = '';
    m.appendChild(el('div', 'txm-menu-tit', 'Cámaras de los alumnos'));
    for (const [id, d] of Object.entries(MODOS)) {
      const op = el('button', 'txm-op' + (tx.camaras.modo === id ? ' on' : ''));
      op.type = 'button'; op.dataset.modo = id;
      op.appendChild(el('span', 'material-symbols-outlined', d.icono));
      const t = el('span', 'txm-op-txt'); t.appendChild(el('b', '', d.titulo)); t.appendChild(el('small', '', d.ayuda)); op.appendChild(t);
      m.appendChild(op);
    }
    const prox = el('div', 'txm-op off');
    prox.appendChild(el('span', 'material-symbols-outlined', 'groups'));
    const t = el('span', 'txm-op-txt'); t.appendChild(el('b', '', 'Todos se ven')); t.appendChild(el('small', '', 'Próximamente: cada alumno ve hasta 6 compañeros.')); prox.appendChild(t);
    m.appendChild(prox);
    m.appendChild(el('div', 'txm-menu-pie', 'La cámara la prende cada alumno. Podés apagar la de cualquiera tocando su imagen. No se graba nada.'));
    // La barra de controles corre de costado (overflow): adentro, el menú quedaría recortado.
    // Va colgado del body, fijo, arriba del botón si entra y si no abajo.
    if (m.parentNode !== document.body) document.body.appendChild(m);
    m.hidden = false;
    const r = $('txCamarasAlumnos').getBoundingClientRect();
    const alto = m.offsetHeight, ancho = m.offsetWidth;
    m.style.left = Math.max(8, Math.min(r.left, window.innerWidth - ancho - 8)) + 'px';
    m.style.top = (r.top - alto - 8 >= 8 ? r.top - alto - 8 : Math.min(r.bottom + 8, window.innerHeight - alto - 8)) + 'px';
  }

  document.addEventListener('click', async (e) => {
    const b = e.target.closest('#txCamarasAlumnos');
    if (b) { e.stopPropagation(); const m = $('txCamarasMenu'); if (m.hidden) abrirMenu(); else cerrarMenu(); return; }
    const op = e.target.closest('#txCamarasMenu [data-modo]');
    if (op) {
      cerrarMenu();
      const modo = op.dataset.modo;
      try {
        const r = await post(BASE + '/transmision/camaras', { modo });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { alert(d.error || 'No se pudo cambiar.'); return; }
        if (tx && tx.camaras) tx.camaras.modo = d.modo;
        pagina = 0;
        pintarTodo();
      } catch (x) { alert('No se pudo cambiar. Revisá la conexión.'); }
      return;
    }
    if (!e.target.closest('#txCamarasMenu')) cerrarMenu();
  });
  window.addEventListener('scroll', cerrarMenu, { passive: true });
  window.addEventListener('resize', cerrarMenu);

  // ── El docente: el mosaico ─────────────────────────────────────────────────────────────
  // Se ve en uno de dos lugares: debajo de la clase (de entrada) o adentro del cuadro, en vez de
  // la cámara del docente (el botón "Ver a mis alumnos", al lado de "Compartir pantalla").
  let enCuadro = false;
  try { enCuadro = sessionStorage.getItem('txmEnCuadro') === '1'; } catch (e) { /* sin storage */ }
  function ponerEnCuadro(si) {
    enCuadro = !!si;
    try { sessionStorage.setItem('txmEnCuadro', enCuadro ? '1' : '0'); } catch (e) { /* sin storage */ }
    pagina = 0;
    pintarMosaico();
  }

  // El botón del cuadro, a la izquierda de los otros botones chicos que estén a la vista
  // ("Compartir pantalla" y, si se está compartiendo, "Dibujar").
  function pintarBotonCuadro(ver) {
    const b = $('txVerAlumnos');
    if (!b) return;
    b.style.display = ver ? '' : 'none';
    if (!ver) return;
    b.textContent = '';
    b.appendChild(el('span', 'material-symbols-outlined', enCuadro ? 'videocam' : 'grid_view'));
    b.appendChild(el('span', 'tx-chico-texto', enCuadro ? 'Ver mi cámara' : 'Ver a mis alumnos'));
    b.title = enCuadro ? 'Volver a tu cámara' : 'Ver las cámaras de tus alumnos en el cuadro';
    b.classList.toggle('activo', enCuadro);
    b.setAttribute('aria-pressed', enCuadro ? 'true' : 'false');
    let derecha = 10;
    for (const v of document.querySelectorAll('#txCuadro .tx-chico-btn:not(.txm-ver)')) {
      if (v.style.display !== 'none' && v.offsetWidth) derecha += v.offsetWidth + 8;
    }
    b.style.right = derecha + 'px';
  }

  function pintarMosaico() {
    const abajo = $('txMosaico'), cuadro = $('txMosaicoCuadro');
    if (!abajo) return;
    const ver = !!(tx && tx.activa && tx.camaras && tx.camaras.modo === 'docente' && T.estoyEmitiendo());
    pintarBotonCuadro(ver);
    const enElCuadro = ver && enCuadro && !!cuadro;
    abajo.style.display = ver && !enElCuadro ? '' : 'none';
    if (cuadro) cuadro.style.display = enElCuadro ? '' : 'none';
    if (!ver) { for (const v of videos.values()) v.srcObject = null; videos.clear(); return; }
    // El cuadro arma su título y su grilla la primera vez.
    if (enElCuadro && !cuadro.firstChild) {
      const t = el('div', 'txm-tit'); t.id = 'txMosaicoCuadroTit';
      const g = el('div', 'txm-grilla'); g.id = 'txMosaicoCuadroGrilla';
      cuadro.appendChild(t); cuadro.appendChild(g);
    }
    const tit = enElCuadro ? $('txMosaicoCuadroTit') : $('txMosaicoTit');
    const grilla = enElCuadro ? $('txMosaicoCuadroGrilla') : $('txMosaicoGrilla');
    // La otra grilla queda vacía: un <video> no puede estar en dos lugares.
    const otra = enElCuadro ? $('txMosaicoGrilla') : $('txMosaicoCuadroGrilla');
    if (otra) otra.textContent = '';

    const lista = (T.mosaicos ? T.mosaicos() : []).sort((a, b) => {
      const ha = tx.palabra && String(tx.palabra.uid) === String(a.uid) ? 0 : 1;
      const hb = tx.palabra && String(tx.palabra.uid) === String(b.uid) ? 0 : 1;
      return ha - hb || String(a.nom).localeCompare(String(b.nom));
    });
    const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
    if (pagina >= paginas) pagina = paginas - 1;
    tit.textContent = '';
    tit.appendChild(el('b', '', 'Tu clase'));
    tit.appendChild(el('span', '', lista.length + ' con cámara' + (tx.espectadores ? ' de ' + tx.espectadores + ' conectados' : '')));
    if (paginas > 1) {
      const nav = el('span', 'txm-pag');
      const ant = el('button', '', '‹'); ant.type = 'button'; ant.disabled = pagina === 0; ant.onclick = () => { pagina--; pintarMosaico(); };
      const sig = el('button', '', '›'); sig.type = 'button'; sig.disabled = pagina >= paginas - 1; sig.onclick = () => { pagina++; pintarMosaico(); };
      nav.appendChild(ant); nav.appendChild(el('span', '', (pagina + 1) + ' de ' + paginas)); nav.appendChild(sig);
      tit.appendChild(nav);
    }
    const enPagina = lista.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA);
    // En el cuadro, las columnas se eligen para que los cuadros llenen el 16:9 sin sobrar:
    // 1 → 1, 2-4 → 2, 5-9 → 3, 10-12 → 4.
    const n = enPagina.length;
    if (enElCuadro) grilla.style.setProperty('--cols', n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : 4);
    grilla.textContent = '';
    const enPantalla = new Set();
    if (!lista.length) {
      grilla.appendChild(el('div', 'txm-vacio', 'Todavía nadie prendió la cámara. A cada alumno le apareció la pregunta; la prende quien quiere.'));
    }
    for (const m of enPagina) {
      enPantalla.add(m.id);
      const tile = el('button', 'txm-tile' + (tx.palabra && String(tx.palabra.uid) === String(m.uid) ? ' habla' : ''));
      tile.type = 'button';
      tile.title = 'Apagar la cámara de ' + m.nom;
      let v = videos.get(m.id);
      if (!v) { v = el('video'); v.autoplay = true; v.muted = true; v.playsInline = true; videos.set(m.id, v); }
      if (!v.srcObject || v.srcObject.getVideoTracks()[0] !== m.pista) { v.srcObject = new MediaStream([m.pista]); }
      tile.appendChild(v);
      tile.appendChild(el('span', 'txm-nom', m.nom));
      tile.addEventListener('click', async () => {
        if (!confirm('¿Apagar la cámara de ' + m.nom + '? No la va a poder prender de nuevo en esta clase.')) return;
        const r = await post(BASE + '/transmision/camaras/apagar/' + encodeURIComponent(m.uid));
        if (!r.ok) { const d = await r.json().catch(() => ({})); alert(d.error || 'No se pudo apagar.'); }
      });
      grilla.appendChild(tile);
      v.play().catch(() => {});   // al mover un <video> de lugar el navegador lo pausa
    }
    // Los que salieron de la página no se dejan reproduciendo.
    for (const [id, v] of videos) if (!enPantalla.has(id)) { v.srcObject = null; videos.delete(id); }
  }

  document.addEventListener('click', (e) => {
    if (e.target.closest('#txVerAlumnos')) { ponerEnCuadro(!enCuadro); return; }
    // Si el docente se pone a dibujar sobre la pantalla, vuelve a ver la pantalla.
    if (enCuadro && e.target.closest('#txCuadro .txd-btn')) ponerEnCuadro(false);
  });

  // ── El alumno: la pregunta, su botón y su vista previa ─────────────────────────────────
  function clavePregunta() { return 'txmPreg:' + BASE + ':' + (tx && tx.desde ? tx.desde : ''); }
  function preguntar() {
    if ($('txmHoja')) return;
    const velo = el('div', 'txm-velo'); velo.id = 'txmHoja';
    const hoja = el('div', 'txm-hoja'); hoja.setAttribute('role', 'dialog'); hoja.setAttribute('aria-modal', 'true');
    hoja.appendChild(el('span', 'material-symbols-outlined txm-hoja-ico', 'videocam'));
    hoja.appendChild(el('h3', '', 'Tu profe activó las cámaras'));
    const p = el('p'); p.appendChild(document.createTextNode('¿Prendés la tuya? ')); p.appendChild(el('b', '', 'Solo tu profe va a verte.'));
    p.appendChild(document.createTextNode(' La podés apagar cuando quieras. No se graba.')); hoja.appendChild(p);
    const si = el('button', 'btn btn-primary txm-si', 'Prender mi cámara'); si.type = 'button';
    const no = el('button', 'btn btn-outline txm-no', 'Ahora no'); no.type = 'button';
    hoja.appendChild(si); hoja.appendChild(no);
    velo.appendChild(hoja); document.body.appendChild(velo);
    const cerrar = () => velo.remove();
    no.onclick = cerrar;
    si.onclick = async () => { cerrar(); await prender(); };
  }
  async function prender() {
    try { await T.prenderMiCamara(); }
    catch (e) {
      alert(e && e.name === 'NotAllowedError'
        ? 'No diste permiso para usar la cámara. Tocá el candado de la barra de direcciones, permitila y probá de nuevo.'
        : (e && e.message) || 'No se pudo prender la cámara.');
    }
    pintarTodo();
  }

  function pintarAlumno() {
    const caja = $('txMiCamaraCaja');
    if (!caja) return;
    const c = (tx && tx.camaras) || {};
    const tengo = T.tengoLaCamara();
    // Sin permiso (el profe las apagó, o se la apagó a él): se suelta la que tuviera.
    if (tengo && !c.puedoPrender) T.apagarMiCamara();
    const ver = !!(tx && tx.activa && (c.puedoPrender || c.meLaApagaron) && !T.estoyEmitiendo());
    caja.style.display = ver ? '' : 'none';
    if (!ver) return;
    const b = $('txMiCamara'), txt = $('txMiCamaraTexto'), prev = $('txMiCamaraVista');
    if (c.meLaApagaron) { b.style.display = 'none'; txt.textContent = 'Tu profe apagó tu cámara en esta clase.'; prev.style.display = 'none'; return; }
    b.style.display = '';
    b.textContent = '';
    b.appendChild(el('span', 'material-symbols-outlined', T.tengoLaCamara() ? 'videocam_off' : 'videocam'));
    b.appendChild(document.createTextNode(T.tengoLaCamara() ? ' Apagar mi cámara' : ' Prender mi cámara'));
    txt.textContent = T.tengoLaCamara() ? 'Tu profe te ve.' : 'Tu profe activó las cámaras. Solo él o ella te ve.';
    const pista = T.miCamaraPista && T.miCamaraPista();
    if (pista) {
      prev.style.display = '';
      if (!prev.srcObject || prev.srcObject.getVideoTracks()[0] !== pista) { prev.srcObject = new MediaStream([pista]); prev.play().catch(() => {}); }
    } else { prev.style.display = 'none'; prev.srcObject = null; }
    // La pregunta, una vez por transmisión.
    if (c.puedoPrender && !T.tengoLaCamara()) {
      let ya = false;
      try { ya = sessionStorage.getItem(clavePregunta()) === '1'; sessionStorage.setItem(clavePregunta(), '1'); } catch (e) { ya = !!window.__txmPreguntado; window.__txmPreguntado = true; }
      if (!ya) preguntar();
    }
  }
  document.addEventListener('click', async (e) => {
    if (!e.target.closest('#txMiCamara')) return;
    if (T.tengoLaCamara()) { T.apagarMiCamara(); pintarTodo(); } else await prender();
  });

  function pintarTodo() { pintarBotonDocente(); pintarMosaico(); pintarAlumno(); }

  window.TxMosaico = {
    pintar(estado) { tx = estado; pintarTodo(); },
    repintar() { pintarMosaico(); pintarAlumno(); },
  };
})();
