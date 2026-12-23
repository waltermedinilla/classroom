/* Material de la materia (specs/encuesta-etapa4.spec.md, E4-A).
 *
 * La solapa «Material» de views/course.ejs. El docente sube apuntes, imágenes y vínculos por
 * unidad; el alumno los abre cuando quiere. Los archivos se presuben por las mismas rutas que
 * los adjuntos de una actividad (/activities/upload-attachment y /activities/upload-image) y
 * después se registran con POST /material/curso/:id. Abrir pasa por /material/:id/abrir, que
 * anota la apertura del alumno.
 */
(function () {
  const esc = (s) => (window.Adjuntos ? window.Adjuntos.escaparTexto(s) : String(s == null ? '' : s));
  const esImagen = (n) => !!(window.Adjuntos && window.Adjuntos.esImagen(n));
  const fecha = (d) => (window.Fecha ? window.Fecha.diaMes(d) : '');

  function icono(it) {
    if (it.type === 'link') return ['link', '#1a73e8'];
    const ext = (it.name.split('.').pop() || '').toLowerCase();
    if (ext === 'pdf') return ['description', '#d93025'];
    if (['ppt', 'pptx'].includes(ext)) return ['slideshow', '#e37400'];
    if (['doc', 'docx'].includes(ext)) return ['description', '#1a73e8'];
    if (['xls', 'xlsx'].includes(ext)) return ['table_chart', '#1e8e3e'];
    if (esImagen(it.name)) return ['image', '#9334e6'];
    return ['draft', '#5f6368'];
  }

  function iniciar(raiz) {
    if (!raiz || raiz.dataset.listo) return;
    raiz.dataset.listo = '1';
    const curso = raiz.dataset.course;
    const gestiona = raiz.dataset.gestiona === '1';
    let unidades = [];
    let formAbierto = false;
    let ultimaUnidad = '';

    async function cargar() {
      const r = await fetch('/material/curso/' + curso);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { raiz.innerHTML = '<p class="mat-vacio">' + esc(d.error || 'No se pudo cargar el material') + '</p>'; return; }
      unidades = d.unidades || [];
      pintar(d.grupos || []);
    }

    function pintar(grupos) {
      let h = '<div class="mat-cab"><div><h3>Material de la materia</h3><p>' +
        (gestiona ? 'Apuntes y archivos de consulta, sin tener que crear una actividad.' : 'Apuntes que dejó tu docente para consultar cuando quieras.') +
        '</p></div>' + (gestiona ? '<button type="button" class="btn btn-primary" data-acc="nuevo"><span class="material-symbols-outlined">upload</span> Subir apunte</button>' : '') + '</div>';
      if (gestiona) h += formulario();
      if (!grupos.length) {
        h += '<div class="mat-vacio"><span class="material-symbols-outlined">folder_open</span><p>' +
          (gestiona ? 'Todavía no subiste material. Tocá «Subir apunte».' : 'Tu docente todavía no subió material.') + '</p></div>';
      }
      for (const g of grupos) {
        h += '<div class="mat-unidad">' + esc(g.unidad) + '</div>';
        for (const it of g.archivos) {
          const [ic, color] = icono(it);
          h += '<div class="mat-fila">' +
            '<a class="mat-abrir" href="/material/' + it.id + '/abrir" target="_blank" rel="noopener">' +
              '<span class="mat-ico" style="background:' + color + '"><span class="material-symbols-outlined">' + ic + '</span></span>' +
              '<span class="mat-txt"><b>' + esc(it.name) + '</b><small>Subido el ' + esc(fecha(it.createdAt)) +
              (gestiona ? ' · lo abrieron ' + it.vieron + ' de ' + it.de : '') + '</small></span>' +
            '</a>' +
            (gestiona
              ? '<button type="button" class="icon-btn" title="Quitar" aria-label="Quitar ' + esc(it.name) + '" data-acc="borrar" data-id="' + it.id + '" data-nombre="' + esc(it.name) + '"><span class="material-symbols-outlined">delete</span></button>'
              : '<a class="icon-btn" href="/material/' + it.id + '/abrir" target="_blank" rel="noopener" title="Abrir" aria-label="Abrir ' + esc(it.name) + '"><span class="material-symbols-outlined">' + (it.type === 'link' ? 'open_in_new' : 'download') + '</span></a>') +
          '</div>';
        }
      }
      raiz.innerHTML = h;
    }

    function formulario() {
      return '<div class="mat-form"' + (formAbierto ? '' : ' hidden') + '>' +
        '<label>Unidad o tema <input type="text" class="mat-unidad-inp" list="matUnidades" maxlength="80" placeholder="Ej.: Unidad 4 · Ciclos" value="' + esc(ultimaUnidad) + '"></label>' +
        '<datalist id="matUnidades">' + unidades.map(u => '<option value="' + esc(u) + '">').join('') + '</datalist>' +
        '<div class="mat-form-acc">' +
          '<label class="btn btn-outline btn-chico"><span class="material-symbols-outlined">attach_file</span> Archivo o imagen<input type="file" multiple hidden class="mat-archivos"></label>' +
          '<input type="url" class="mat-vinculo" placeholder="o pegá un vínculo: https://…">' +
          '<button type="button" class="btn btn-outline btn-chico" data-acc="vinculo">Agregar vínculo</button>' +
        '</div>' +
        '<p class="mat-estado" aria-live="polite"></p>' +
      '</div>';
    }

    const estado = (t) => { const e = raiz.querySelector('.mat-estado'); if (e) e.textContent = t; };
    const unidadElegida = () => (ultimaUnidad = (raiz.querySelector('.mat-unidad-inp') || {}).value || '');

    async function registrar(item) {
      const r = await fetch('/material/curso/' + curso, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(item),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'No se pudo guardar');
    }

    async function subir(archivos) {
      const unidad = unidadElegida();
      let ok = 0;
      for (const f of archivos) {
        estado('Subiendo ' + f.name + '…');
        const ruta = (esImagen(f.name) ? '/activities/upload-image' : '/activities/upload-attachment') + '?courseId=' + encodeURIComponent(curso);
        const fd = new FormData(); fd.append('file', f);
        try {
          const r = await fetch(ruta, { method: 'POST', body: fd });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d.error || 'No se pudo subir');
          await registrar({ type: 'file', url: d.url, name: d.name || f.name, mime: d.mime || '', unidad });
          ok++;
        } catch (e) { estado(f.name + ': ' + e.message); return; }
      }
      estado(ok === 1 ? 'Listo, se subió 1 archivo.' : 'Listo, se subieron ' + ok + ' archivos.');
      await cargar();
    }

    raiz.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-acc]');
      if (!b) return;
      if (b.dataset.acc === 'nuevo') {
        const f = raiz.querySelector('.mat-form');
        if (f) { f.hidden = !f.hidden; formAbierto = !f.hidden; if (formAbierto) raiz.querySelector('.mat-unidad-inp').focus(); }
      }
      if (b.dataset.acc === 'vinculo') {
        const inp = raiz.querySelector('.mat-vinculo');
        let url = inp.value.trim();
        if (!url) return;
        if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
        try { await registrar({ type: 'link', url, name: url, unidad: unidadElegida() }); await cargar(); }
        catch (err) { estado(err.message); }
      }
      if (b.dataset.acc === 'borrar') {
        if (!confirm('¿Quitar «' + b.dataset.nombre + '» del material? Los alumnos ya no lo van a ver.')) return;
        const r = await fetch('/material/' + b.dataset.id, { method: 'DELETE' });
        if (r.ok) cargar();
      }
    });
    raiz.addEventListener('change', (e) => {
      if (e.target.classList.contains('mat-archivos')) {
        const lista = Array.from(e.target.files || []);
        e.target.value = '';
        if (lista.length) subir(lista);
      }
    });

    cargar();
  }

  window.MaterialMateria = { iniciar };
})();
