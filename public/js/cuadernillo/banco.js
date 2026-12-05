// Cuadernillos con IA (specs/cuadernillo-ia.spec.md): banco de dibujos de la plataforma.
// La IA (o Claude, cuando arma un cuadernillo) solo elige el id y, si corresponde, pasa datos;
// el dibujo lo genera este archivo en SVG. Sirve en el servidor (require) y en el navegador
// (window.CuadBanco). Genéricos: linea_tiempo, curva_fragil_ductil, icono.
// Construcciones Edilicias: sismo.*. Informática: esquemas placa/gabinete/robot (ideasIlustraciones).
(function (raiz, fabrica) {
  if (typeof module !== 'undefined' && module.exports) module.exports = fabrica(require('../../../services/ideasIlustraciones'));
  else raiz.CuadBanco = fabrica(raiz.IdeasIlus || null);
})(typeof self !== 'undefined' ? self : this, function (ILUS) {
const T = '#1f2937', H = '#64748b', TE = '#c2410c', AM = '#f59e0b', AZ = '#1d4ed8', VE = '#15803d', RO = '#b91c1c', PA = '#fbf8f1';
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const svg = (w, h, cuerpo) => `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" font-family="Inter, sans-serif">${cuerpo}</svg>`;
const txt = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.fs || 13}" fill="${o.c || T}" font-weight="${o.fw || 500}" text-anchor="${o.a || 'start'}"${o.it ? ' font-style="italic"' : ''}>${esc(s)}</text>`;
const flecha = (x1, y1, x2, y2, c = T, w = 2.5) => { const a = Math.atan2(y2 - y1, x2 - x1), L = 10; return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${w}"/><path d="M${x2},${y2} L${x2 - L * Math.cos(a - 0.45)},${y2 - L * Math.sin(a - 0.45)} L${x2 - L * Math.cos(a + 0.45)},${y2 - L * Math.sin(a + 0.45)} Z" fill="${c}"/>`; };

// Casa/edificio simple reutilizable: x,y = esquina inferior izquierda.
function edificio(x, y, w, pisos, hp, o = {}) {
  let s = '';
  for (let i = 0; i < pisos; i++) {
    const yy = y - (i + 1) * hp;
    s += `<rect x="${x}" y="${yy}" width="${w}" height="${hp}" fill="${o.fondo || '#f1f5f9'}" stroke="${o.borde || H}" stroke-width="2"/>`;
    const nv = Math.max(2, Math.round(w / 38));
    for (let k = 0; k < nv; k++) { const vx = x + (k + 0.5) * w / nv - 9; s += `<rect x="${vx}" y="${yy + hp * 0.25}" width="18" height="${hp * 0.38}" fill="#bfdbfe" stroke="${H}" stroke-width="1"/>`; }
    s += `<rect x="${x - 4}" y="${yy - 5}" width="${w + 8}" height="7" fill="${o.losa || '#94a3b8'}"/>`;
  }
  return s;
}

const D = {
  'sismo.portada': () => svg(560, 360, `
    <defs><linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fde7c8"/><stop offset="1" stop-color="#fbf8f1"/></linearGradient></defs>
    <rect width="560" height="360" fill="url(#cielo)" rx="18"/>
    <path d="M0,250 L70,170 L120,205 L190,120 L250,190 L300,150 L360,215 L420,160 L480,210 L560,175 L560,280 L0,280 Z" fill="#d6c3a5"/>
    <path d="M190,120 L172,140 L182,138 L176,152 L196,132 L186,134 Z M420,160 L408,175 L417,173 Z" fill="#fff"/>
    ${[0, 1, 2].map(i => `<path d="M${40 + i * 0},${300 + i * 14} q 30 -12 60 0 t 60 0 t 60 0 t 60 0 t 60 0 t 60 0 t 60 0 t 60 0 t 60 0" fill="none" stroke="${TE}" stroke-width="${3 - i * 0.8}" opacity="${1 - i * 0.28}"/>`).join('')}
    <rect x="0" y="282" width="560" height="78" fill="#a8876a" opacity=".35"/>
    <g transform="translate(150,0)">${edificio(40, 282, 120, 3, 46, { fondo: '#fff' })}
      ${[0, 1, 2].map(i => flecha(185, 258 - i * 46, 228 + i * 10, 258 - i * 46, TE, 3)).join('')}</g>
    <g transform="translate(400,190)"><path d="M0,40 q0,-38 40,-38 q40,0 40,38 z" fill="${AM}"/><rect x="-6" y="38" width="92" height="10" rx="4" fill="#d97706"/><rect x="34" y="-2" width="12" height="10" rx="3" fill="#d97706"/></g>
    <circle cx="80" cy="70" r="26" fill="#fbbf24" opacity=".85"/>`),

  'sismo.placas': () => svg(640, 300, `
    <rect width="640" height="300" fill="#eff6ff" rx="10"/>
    <rect x="0" y="70" width="210" height="40" fill="#93c5fd"/>${txt(18, 95, 'Océano Pacífico', { c: '#1e3a8a', fs: 12, fw: 600 })}
    <path d="M0,110 L210,110 L420,250 L420,290 L380,290 L190,150 L0,150 Z" fill="#a8a29e"/>
    ${txt(30, 136, 'Placa de Nazca', { c: '#fff', fw: 700 })}
    ${flecha(150, 131, 195, 131, '#fff', 2.5)}
    <path d="M210,110 L250,98 L300,40 L340,70 L370,30 L410,75 L460,68 L640,90 L640,290 L420,290 L420,250 Z" fill="#d6c3a5"/>
    <path d="M300,40 L290,52 L298,51 Z M370,30 L360,44 L368,42 Z" fill="#fff"/>
    ${txt(470, 200, 'Placa Sudamericana', { fw: 700 })}
    ${txt(340, 22, 'Cordillera de los Andes', { fs: 11.5, c: H, a: 'middle' })}
    <g transform="translate(520,82)"><path d="M0,0 l0,-22" stroke="${RO}" stroke-width="2"/><circle cx="0" cy="-26" r="6" fill="${RO}"/>${txt(10, -22, 'Mendoza', { fs: 12, fw: 700, c: RO })}</g>
    <circle cx="290" cy="168" r="9" fill="${AM}" stroke="${TE}" stroke-width="2.5"/>
    ${[18, 30, 44].map(r => `<circle cx="290" cy="168" r="${r}" fill="none" stroke="${TE}" stroke-width="1.6" stroke-dasharray="4 4" opacity=".8"/>`).join('')}
    <line x1="290" y1="160" x2="290" y2="62" stroke="${T}" stroke-width="1.5" stroke-dasharray="5 4"/>
    <path d="M282,64 l8,-14 l8,14 z" fill="${RO}"/>
    ${txt(305, 60, 'Epicentro', { fw: 700, fs: 12 })}${txt(222, 214, 'Hipocentro (foco)', { fw: 700, fs: 12 })}
    ${txt(560, 280, 'sin escala', { fs: 10, c: H, it: true })}`),

  'sismo.ondas': () => {
    const fila = (y, titulo, sub, cuerpo) => `<rect x="0" y="${y}" width="640" height="88" fill="${y % 2 ? '#fff' : '#f8fafc'}"/>${txt(14, y + 34, titulo, { fw: 800, fs: 14 })}${txt(14, y + 54, sub, { fs: 11.5, c: H })}${cuerpo}`;
    let p = ''; for (let i = 0; i < 26; i++) { const d = Math.sin(i / 2.2) * 6; p += `<line x1="${250 + i * 14 + d}" y1="${18}" x2="${250 + i * 14 + d}" y2="${70}" stroke="${AZ}" stroke-width="${2 + Math.cos(i / 2.2) * 1.2}"/>`; }
    const s = `<path d="M250,44 ${Array.from({ length: 13 }, (_, i) => `q 14 ${i % 2 ? 26 : -26} 28 0`).join(' ')}" fill="none" stroke="${VE}" stroke-width="3"/>`;
    const r = `<path d="M250,30 ${Array.from({ length: 9 }, (_, i) => `q 20 ${i % 2 ? 22 : -22} 40 0`).join(' ')}" fill="none" stroke="${TE}" stroke-width="3"/>${[0, 1, 2, 3].map(i => `<ellipse cx="${270 + i * 80}" cy="${38 + (i % 2 ? 10 : -6)}" rx="9" ry="6" fill="none" stroke="${TE}" stroke-width="1.8"/>`).join('')}<rect x="250" y="56" width="365" height="18" fill="#d6c3a5" opacity=".6"/>`;
    return svg(640, 264, `
      ${fila(0, 'Ondas P (primarias)', 'Comprimen y estiran. Las más rápidas.', `<g>${p}</g>${flecha(560, 80, 620, 80, AZ, 2)}`)}
      ${fila(88, 'Ondas S (secundarias)', 'Sacuden de lado. Llegan después.', `<g transform="translate(0,88)">${s}${flecha(560, 80, 620, 80, VE, 2)}</g>`)}
      ${fila(176, 'Ondas superficiales', 'Love y Rayleigh: las más dañinas.', `<g transform="translate(0,176)">${r}</g>`)}`);
  },

  linea_tiempo: (datos) => {
    const n = datos.length, alto = 92 * n + 10;
    return svg(640, alto, `<line x1="92" y1="18" x2="92" y2="${alto - 18}" stroke="#d6c3a5" stroke-width="4"/>` + datos.map((d, i) => {
      const y = 22 + i * 92, c = [RO, TE, AZ, AM, RO][i % 5];
      const palabras = esc(d[2]).split(' '), lineas = []; let l = '';
      palabras.forEach(w => { if ((l + ' ' + w).length > 74) { lineas.push(l); l = w; } else l = l ? l + ' ' + w : w; }); lineas.push(l);
      return `<circle cx="92" cy="${y + 12}" r="11" fill="${c}"/><text x="72" y="${y + 17}" font-size="15" font-weight="800" text-anchor="end" fill="${c}">${d[0]}</text>
        <text x="116" y="${y + 17}" font-size="14" font-weight="800" fill="${T}">${esc(d[1])}</text>
        ${lineas.map((t, k) => `<text x="116" y="${y + 37 + k * 17}" font-size="12.5" fill="#374151">${t}</text>`).join('')}`;
    }).join(''));
  },

  'sismo.desempeno': () => {
    const caja = (x, titulo, sub, c, cuerpo) => `<rect x="${x}" y="0" width="200" height="250" rx="14" fill="#fff" stroke="${c}" stroke-width="2"/><rect x="${x}" y="0" width="200" height="40" rx="14" fill="${c}"/><rect x="${x}" y="26" width="200" height="14" fill="${c}"/>${txt(x + 100, 26, titulo, { a: 'middle', c: '#fff', fw: 800, fs: 14 })}${cuerpo}${txt(x + 100, 222, sub[0], { a: 'middle', fs: 12, fw: 700 })}${txt(x + 100, 239, sub[1], { a: 'middle', fs: 11.5, c: H })}`;
    const fis = (x, y) => `<path d="M${x},${y} l6,8 l-4,6 l7,9" fill="none" stroke="${RO}" stroke-width="1.8"/>`;
    return svg(640, 252, `
      ${caja(0, 'Sismo leve', ['Sin daños', 'frecuente'], VE, edificio(45, 190, 110, 3, 42))}
      ${caja(220, 'Sismo moderado', ['Daños reparables', 'en tabiques y terminaciones'], AM, edificio(265, 190, 110, 3, 42) + fis(290, 70) + fis(340, 112) + fis(300, 150))}
      ${caja(440, 'Sismo severo', ['Daño importante', 'pero SIN colapso'], RO, `<g transform="rotate(-4 540 190)">${edificio(485, 190, 110, 3, 42)}</g>` + fis(500, 72) + fis(560, 100) + fis(520, 140) + fis(575, 158))}`);
  },

  curva_fragil_ductil: () => svg(640, 280, `
    <rect width="640" height="280" fill="#fff"/>
    ${flecha(70, 240, 610, 240)}${flecha(70, 240, 70, 20)}
    ${txt(600, 264, 'Desplazamiento', { a: 'end', fs: 12, fw: 700 })}${txt(20, 30, 'Fuerza', { fs: 12, fw: 700 })}
    <path d="M70,240 L220,70" stroke="${RO}" stroke-width="4" fill="none"/><path d="M212,64 l16,12 M222,58 l10,20" stroke="${RO}" stroke-width="3"/>
    ${txt(110, 44, 'Frágil: se rompe de golpe', { c: RO, fw: 800, fs: 13 })}
    <path d="M70,240 L190,110 C230,95 300,92 380,96 C440,99 500,104 560,112" stroke="${VE}" stroke-width="4" fill="none"/>
    <path d="M70,240 L190,110 C230,95 300,92 380,96 C440,99 500,104 560,112 L560,240 Z" fill="${VE}" opacity=".12"/>
    <circle cx="560" cy="112" r="6" fill="${VE}"/>${txt(380, 140, 'Dúctil: fluye, se deforma y avisa', { c: VE, fw: 800, fs: 13, a: 'middle' })}
    ${txt(380, 200, 'energía absorbida', { c: VE, fs: 12, a: 'middle', it: true })}
    <line x1="190" y1="110" x2="190" y2="240" stroke="${H}" stroke-dasharray="4 4"/>${txt(190, 256, 'fluencia', { fs: 11, c: H, a: 'middle' })}`),

  'sismo.estribos': () => svg(640, 260, `
    <rect width="640" height="260" fill="#fff"/>
    <rect x="70" y="10" width="90" height="240" fill="#e5e7eb" stroke="${H}" stroke-width="2"/>
    ${[22, 36, 50, 64, 78, 120, 162, 196, 210, 224, 238].map(y => `<rect x="80" y="${y}" width="70" height="5" rx="2" fill="${TE}"/>`).join('')}
    <line x1="92" y1="12" x2="92" y2="248" stroke="${T}" stroke-width="4"/><line x1="138" y1="12" x2="138" y2="248" stroke="${T}" stroke-width="4"/>
    <path d="M175,14 l8,0 l0,70 l-8,0" fill="none" stroke="${AZ}" stroke-width="2"/>${txt(190, 54, 'zona crítica:', { fs: 12, fw: 700, c: AZ })}${txt(190, 70, 'estribos juntos', { fs: 12, c: AZ })}
    <path d="M175,112 l8,0 l0,70 l-8,0" fill="none" stroke="${H}" stroke-width="2"/>${txt(190, 152, 'zona central:', { fs: 12, fw: 700, c: H })}${txt(190, 168, 'más separados', { fs: 12, c: H })}
    <g transform="translate(400,40)">
      <rect x="0" y="0" width="150" height="150" fill="#e5e7eb" stroke="${H}" stroke-width="2"/>
      <rect x="18" y="18" width="114" height="114" rx="8" fill="none" stroke="${TE}" stroke-width="5"/>
      ${[[26, 26], [124, 26], [26, 124], [124, 124]].map(([a, b]) => `<circle cx="${a}" cy="${b}" r="8" fill="${T}"/>`).join('')}
      <path d="M118,22 L132,22 L104,52" fill="none" stroke="${TE}" stroke-width="5" stroke-linecap="round"/>
      <path d="M128,32 L98,58" fill="none" stroke="${TE}" stroke-width="5" stroke-linecap="round"/>
      ${txt(75, 172, 'Corte: estribo cerrado', { a: 'middle', fs: 12, fw: 700 })}${txt(75, 190, 'con ganchos a 135° hacia adentro', { a: 'middle', fs: 11.5, c: H })}
    </g>`),

  'sismo.plantas': () => {
    const pl = (x, y, path, ok, nombre) => `<g transform="translate(${x},${y})"><path d="${path}" fill="${ok ? '#dcfce7' : '#fee2e2'}" stroke="${ok ? VE : RO}" stroke-width="2.5"/>${txt(50, 128, nombre, { a: 'middle', fs: 12, fw: 700 })}<circle cx="92" cy="8" r="11" fill="${ok ? VE : RO}"/>${txt(92, 13, ok ? '✓' : '✗', { a: 'middle', c: '#fff', fw: 800, fs: 13 })}</g>`;
    return svg(640, 300, `
      ${pl(10, 10, 'M10,20 h80 v80 h-80 z', true, 'Cuadrada')}
      ${pl(135, 10, 'M0,30 h100 v60 h-100 z', true, 'Rectangular')}
      ${pl(260, 10, 'M10,10 h30 v60 h50 v30 h-80 z', false, 'En L')}
      ${pl(385, 10, 'M0,10 h100 v30 h-35 v60 h-30 v-60 h-35 z', false, 'En T')}
      ${pl(510, 10, 'M5,10 h25 v60 h40 v-60 h25 v90 h-90 z', false, 'En U')}
      <rect x="0" y="160" width="640" height="140" rx="12" fill="#f8fafc"/>
      ${txt(20, 186, 'La solución: dividir con una junta sísmica', { fw: 800, fs: 14 })}
      <g transform="translate(60,200)"><path d="M0,0 h40 v60 h70 v30 h-110 z" fill="#fee2e2" stroke="${RO}" stroke-width="2.5"/></g>
      ${flecha(210, 245, 280, 245, T, 3)}
      <g transform="translate(320,200)"><path d="M0,0 h40 v90 h-40 z" fill="#dcfce7" stroke="${VE}" stroke-width="2.5"/><path d="M48,60 h70 v30 h-70 z" fill="#dcfce7" stroke="${VE}" stroke-width="2.5"/>
      <line x1="44" y1="50" x2="44" y2="96" stroke="${AZ}" stroke-width="2" stroke-dasharray="4 3"/>${txt(132, 70, 'junta', { c: AZ, fw: 700, fs: 12 })}${txt(132, 86, 'de lado a lado', { c: AZ, fs: 11.5 })}</g>`);
  },

  'sismo.altura': () => {
    const etq = (x, a, b, c) => `${txt(x, 248, a, { a: 'middle', fw: 800, fs: 13, c })}${txt(x, 265, b, { a: 'middle', fs: 11.5, c: H })}`;
    const blando = `<g>${[1, 2].map(i => `<rect x="40" y="${200 - 48 - i * 44}" width="140" height="44" fill="#f1f5f9" stroke="${H}" stroke-width="2"/><rect x="60" y="${200 - 36 - i * 44}" width="100" height="22" fill="#e2e8f0"/>`).join('')}
      <rect x="36" y="${200 - 48 - 2 * 44 - 6}" width="148" height="6" fill="#94a3b8"/>
      ${[40, 106, 172].map(x => `<rect x="${x}" y="152" width="8" height="48" fill="${RO}"/>`).join('')}<rect x="36" y="148" width="148" height="6" fill="#94a3b8"/>
      ${flecha(196, 176, 230, 176, RO, 2.5)}<line x1="20" y1="200" x2="200" y2="200" stroke="${T}" stroke-width="3"/></g>`;
    const corta = `<g transform="translate(220,0)"><rect x="40" y="60" width="150" height="140" fill="#f8fafc" stroke="${H}" stroke-width="2"/>
      <rect x="40" y="60" width="14" height="140" fill="#94a3b8"/><rect x="176" y="60" width="14" height="140" fill="#94a3b8"/>
      <rect x="54" y="130" width="122" height="70" fill="#d6c3a5" stroke="${H}"/><rect x="54" y="70" width="122" height="56" fill="#bfdbfe"/>
      <rect x="176" y="66" width="14" height="64" fill="${RO}"/><path d="M186,80 l-10,12 l10,10 l-10,12" fill="none" stroke="#fff" stroke-width="2"/>
      ${txt(170, 150, 'altura', { fs: 11, c: RO, a: 'end', fw: 700 })}${txt(170, 164, 'libre corta', { fs: 11, c: RO, a: 'end', fw: 700 })}<line x1="20" y1="200" x2="230" y2="200" stroke="${T}" stroke-width="3"/></g>`;
    const masa = `<g transform="translate(450,0)">${edificio(20, 200, 140, 3, 44)}<rect x="104" y="40" width="50" height="34" rx="4" fill="${AZ}"/>${txt(129, 62, 'tanque', { a: 'middle', c: '#fff', fw: 700, fs: 11 })}
      <path d="M150,30 a 22 22 0 0 1 22 22" fill="none" stroke="${RO}" stroke-width="2.5"/><path d="M172,52 l-6,-8 l9,1 z" fill="${RO}"/><line x1="0" y1="200" x2="180" y2="200" stroke="${T}" stroke-width="3"/></g>`;
    return svg(640, 272, blando + corta + masa + etq(110, 'Piso blando', 'planta baja abierta', RO) + etq(335, 'Columna corta', 'antepecho rígido', RO) + etq(540, 'Masa en altura', 'riesgo de vuelco', RO));
  },

  'sismo.modelo': () => svg(640, 300, `
    <rect width="640" height="300" fill="#fff"/>
    <rect x="0" y="250" width="640" height="50" fill="#d6c3a5" opacity=".5"/>
    ${[150, 280].map(x => `<rect x="${x}" y="70" width="14" height="180" fill="#94a3b8"/>`).join('')}
    <rect x="140" y="155" width="160" height="12" fill="${H}"/><rect x="132" y="62" width="176" height="10" fill="#cbd5e1"/>
    <circle cx="222" cy="161" r="18" fill="${AZ}"/>${txt(222, 166, 'W₁', { a: 'middle', c: '#fff', fw: 800 })}
    <circle cx="222" cy="67" r="14" fill="${AZ}" opacity=".75"/>${txt(222, 72, 'W₂', { a: 'middle', c: '#fff', fw: 800, fs: 12 })}
    ${flecha(320, 161, 420, 161, TE, 4)}${txt(430, 166, 'F₁', { fw: 800, c: TE, fs: 16 })}
    ${flecha(320, 67, 400, 67, TE, 4)}${txt(410, 72, 'F₂', { fw: 800, c: TE, fs: 16 })}
    ${flecha(300, 268, 160, 268, RO, 3)}${txt(232, 290, 'V = corte en la base', { a: 'middle', fw: 700, c: RO, fs: 12 })}
    <line x1="100" y1="250" x2="100" y2="161" stroke="${T}" stroke-width="1.5"/><path d="M95,161 h10 M95,250 h10" stroke="${T}"/>${txt(92, 210, 'h₁', { a: 'end', fw: 700 })}
    <line x1="60" y1="250" x2="60" y2="67" stroke="${T}" stroke-width="1.5"/><path d="M55,67 h10 M55,250 h10" stroke="${T}"/>${txt(52, 160, 'h₂', { a: 'end', fw: 700 })}
    <path d="M470,240 q 15 -12 30 0 t 30 0 t 30 0 t 30 0" fill="none" stroke="${TE}" stroke-width="2.5"/>${txt(530, 226, 'movimiento del suelo', { a: 'middle', fs: 11.5, c: H })}`),

  'sismo.cm_cr': () => svg(640, 300, `
    <rect width="640" height="300" fill="#fff"/>
    <rect x="120" y="40" width="400" height="220" fill="#f8fafc" stroke="${H}" stroke-width="1.5"/>
    <rect x="110" y="40" width="20" height="220" fill="${T}"/>${txt(120, 30, 'A · K = 3', { a: 'middle', fw: 800 })}
    <rect x="514" y="40" width="12" height="220" fill="${H}"/>${txt(520, 30, 'B · K = 1', { a: 'middle', fw: 800 })}
    <circle cx="320" cy="150" r="11" fill="${AZ}"/>${txt(338, 146, 'CM', { fw: 800, c: AZ })}${txt(338, 162, 'x = 5 m', { fs: 11.5, c: AZ })}
    <path d="M220,139 l11,11 l-11,11 l-11,-11 z" fill="${TE}"/>${txt(220, 182, 'CR', { a: 'middle', fw: 800, c: TE })}${txt(220, 198, 'x = 2,5 m', { a: 'middle', fs: 11.5, c: TE })}
    <line x1="220" y1="120" x2="320" y2="120" stroke="${T}" stroke-width="1.5"/><path d="M220,114 v12 M320,114 v12" stroke="${T}" stroke-width="1.5"/>${txt(270, 112, 'e = 2,5 m', { a: 'middle', fw: 800 })}
    ${flecha(320, 240, 320, 160, RO, 3)}${txt(332, 236, 'F (sismo en y)', { fs: 12, fw: 700, c: RO })}
    <path d="M400,90 a 50 50 0 0 1 40 60" fill="none" stroke="${RO}" stroke-width="2.5" stroke-dasharray="6 4"/><path d="M440,150 l-9,-7 l11,-3 z" fill="${RO}"/>${txt(452, 120, 'giro', { fs: 12, c: RO, fw: 700 })}
    <line x1="120" y1="280" x2="520" y2="280" stroke="${T}"/><path d="M120,274 v12 M520,274 v12" stroke="${T}"/>${txt(320, 296, '10 m', { a: 'middle', fs: 12 })}
    ${flecha(40, 270, 40, 220, H, 2)}${txt(40, 212, 'y', { a: 'middle', c: H, fw: 700 })}${flecha(40, 270, 90, 270, H, 2)}${txt(98, 274, 'x', { c: H, fw: 700 })}`),

  'sismo.mesa': () => {
    const port = (x, diag) => `<g>${[0, 1].map(i => `<rect x="${x}" y="${150 - (i + 1) * 60}" width="4" height="60" fill="#a16207"/><rect x="${x + 96}" y="${150 - (i + 1) * 60}" width="4" height="60" fill="#a16207"/><rect x="${x - 2}" y="${150 - (i + 1) * 60}" width="104" height="5" fill="#a16207"/>${diag ? `<line x1="${x + 2}" y1="${150 - i * 60}" x2="${x + 98}" y2="${150 - (i + 1) * 60 + 4}" stroke="${AZ}" stroke-width="3"/><line x1="${x + 98}" y1="${150 - i * 60}" x2="${x + 2}" y2="${150 - (i + 1) * 60 + 4}" stroke="${AZ}" stroke-width="3"/>` : ''}<circle cx="${x + 50}" cy="${150 - (i + 1) * 60 + 2}" r="9" fill="${TE}"/>`).join('')}</g>`;
    return svg(640, 280, `<rect width="640" height="280" fill="#fff"/>
      <rect x="40" y="200" width="500" height="16" rx="3" fill="#d6c3a5" stroke="${H}"/>${[90, 210, 370, 490].map(x => `<circle cx="${x}" cy="228" r="12" fill="#bef264" stroke="#65a30d" stroke-width="2"/>`).join('')}
      <rect x="20" y="240" width="560" height="16" rx="3" fill="#a8a29e"/>
      <g transform="translate(0,50)">${port(110, false)}${port(360, true)}</g>
      
      ${flecha(540, 190, 600, 190, TE, 2.5)}${txt(600, 182, 'tirar y soltar', { a: 'end', fs: 11.5, c: TE, fw: 700 })}
      ${txt(160, 30, 'Sin arriostrar', { a: 'middle', fw: 800, c: RO })}${txt(410, 30, 'Con cruz de San Andrés', { a: 'middle', fw: 800, c: VE })}
      ${txt(160, 46, 'se desplaza mucho', { a: 'middle', fs: 11.5, c: H })}${txt(410, 46, 'se desplaza poco', { a: 'middle', fs: 11.5, c: H })}
      ${txt(60, 274, 'base fija', { fs: 11, c: H })}${txt(285, 196, 'base móvil', { a: 'middle', fs: 11, c: H })}`);
  },

  'esquema.edificio': (clave) => {
    const et = ['Columna', 'Viga', 'Losa de entrepiso', 'Cubierta liviana', 'Tabique / muro de cerramiento', 'Fundación (zapata)'];
    const n = (x, y, k) => `<circle cx="${x}" cy="${y}" r="12" fill="#7c3aed"/>${txt(x, y + 5, k, { a: 'middle', c: '#fff', fw: 800, fs: 13 })}`;
    return { etiquetas: et, svg: svg(420, 280, `
      <rect width="420" height="280" fill="#fff"/><rect x="0" y="236" width="420" height="44" fill="#d6c3a5" opacity=".5"/>
      <path d="M50,60 L210,22 L370,60" fill="none" stroke="${H}" stroke-width="6"/>
      <rect x="70" y="140" width="280" height="12" fill="${H}"/><rect x="70" y="128" width="280" height="12" fill="#cbd5e1"/>
      ${[70, 200, 336].map(x => `<rect x="${x}" y="60" width="14" height="190" fill="#94a3b8"/>`).join('')}
      <rect x="84" y="160" width="116" height="76" fill="#e7d3bd" stroke="${H}"/>
      ${[70, 200, 336].map(x => `<rect x="${x - 14}" y="250" width="42" height="16" fill="${H}"/>`).join('')}
      ${n(56, 200, 1)}${n(270, 164, 2)}${n(280, 116, 3)}${n(210, 14, 4)}${n(140, 198, 5)}${n(42, 268, 6)}`) };
  },

  icono: (k) => {
    const c = { rigidez: AZ, resistencia: TE, ductilidad: VE, deformacion: '#7c3aed' }[k] || T;
    const cuerpo = {
      rigidez: `<rect x="14" y="10" width="20" height="36" fill="${c}"/><rect x="8" y="46" width="32" height="6" fill="${H}"/>`,
      resistencia: `<path d="M14,18 h20 l6,28 h-32 z" fill="${c}"/><rect x="20" y="8" width="8" height="10" fill="${c}"/>${txt(24, 40, 'kN', { a: 'middle', c: '#fff', fs: 9, fw: 800 })}`,
      ductilidad: `<path d="M10,46 C10,20 38,30 38,8" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round"/>`,
      deformacion: `<rect x="8" y="22" width="32" height="20" fill="none" stroke="${H}" stroke-dasharray="3 2"/><path d="M14,42 L8,22 L34,22 L40,42 Z" fill="${c}" opacity=".85"/>`,
    }[k] || '';
    return svg(48, 56, cuerpo);
  },
};


  // Esquemas para rotular (ejercicio «esquema»): el dibujo y las etiquetas de la clave.
  const ESQ_INF = {
    placa:    { titulo: 'Placa madre', etiquetas: ['Zócalo del procesador', 'Ranuras de memoria RAM', 'Ranura PCI Express', 'Pila de la BIOS (CMOS)', 'Chipset', 'Conector de alimentación ATX'] },
    gabinete: { titulo: 'Gabinete de la PC', etiquetas: ['Fuente de alimentación', 'Placa madre', 'Placa de video', 'Disco / SSD', 'Ventilador (cooler)', 'Memoria RAM'] },
    robot:    { titulo: 'Robot de competencia', etiquetas: ['Sensor de distancia', 'Controlador (placa)', 'Motor', 'Rueda', 'Batería', 'Interruptor'] },
  };
  function esquema(k) {
    if (k === 'edificio') { const e = D['esquema.edificio'](); return { titulo: 'Edificio', etiquetas: e.etiquetas, svg: e.svg }; }
    const q = ESQ_INF[k] || ESQ_INF.placa;
    return { titulo: q.titulo, etiquetas: q.etiquetas, svg: ILUS ? ILUS.esquema(ESQ_INF[k] ? k : 'placa', '#7c3aed') : '' };
  }
  const ESQUEMAS = ['edificio', 'placa', 'gabinete', 'robot'];

  // Catálogo que se muestra en el editor («Dibujo del banco») y que recibe la IA.
  const CATALOGO = [
    { id: 'linea_tiempo', nombre: 'Línea de tiempo', sector: 'General', datos: true },
    { id: 'curva_fragil_ductil', nombre: 'Curva frágil / dúctil', sector: 'General' },
    { id: 'sismo.portada', nombre: 'Edificio y sismo', sector: 'Construcciones' },
    { id: 'sismo.placas', nombre: 'Placas tectónicas', sector: 'Construcciones' },
    { id: 'sismo.ondas', nombre: 'Ondas sísmicas', sector: 'Construcciones' },
    { id: 'sismo.desempeno', nombre: 'Niveles de desempeño', sector: 'Construcciones' },
    { id: 'sismo.estribos', nombre: 'Estribos', sector: 'Construcciones' },
    { id: 'sismo.plantas', nombre: 'Plantas regulares e irregulares', sector: 'Construcciones' },
    { id: 'sismo.altura', nombre: 'Irregularidades en altura', sector: 'Construcciones' },
    { id: 'sismo.modelo', nombre: 'Modelo de fuerzas', sector: 'Construcciones' },
    { id: 'sismo.cm_cr', nombre: 'Centro de masas y de rigidez', sector: 'Construcciones' },
    { id: 'sismo.mesa', nombre: 'Mesa vibradora', sector: 'Construcciones' },
    { id: 'ilus.robot', nombre: 'Robot', sector: 'Informática' },
    { id: 'ilus.laptop', nombre: 'Computadora', sector: 'Informática' },
    { id: 'ilus.trofeo', nombre: 'Trofeo', sector: 'General' },
  ];
  if (ILUS) {
    D['ilus.robot'] = () => ILUS.robot('#1d4ed8', '#f59e0b');
    D['ilus.laptop'] = () => ILUS.laptop('#1d4ed8');
    D['ilus.trofeo'] = () => ILUS.trofeo('#f59e0b');
  }
  const existe = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(D, id) && typeof D[id] === 'function' && !/^esquema\.|^icono$/.test(id);
  function dibujar(id, datos) {
    try { return existe(id) ? D[id](datos) : ''; } catch (e) { return ''; }
  }
  return { D, esc, dibujar, existe, esquema, ESQUEMAS, CATALOGO: CATALOGO.filter(c => existe(c.id)), icono: (k) => D.icono(k) };
});
