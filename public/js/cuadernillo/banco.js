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



  // ── Sector Electricidad (elec.*) ─────────────────────────────────────────────────────────────
  // Resistencia con el símbolo IEC (rectángulo), horizontal o vertical, con su nombre.
  const resH = (x, y, nombre, w = 50) => `<rect x="${x}" y="${y - 9}" width="${w}" height="18" fill="#fff" stroke="${T}" stroke-width="2.2"/>${nombre ? txt(x + w / 2, y - 15, nombre, { a: 'middle', fs: 12, fw: 700 }) : ''}`;
  const resV = (x, y, nombre, h = 50) => `<rect x="${x - 9}" y="${y}" width="18" height="${h}" fill="#fff" stroke="${T}" stroke-width="2.2"/>${nombre ? txt(x + 15, y + h / 2 + 4, nombre, { fs: 12, fw: 700 }) : ''}`;
  const pilaV = (x, y, etq) => `<line x1="${x - 16}" y1="${y}" x2="${x + 16}" y2="${y}" stroke="${T}" stroke-width="2.5"/><line x1="${x - 8}" y1="${y + 9}" x2="${x + 8}" y2="${y + 9}" stroke="${T}" stroke-width="5"/>${txt(x - 22, y + 2, '+', { a: 'end', fs: 14, fw: 800, c: RO })}${etq ? txt(x - 22, y + 24, etq, { a: 'end', fs: 12.5, fw: 700 }) : ''}`;
  const nodo = (x, y) => `<circle cx="${x}" cy="${y}" r="4" fill="${T}"/>`;
  const linea = (pts, c = T) => `<polyline points="${pts}" fill="none" stroke="${c}" stroke-width="2.2"/>`;
  const instr = (x, y, letra, c) => `<circle cx="${x}" cy="${y}" r="15" fill="#fff" stroke="${c}" stroke-width="2.4"/>${txt(x, y + 5, letra, { a: 'middle', fs: 14, fw: 800, c })}`;

  Object.assign(D, {
    'elec.portada': () => svg(560, 360, `
      <defs><linearGradient id="ecielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dbeafe"/><stop offset="1" stop-color="#fbf8f1"/></linearGradient></defs>
      <rect width="560" height="360" fill="url(#ecielo)" rx="18"/>
      <path d="M300,40 L262,150 L298,150 L270,250 L352,118 L314,118 L344,40 Z" fill="${AM}" stroke="#b45309" stroke-width="3"/>
      <g transform="translate(60,120)"><rect x="0" y="30" width="70" height="120" rx="10" fill="#1f2937"/><rect x="22" y="18" width="26" height="14" rx="3" fill="#475569"/><rect x="8" y="44" width="54" height="40" rx="4" fill="${VE}"/>${txt(35, 70, '9 V', { a: 'middle', c: '#fff', fw: 800, fs: 16 })}${txt(35, 120, '+  −', { a: 'middle', c: '#cbd5e1', fw: 800, fs: 16 })}</g>
      ${linea('130,180 210,180 210,300 420,300 420,230', RO)}${linea('130,250 160,250 160,330 470,330 470,230', T)}
      <g transform="translate(445,140)"><circle cx="0" cy="40" r="42" fill="#fef9c3" stroke="${AM}" stroke-width="3"/><path d="M-12,60 q12,-40 24,0" fill="none" stroke="#b45309" stroke-width="3"/><rect x="-16" y="80" width="32" height="14" fill="#94a3b8"/>
      ${[0, 1, 2, 3, 4, 5, 6, 7].map(i => { const a = i * Math.PI / 4; return `<line x1="${Math.cos(a) * 52}" y1="${40 + Math.sin(a) * 52}" x2="${Math.cos(a) * 66}" y2="${40 + Math.sin(a) * 66}" stroke="${AM}" stroke-width="3"/>`; }).join('')}</g>
      ${[0, 1, 2].map(i => `<circle cx="${250 + i * 60}" cy="300" r="6" fill="${AZ}"/>`).join('')}${flecha(260, 316, 310, 316, AZ, 2)}${txt(285, 350, 'electrones en movimiento', { a: 'middle', fs: 12, c: AZ, fw: 700 })}`),

    'elec.atomo': () => svg(640, 260, `
      <rect width="640" height="260" fill="#fff"/>
      <g transform="translate(150,125)">
        <ellipse rx="110" ry="40" fill="none" stroke="#cbd5e1" stroke-width="2"/><ellipse rx="110" ry="40" fill="none" stroke="#cbd5e1" stroke-width="2" transform="rotate(60)"/><ellipse rx="110" ry="40" fill="none" stroke="#cbd5e1" stroke-width="2" transform="rotate(-60)"/>
        ${[[-8, -6, RO], [8, -6, H], [0, 7, RO], [-10, 9, H], [10, 9, RO], [0, -14, H]].map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="9" fill="${c}"/>`).join('')}
        ${[[110, 0], [-55, 95], [-55, -95]].map(([x, y]) => `<circle cx="${x}" cy="${y * 0.4 / 0.95 * 0.95}" r="7" fill="${AZ}"/>`).join('')}
</g>${txt(150, 18, 'Átomo: núcleo y electrones', { a: 'middle', fs: 12.5, fw: 700 })}
      <g transform="translate(330,20)">
        <rect x="0" y="0" width="290" height="100" rx="12" fill="#eff6ff" stroke="#93c5fd"/>${txt(14, 24, 'Conductor (cobre)', { fw: 800, c: AZ })}${txt(14, 44, 'electrones libres que se mueven fácil', { fs: 12, c: H })}
        ${[0, 1, 2, 3, 4, 5].map(i => `<circle cx="${30 + i * 44}" cy="72" r="11" fill="#fdba74" stroke="${TE}"/>`).join('')}${[0, 1, 2, 3, 4].map(i => `<circle cx="${52 + i * 44}" cy="${66 + (i % 2) * 12}" r="5" fill="${AZ}"/>`).join('')}
        <rect x="0" y="130" width="290" height="100" rx="12" fill="#f8fafc" stroke="#cbd5e1"/>${txt(14, 154, 'Aislante (plástico, goma)', { fw: 800 })}${txt(14, 174, 'electrones atados a sus átomos', { fs: 12, c: H })}
        ${[0, 1, 2, 3, 4, 5].map(i => `<circle cx="${30 + i * 44}" cy="202" r="11" fill="#e2e8f0" stroke="${H}"/><circle cx="${30 + i * 44 + 11}" cy="194" r="4" fill="${AZ}"/>`).join('')}</g>
      ${txt(20, 250, '● protón (+)', { fs: 11.5, c: RO, fw: 700 })}${txt(110, 250, '● neutrón', { fs: 11.5, c: H, fw: 700 })}${txt(190, 250, '● electrón (−)', { fs: 11.5, c: AZ, fw: 700 })}`),

    'elec.cargas': () => {
      const bola = (x, y, s, c) => `<circle cx="${x}" cy="${y}" r="20" fill="${c}"/>${txt(x, y + 7, s, { a: 'middle', c: '#fff', fw: 900, fs: 22 })}`;
      return svg(640, 230, `<rect width="640" height="230" fill="#fff"/>
        ${txt(20, 30, 'Cargas iguales se repelen', { fw: 800 })}
        ${bola(90, 80, '+', RO)}${bola(220, 80, '+', RO)}${flecha(66, 80, 24, 80, T, 2.5)}${flecha(244, 80, 286, 80, T, 2.5)}
        ${bola(90, 160, '−', AZ)}${bola(220, 160, '−', AZ)}${flecha(66, 160, 24, 160, T, 2.5)}${flecha(244, 160, 286, 160, T, 2.5)}
        ${txt(340, 30, 'Cargas distintas se atraen', { fw: 800 })}
        ${bola(380, 120, '+', RO)}${bola(560, 120, '−', AZ)}${flecha(404, 120, 450, 120, T, 2.5)}${flecha(536, 120, 490, 120, T, 2.5)}
        <line x1="380" y1="170" x2="560" y2="170" stroke="${H}" stroke-width="1.5"/><path d="M380,164 v12 M560,164 v12" stroke="${H}" stroke-width="1.5"/>${txt(470, 190, 'd (distancia)', { a: 'middle', fs: 12, c: H, fw: 700 })}
        ${txt(470, 218, 'Ley de Coulomb: F = k · q₁ · q₂ / d²', { a: 'middle', fs: 13, fw: 800, c: TE })}`);
    },

    'elec.circuito': () => svg(640, 270, `<rect width="640" height="270" fill="#fff"/>
      ${txt(150, 24, 'Cómo lo vemos', { a: 'middle', fw: 800 })}${txt(480, 24, 'Cómo lo dibujamos (esquema)', { a: 'middle', fw: 800 })}
      <g><rect x="30" y="150" width="50" height="80" rx="6" fill="${T}"/><rect x="45" y="142" width="20" height="10" fill="${H}"/>${txt(55, 200, '9 V', { a: 'middle', c: '#fff', fw: 800 })}
        ${linea('55,142 55,70 130,70', RO)}<path d="M130,70 L170,52" stroke="${T}" stroke-width="4"/><circle cx="130" cy="70" r="4" fill="${T}"/><circle cx="174" cy="70" r="4" fill="${T}"/>${txt(150, 40, 'interruptor', { a: 'middle', fs: 11.5, c: H })}
        ${linea('174,70 250,70 250,110', RO)}<circle cx="250" cy="130" r="22" fill="#fef9c3" stroke="${AM}" stroke-width="2.5"/><rect x="240" y="150" width="20" height="14" fill="${H}"/>${txt(282, 132, 'lámpara', { fs: 11.5, c: H })}
        ${linea('250,164 250,240 80,240 80,220', T)}${txt(160, 258, 'conductores (cables)', { a: 'middle', fs: 11.5, c: H })}</g>
      <line x1="320" y1="40" x2="320" y2="250" stroke="#e5e7eb" stroke-width="2"/>
      <g>${linea('400,150 400,70 460,70', T)}<path d="M460,70 L496,54" stroke="${T}" stroke-width="2.5"/>${nodo(460, 70)}${nodo(500, 70)}${linea('500,70 580,70 580,125', T)}
        <circle cx="580" cy="145" r="20" fill="#fff" stroke="${T}" stroke-width="2.2"/><path d="M566,131 L594,159 M594,131 L566,159" stroke="${T}" stroke-width="2"/>${linea('580,165 580,230 400,230 400,175', T)}
        ${pilaV(400, 160, 'E = 9 V')}${txt(478, 48, 'S', { a: 'middle', fs: 12, fw: 800 })}${txt(608, 150, 'L', { fs: 12, fw: 800 })}
        ${flecha(520, 230, 470, 230, RO, 2)}${txt(495, 250, 'I (sentido convencional)', { a: 'middle', fs: 11, c: RO, fw: 700 })}</g>`),

    'elec.simbolos': () => {
      const celda = (i, dib, nom) => { const x = (i % 4) * 160, y = Math.floor(i / 4) * 110; return `<g transform="translate(${x},${y})"><rect x="6" y="6" width="148" height="98" rx="10" fill="#f8fafc" stroke="#e2e8f0"/><g transform="translate(80,48)">${dib}</g>${txt(80, 94, nom, { a: 'middle', fs: 12, fw: 700 })}</g>`; };
      const L = (x1, y1, x2, y2, w = 2.2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${T}" stroke-width="${w}"/>`;
      return svg(640, 220, [
        celda(0, L(-50, 0, -6, 0) + L(-6, -14, -6, 14, 2.5) + L(4, -7, 4, 7, 5) + L(4, 0, 50, 0), 'Pila / batería'),
        celda(1, L(-55, 0, -25, 0) + `<rect x="-25" y="-9" width="50" height="18" fill="#fff" stroke="${T}" stroke-width="2.2"/>` + L(25, 0, 55, 0), 'Resistencia (IEC)'),
        celda(2, L(-55, 0, -30, 0) + `<polyline points="-30,0 -25,-10 -15,10 -5,-10 5,10 15,-10 25,10 30,0" fill="none" stroke="${T}" stroke-width="2.2"/>` + L(30, 0, 55, 0), 'Resistencia (ANSI)'),
        celda(3, L(-55, 0, -18, 0) + `<circle r="18" fill="#fff" stroke="${T}" stroke-width="2.2"/><path d="M-13,-13 L13,13 M13,-13 L-13,13" stroke="${T}" stroke-width="2"/>` + L(18, 0, 55, 0), 'Lámpara'),
        celda(4, L(-55, 0, -20, 0) + `<path d="M-20,0 L16,-16" stroke="${T}" stroke-width="2.4"/>` + nodo(-20, 0) + nodo(20, 0) + L(20, 0, 55, 0), 'Interruptor'),
        celda(5, L(-55, 0, -16, 0) + instr(0, 0, 'A', AZ) + L(16, 0, 55, 0), 'Amperímetro'),
        celda(6, L(-55, 0, -16, 0) + instr(0, 0, 'V', VE) + L(16, 0, 55, 0), 'Voltímetro'),
        celda(7, L(-55, 0, -22, 0) + `<rect x="-22" y="-8" width="44" height="16" fill="#fff" stroke="${T}" stroke-width="2.2"/>` + L(-22, 0, 22, 0, 1.5) + L(22, 0, 55, 0), 'Fusible'),
      ].join(''));
    },

    'elec.ohm': () => svg(640, 230, `<rect width="640" height="230" fill="#fff"/>
      <g transform="translate(40,10)"><path d="M110,10 L210,200 L10,200 Z" fill="#fff7ed" stroke="${TE}" stroke-width="3"/><line x1="58" y1="110" x2="162" y2="110" stroke="${TE}" stroke-width="2.5"/><line x1="110" y1="110" x2="110" y2="200" stroke="${TE}" stroke-width="2.5"/>
        ${txt(110, 90, 'V', { a: 'middle', fs: 34, fw: 900, c: TE })}${txt(68, 170, 'I', { a: 'middle', fs: 30, fw: 900, c: AZ })}${txt(152, 170, 'R', { a: 'middle', fs: 30, fw: 900, c: VE })}</g>
      <g transform="translate(300,30)">${[['V = I · R', 'tapá V: queda I por R'], ['I = V / R', 'tapá I: queda V sobre R'], ['R = V / I', 'tapá R: queda V sobre I']].map(([f, d], i) => `<rect x="0" y="${i * 62}" width="310" height="52" rx="10" fill="#f8fafc" stroke="#e2e8f0"/>${txt(18, i * 62 + 33, f, { fs: 20, fw: 800, c: TE })}${txt(150, i * 62 + 32, d, { fs: 12.5, c: H })}`).join('')}</g>`),

    'elec.multimetro': () => svg(640, 300, `<rect width="640" height="300" fill="#fff"/>
      <g transform="translate(20,20)"><rect x="0" y="0" width="150" height="250" rx="18" fill="${AM}"/><rect x="12" y="12" width="126" height="226" rx="12" fill="#1f2937"/>
        <rect x="24" y="26" width="102" height="44" rx="6" fill="#d9f99d"/>${txt(75, 58, '12.00', { a: 'middle', fs: 26, fw: 800, c: '#1f2937' })}
        <circle cx="75" cy="135" r="40" fill="#334155" stroke="#94a3b8" stroke-width="2"/><rect x="71" y="96" width="8" height="38" rx="3" fill="${AM}"/>
        ${[['V⎓', -60], ['V~', -20], ['A', 20], ['Ω', 60]].map(([t, a]) => { const r = (a - 90) * Math.PI / 180; return txt(75 + Math.cos(r) * 56, 140 + Math.sin(r) * 56, t, { a: 'middle', fs: 12, fw: 800, c: '#fff' }); }).join('')}
        ${[['COM', 35, T], ['VΩ', 75, RO], ['10A', 115, RO]].map(([t, x, c]) => `<circle cx="${x}" cy="210" r="9" fill="${c}" stroke="#fff" stroke-width="1.5"/>${txt(x, 232, t, { a: 'middle', fs: 9.5, c: '#fff', fw: 700 })}`).join('')}</g>
      <g transform="translate(215,10)">
        ${txt(95, 18, 'Tensión: en PARALELO', { a: 'middle', fw: 800, c: VE })}
        ${linea('20,40 20,140 170,140 170,40 20,40')}${pilaV(20, 82)}${resV(170, 60, 'R', 50)}
        ${linea('170,60 120,60 120,90', VE)}${linea('170,110 120,110 120,90', VE)}${instr(120, 85, 'V', VE)}
        ${txt(95, 178, 'Corriente: en SERIE', { a: 'middle', fw: 800, c: AZ })}
        ${linea('20,200 20,280 170,280 170,200 115,200')}${linea('85,200 20,200')}${instr(100, 200, 'A', AZ)}${pilaV(20, 232)}${resV(170, 215, 'R', 50)}</g>
      <g transform="translate(430,26)"><rect x="0" y="0" width="200" height="250" rx="12" fill="#fef2f2" stroke="#fecaca"/>${txt(14, 26, 'Para medir…', { fw: 800, c: RO })}
        ${['Tensión: selector en V,', 'puntas en paralelo.', 'Corriente: selector en A,', 'abrir el circuito y', 'conectar en serie.', 'Resistencia: selector en Ω,', 'SIN tensión en el circuito.', 'Empezá siempre por la', 'escala más alta.'].map((l, i) => txt(14, 52 + i * 21, l, { fs: 12, c: i === 6 || i === 8 ? RO : T, fw: i % 3 === 0 ? 700 : 500 })).join('')}</g>`),

    'elec.serie_paralelo': () => svg(640, 270, `<rect width="640" height="270" fill="#fff"/>
      ${txt(150, 24, 'Serie', { a: 'middle', fw: 800, c: TE, fs: 15 })}${txt(470, 24, 'Paralelo', { a: 'middle', fw: 800, c: AZ, fs: 15 })}
      <g>${linea('40,70 40,220 260,220 260,70 240,70')}${linea('40,70 60,70')}${resH(60, 70, 'R₁', 44)}${linea('104,70 128,70')}${resH(128, 70, 'R₂', 44)}${linea('172,70 196,70')}${resH(196, 70, 'R₃', 44)}${pilaV(40, 140, 'E')}
        ${flecha(180, 220, 120, 220, RO, 2)}${txt(150, 240, 'la MISMA corriente por todas', { a: 'middle', fs: 11.5, c: RO, fw: 700 })}${txt(150, 262, 'Req = R₁ + R₂ + R₃', { a: 'middle', fs: 13, fw: 800 })}</g>
      <line x1="320" y1="40" x2="320" y2="250" stroke="#e5e7eb" stroke-width="2"/>
      <g>${linea('370,60 370,220 600,220')}${linea('370,60 600,60')}${pilaV(370, 130, 'E')}
        ${[440, 520, 600].map((x, i) => `${nodo(x, 60)}${nodo(x, 220)}${linea(`${x},60 ${x},115`)}${resV(x, 115, ['R₁', 'R₂', 'R₃'][i], 50)}${linea(`${x},165 ${x},220`)}`).join('')}
        ${txt(485, 240, 'la MISMA tensión en todas', { a: 'middle', fs: 11.5, c: AZ, fw: 700 })}${txt(485, 262, '1/Req = 1/R₁ + 1/R₂ + 1/R₃', { a: 'middle', fs: 13, fw: 800 })}</g>`),

    'elec.mixto': () => svg(640, 230, `<rect width="640" height="230" fill="#fff"/>
      ${linea('120,50 120,190 330,190 330,150')}${linea('120,50 170,50')}${resH(170, 50, 'R₁ = 10 Ω', 70)}${linea('240,50 330,50 330,80')}${nodo(330, 80)}
      ${linea('290,95 290,80 370,80 370,95')}${resV(290, 95, '', 44)}${resV(370, 95, '', 44)}${linea('290,139 290,150 370,150 370,139')}${nodo(330, 150)}
      ${txt(262, 122, 'R₂', { a: 'end', fw: 700 })}${txt(398, 122, 'R₃', { fw: 700 })}${txt(262, 138, '30 Ω', { a: 'end', fs: 11.5, c: H })}${txt(398, 138, '60 Ω', { fs: 11.5, c: H })}
      ${pilaV(120, 110, 'E = 9 V')}
      <rect x="262" y="68" width="136" height="94" rx="10" fill="none" stroke="${AZ}" stroke-width="1.5" stroke-dasharray="5 4"/>${txt(420, 100, 'paralelo:', { fs: 12, c: AZ, fw: 700 })}${txt(420, 118, 'R₂ ∥ R₃ = 20 Ω', { fs: 12, c: AZ, fw: 700 })}
      ${flecha(220, 190, 170, 190, RO, 2)}${txt(195, 210, 'Iₜ', { a: 'middle', fs: 12, c: RO, fw: 800 })}`),

    'elec.divisor': () => svg(640, 240, `<rect width="640" height="240" fill="#fff"/>
      ${linea('130,40 260,40 260,60')}${resV(260, 60, 'R₁ = 1 kΩ', 50)}${linea('260,110 260,130')}${nodo(260, 130)}${resV(260, 130, 'R₂ = 2 kΩ', 50)}${linea('260,180 260,200 130,200 130,40')}${pilaV(130, 112, 'Vₑ = 12 V')}
      ${linea('260,130 400,130')}${linea('260,200 400,200')}${nodo(400, 130)}${nodo(400, 200)}${flecha(420, 196, 420, 136, VE, 2)}${txt(432, 170, 'Vₛ', { fw: 800, c: VE, fs: 15 })}
      <g transform="translate(470,60)"><rect x="0" y="0" width="160" height="110" rx="12" fill="#f0fdf4" stroke="#bbf7d0"/>${txt(80, 30, 'Divisor de tensión', { a: 'middle', fw: 800, c: VE, fs: 12.5 })}${txt(80, 62, 'Vₛ = Vₑ · R₂', { a: 'middle', fw: 800, fs: 14 })}<line x1="38" y1="72" x2="122" y2="72" stroke="${T}"/>${txt(80, 92, 'R₁ + R₂', { a: 'middle', fw: 800, fs: 14 })}</g>`),

    'elec.colores': (datos) => {
      const COL = [['Negro', '#111827'], ['Marrón', '#7c2d12'], ['Rojo', '#dc2626'], ['Naranja', '#f97316'], ['Amarillo', '#facc15'], ['Verde', '#16a34a'], ['Azul', '#2563eb'], ['Violeta', '#7c3aed'], ['Gris', '#9ca3af'], ['Blanco', '#ffffff']];
      const bandas = Array.isArray(datos) && datos.length ? datos : [2, 2, 1, 'oro'];
      const color = (b) => b === 'oro' ? '#d4a017' : b === 'plata' ? '#c0c0c0' : (COL[b] || COL[0])[1];
      return svg(640, 250, `<rect width="640" height="250" fill="#fff"/>
        <line x1="40" y1="70" x2="300" y2="70" stroke="#9ca3af" stroke-width="5"/><rect x="90" y="40" width="160" height="60" rx="26" fill="#e7d3bd" stroke="#a8876a" stroke-width="2"/>
        ${bandas.map((b, i) => `<rect x="${112 + i * 30 + (i === 3 ? 18 : 0)}" y="40" width="13" height="60" fill="${color(b)}" stroke="#57534e" stroke-width=".8"/>`).join('')}
        ${['1.ª cifra', '2.ª cifra', 'multiplicador', 'tolerancia'].map((t, i) => txt(118 + i * 30 + (i === 3 ? 18 : 0), 128 + (i % 2) * 16, t, { a: 'middle', fs: 10.5, c: H })).join('')}
        <g transform="translate(330,12)">${COL.map(([n, c], i) => `<rect x="0" y="${i * 22}" width="20" height="18" fill="${c}" stroke="#57534e" stroke-width=".8"/>${txt(28, i * 22 + 14, `${i}  ${n}`, { fs: 12 })}${txt(130, i * 22 + 14, '× ' + (i < 3 ? ['1', '10', '100'][i] : i < 7 ? ['1 k', '10 k', '100 k', '1 M'][i - 3] : '—'), { fs: 12, c: H })}`).join('')}
          ${txt(190, 30, 'Tolerancia', { fw: 800, fs: 12 })}<rect x="190" y="40" width="20" height="18" fill="#d4a017"/>${txt(216, 54, 'oro ±5 %', { fs: 12 })}<rect x="190" y="64" width="20" height="18" fill="#c0c0c0"/>${txt(216, 78, 'plata ±10 %', { fs: 12 })}</g>`);
    },

    'elec.potencia': () => svg(640, 220, `<rect width="640" height="220" fill="#fff"/>
      ${[['Lámpara LED', '9 W', '💡', 0], ['Heladera', '150 W', '', 1], ['Pava eléctrica', '2000 W', '', 2], ['Estufa', '1500 W', '', 3]].map(([n, w, , i]) => {
        const x = 20 + i * 155, h = { 0: 6, 1: 22, 2: 150, 3: 112 }[i];
        return `<rect x="${x + 40}" y="${170 - h}" width="70" height="${h}" rx="6" fill="${[VE, AZ, RO, TE][i]}"/>${txt(x + 75, 162 - h, w, { a: 'middle', fw: 800, fs: 13 })}${txt(x + 75, 192, n, { a: 'middle', fs: 12, fw: 700 })}`;
      }).join('')}<line x1="20" y1="170" x2="620" y2="170" stroke="${T}" stroke-width="2"/>${txt(320, 214, 'Potencia de algunos aparatos de la casa (valores típicos)', { a: 'middle', fs: 11.5, c: H, it: true })}`),

    // ── Sector Mecánica (mec.*) ────────────────────────────────────────────────────────────────
    'mec.portada': () => svg(560, 360, `
      <defs><linearGradient id="mcielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e2e8f0"/><stop offset="1" stop-color="#fbf8f1"/></linearGradient></defs>
      <rect width="560" height="360" fill="url(#mcielo)" rx="18"/>
      <g transform="translate(380,150)">${Array.from({ length: 12 }, (_, i) => `<rect x="-11" y="-104" width="22" height="26" rx="3" fill="#64748b" transform="rotate(${i * 30})"/>`).join('')}<circle r="84" fill="#64748b"/><circle r="30" fill="#e2e8f0"/><circle r="56" fill="none" stroke="#94a3b8" stroke-width="4"/></g>
      <g transform="translate(40,230) rotate(-8)">${calibreSVG(10.6, 360, 0.75)}</g>`),

    'mec.calibre': (datos) => svg(640, 260, `<rect width="640" height="260" fill="#fff"/><g transform="translate(20,60)">${calibreSVG(typeof datos === 'number' ? datos : 24.6, 600, 1, true)}</g>`),

    // Zoom del nonio con una lectura (apreciación 0,05 mm: 20 divisiones en 19 mm). datos = lectura en mm.
    'mec.nonio': (datos) => {
      const L = typeof datos === 'number' ? datos : 12.35, esc = 26, x0 = 30 - (Math.floor(L) - 3) * esc;
      const k = Math.round((L - Math.floor(L)) / 0.05);
      let s = `<rect width="640" height="210" fill="#fff"/><rect x="0" y="20" width="640" height="70" fill="#e2e8f0"/><rect x="0" y="90" width="640" height="70" fill="#cbd5e1"/>`;
      for (let mm = 0; mm <= 60; mm++) { const x = x0 + mm * esc; if (x < -5 || x > 645) continue; const larga = mm % 10 === 0, media = mm % 5 === 0;
        s += `<line x1="${x}" y1="90" x2="${x}" y2="${90 - (larga ? 34 : media ? 24 : 16)}" stroke="${T}" stroke-width="${larga ? 2 : 1.3}"/>`; if (larga) s += txt(x, 46, String(mm / 10), { a: 'middle', fs: 14, fw: 800 }); }
      const xv = x0 + L * esc;
      for (let i = 0; i <= 20; i++) { const x = xv + i * 0.95 * esc; const c = i === k ? RO : T;
        s += `<line x1="${x}" y1="90" x2="${x}" y2="${90 + (i % 10 === 0 ? 30 : i % 2 === 0 ? 22 : 15)}" stroke="${c}" stroke-width="${i === k ? 3 : 1.3}"/>`; if (i % 2 === 0) s += txt(x, 136, String(i / 2), { a: 'middle', fs: 11.5, fw: 700, c: i === k ? RO : T }); }
      s += `<path d="M${xv},170 l0,-6" stroke="${AZ}" stroke-width="2"/>${flecha(xv, 190, xv, 166, AZ, 2)}${txt(xv + 8, 200, 'cero del nonio', { fs: 12, c: AZ, fw: 700 })}`;
      s += `${txt(8, 16, 'Regla fija (mm)', { fs: 11.5, c: H, fw: 700 })}${txt(8, 178, 'Nonio (0,05 mm)', { fs: 11.5, c: H, fw: 700 })}`;
      return svg(640, 210, s);
    },

    'mec.micrometro': (datos) => {
      const L = typeof datos === 'number' ? datos : 7.78, ent = Math.floor(L * 2) / 2, cent = Math.round((L - ent) * 100);
      let s = `<rect width="640" height="240" fill="#fff"/>
        <path d="M40,40 L40,200 L200,200 L200,170 L80,170 L80,40 Z" fill="#94a3b8" stroke="${T}" stroke-width="2"/><rect x="80" y="70" width="34" height="40" fill="#475569"/><rect x="114" y="80" width="${40 + L * 6}" height="20" fill="#cbd5e1" stroke="${T}"/>
        <rect x="200" y="74" width="190" height="32" fill="#e2e8f0" stroke="${T}" stroke-width="1.5"/><line x1="200" y1="90" x2="390" y2="90" stroke="${T}" stroke-width="1.5"/>`;
      const esc = 22;
      for (let m = 0; m <= 8; m += 0.5) { const x = 205 + m * esc; if (x > 388) break; const arr = m % 1 === 0;
        s += `<line x1="${x}" y1="90" x2="${x}" y2="${arr ? 76 : 104}" stroke="${m <= ent ? T : '#94a3b8'}" stroke-width="1.5"/>`; if (arr && m % 5 === 0) s += txt(x, 70, String(m), { a: 'middle', fs: 12, fw: 800 }); }
      const xt = 205 + ent * esc + 6;
      s += `<rect x="${xt}" y="56" width="120" height="68" rx="6" fill="#f1f5f9" stroke="${T}" stroke-width="2"/>`;
      for (let d = -4; d <= 4; d++) { const v = ((cent + d) % 50 + 50) % 50, y = 90 - d * 7;
        s += `<line x1="${xt}" y1="${y}" x2="${xt + (v % 5 === 0 ? 22 : 13)}" y2="${y}" stroke="${d === 0 ? RO : T}" stroke-width="${d === 0 ? 2.5 : 1.2}"/>`; if (v % 5 === 0) s += txt(xt + 26, y + 4, String(v), { fs: 11, fw: 700, c: d === 0 ? RO : T }); }
      s += `<rect x="${xt + 120}" y="64" width="40" height="52" fill="#94a3b8" stroke="${T}"/><rect x="${xt + 160}" y="76" width="34" height="28" rx="4" fill="#64748b"/>`;
      s += `${txt(205 + ent * esc / 2, 140, 'cilindro: ' + String(ent).replace('.', ',') + ' mm', { a: 'middle', fs: 12, fw: 700, c: AZ })}${txt(xt + 60, 146, 'tambor: ' + cent + ' centésimas', { a: 'middle', fs: 12, fw: 700, c: RO })}`;
      s += `${txt(420, 196, 'Lectura = ' + String(ent).replace('.', ',') + ' + 0,' + String(cent).padStart(2, '0') + ' = ' + L.toFixed(2).replace('.', ',') + ' mm', { a: 'middle', fs: 15, fw: 800 })}`;
      return svg(640, 240, s);
    },

    'mec.errores': () => svg(640, 230, `<rect width="640" height="230" fill="#fff"/>
      <rect x="160" y="120" width="320" height="26" fill="#e2e8f0" stroke="${T}"/>${Array.from({ length: 17 }, (_, i) => `<line x1="${180 + i * 17.5}" y1="120" x2="${180 + i * 17.5}" y2="${i % 5 === 0 ? 102 : 110}" stroke="${T}" stroke-width="1.3"/>`).join('')}
      <rect x="160" y="146" width="320" height="10" fill="#94a3b8"/><line x1="320" y1="40" x2="320" y2="120" stroke="${RO}" stroke-width="3"/>${txt(330, 50, 'aguja', { fs: 12, c: RO, fw: 700 })}
      ${[[320, VE, 'bien: de frente'], [80, RO, 'mal: de costado'], [560, RO, 'mal: del otro costado']].map(([x, c, t]) => `<g><ellipse cx="${x}" cy="200" rx="16" ry="10" fill="#fff" stroke="${c}" stroke-width="2"/><circle cx="${x}" cy="200" r="5" fill="${c}"/><line x1="${x}" y1="190" x2="320" y2="80" stroke="${c}" stroke-width="1.5" stroke-dasharray="5 4"/>${txt(x, 226, t, { a: 'middle', fs: 11.5, c, fw: 700 })}</g>`).join('')}
      ${txt(320, 22, 'Error de paralaje: mirá la escala siempre de frente', { a: 'middle', fw: 800, fs: 13 })}`),

    // Zonas de tolerancia: agujero (H) y eje, con juego o aprieto. datos = { eje: 'g6' | 'p6' }
    'mec.tolerancias': (datos) => {
      const ap = datos && datos.eje === 'p6';
      const y0 = 150, um = 3.2;
      const zona = (x, sup, inf, c, n) => `<rect x="${x}" y="${y0 - sup * um}" width="90" height="${(sup - inf) * um}" fill="${c}" opacity=".85"/>${txt(x + 45, y0 - sup * um - 6, n, { a: 'middle', fw: 800, fs: 13, c })}`;
      const eje = ap ? [35, 22] : [-7, -20];
      return svg(640, 260, `<rect width="640" height="260" fill="#fff"/>
        <line x1="40" y1="${y0}" x2="600" y2="${y0}" stroke="${T}" stroke-width="2"/>${txt(44, y0 - 22, 'línea de cero', { fs: 11.5, c: H, fw: 700 })}${txt(44, y0 - 6, '(Ø 25 mm nominal)', { fs: 11.5, c: H })}
        ${zona(220, 21, 0, AZ, 'Agujero H7')}${zona(360, eje[0], eje[1], ap ? RO : VE, 'Eje ' + (ap ? 'p6' : 'g6'))}
        ${txt(265, y0 + 18, '+0,021 / 0', { a: 'middle', fs: 11.5, c: AZ })}${txt(405, ap ? y0 - eje[1] * um + 16 : y0 - eje[1] * um + 16, (ap ? '+0,035 / +0,022' : '−0,007 / −0,020'), { a: 'middle', fs: 11.5, c: ap ? RO : VE })}
        <g transform="translate(470,40)"><rect x="0" y="0" width="150" height="70" rx="10" fill="${ap ? '#fef2f2' : '#f0fdf4'}" stroke="${ap ? '#fecaca' : '#bbf7d0'}"/>${txt(75, 28, ap ? 'AJUSTE CON APRIETO' : 'AJUSTE CON JUEGO', { a: 'middle', fw: 800, fs: 11.5, c: ap ? RO : VE })}${txt(75, 50, ap ? 'el eje es más grande' : 'el eje es más chico', { a: 'middle', fs: 11.5 })}${txt(75, 64, 'que el agujero', { a: 'middle', fs: 11.5 })}</g>
        ${txt(320, 250, 'Zonas de tolerancia en micrómetros (sin escala real)', { a: 'middle', fs: 11, c: H, it: true })}`);
    },
  });

  // Calibre (pie de rey) dibujado con su lectura: el nonio se corre a «L» mm.
  function calibreSVG(L, ancho, k = 1, rotulos = false) {
    const esc = ancho / 160 * 1, x0 = 70 * k, y = 40 * k;
    let s = `<g transform="scale(${k})">`;
    s += `<path d="M0,0 L60,0 L60,40 L${ancho / k},40 L${ancho / k},70 L60,70 L60,150 L30,150 L30,70 L0,70 Z" fill="#cbd5e1" stroke="${T}" stroke-width="2"/>`;
    for (let mm = 0; mm <= 140; mm += 2) { const x = 70 + mm * esc / k; if (x > ancho / k - 10) break; s += `<line x1="${x}" y1="40" x2="${x}" y2="${mm % 10 === 0 ? 54 : 48}" stroke="${T}" stroke-width="1"/>`; }
    const xv = 70 + L * esc / k;
    s += `<path d="M${xv - 10},20 L${xv + 60},20 L${xv + 60},86 L${xv + 30},86 L${xv + 30},150 L${xv},150 L${xv},86 L${xv - 10},86 Z" fill="#94a3b8" stroke="${T}" stroke-width="2"/><rect x="${xv + 2}" y="70" width="50" height="14" fill="#e2e8f0" stroke="${T}"/>`;
    s += `<path d="M${xv + 18},20 L${xv + 18},6 L${xv + 30},6 L${xv + 30},20" fill="#64748b" stroke="${T}"/><rect x="${ancho / k - 40}" y="46" width="30" height="18" fill="#94a3b8" stroke="${T}"/>`;
    s += `<path d="M0,0 L10,-30 L22,-30 L22,0 Z M${xv - 10},20 L${xv - 18},-10 L${xv - 6},-10 L${xv},20 Z" fill="#cbd5e1" stroke="${T}" stroke-width="1.5"/>`;
    if (rotulos) {
      const n = (x, yy, t) => `<circle cx="${x}" cy="${yy}" r="11" fill="#7c3aed"/>${txt(x, yy + 4.5, t, { a: 'middle', c: '#fff', fw: 800, fs: 12 })}`;
      s += n(40, 120, 1) + n(xv + 15, 120, 2) + n(200, 32, 3) + n(xv + 30, 96, 4) + n(xv + 24, -4, 5) + n(ancho / k - 25, 80, 6) + n(16, -40, 7);
    }
    return s + '</g>';
  }

  // Esquemas para rotular (ejercicio «esquema»): el dibujo y las etiquetas de la clave.
  const ESQ_INF = {
    placa:    { titulo: 'Placa madre', etiquetas: ['Zócalo del procesador', 'Ranuras de memoria RAM', 'Ranura PCI Express', 'Pila de la BIOS (CMOS)', 'Chipset', 'Conector de alimentación ATX'] },
    gabinete: { titulo: 'Gabinete de la PC', etiquetas: ['Fuente de alimentación', 'Placa madre', 'Placa de video', 'Disco / SSD', 'Ventilador (cooler)', 'Memoria RAM'] },
    robot:    { titulo: 'Robot de competencia', etiquetas: ['Sensor de distancia', 'Controlador (placa)', 'Motor', 'Rueda', 'Batería', 'Interruptor'] },
  };
  const numero = (x, y, t) => `<circle cx="${x}" cy="${y}" r="12" fill="#7c3aed"/><text x="${x}" y="${y + 5}" font-size="13" fill="#fff" font-weight="800" text-anchor="middle">${t}</text>`;
  const ESQ_TEC = {
    calibre:  { titulo: 'Calibre (pie de rey)', etiquetas: ['Mordaza fija', 'Mordaza móvil', 'Regla con la escala principal', 'Nonio', 'Tornillo de fijación', 'Varilla de profundidad', 'Patas para medir interiores'],
      svg: () => svg(640, 230, `<rect width="640" height="230" fill="#fff"/><g transform="translate(20,60)">${calibreSVG(42, 600, 1, true)}</g>`) },
    circuito: { titulo: 'Circuito eléctrico', etiquetas: ['Pila (fuente de tensión)', 'Interruptor', 'Lámpara (carga)', 'Conductor', 'Polo positivo (+)'],
      svg: () => D['elec.circuito']().replace('</svg>', numero(30, 182, 1) + numero(150, 88, 2) + numero(222, 112, 3) + numero(110, 228, 4) + numero(75, 132, 5) + '</svg>') },
  };
  function esquema(k) {
    if (k === 'edificio') { const e = D['esquema.edificio'](); return { titulo: 'Edificio', etiquetas: e.etiquetas, svg: e.svg }; }
    if (ESQ_TEC[k]) return { titulo: ESQ_TEC[k].titulo, etiquetas: ESQ_TEC[k].etiquetas, svg: ESQ_TEC[k].svg() };
    const q = ESQ_INF[k] || ESQ_INF.placa;
    return { titulo: q.titulo, etiquetas: q.etiquetas, svg: ILUS ? ILUS.esquema(ESQ_INF[k] ? k : 'placa', '#7c3aed') : '' };
  }
  const ESQUEMAS = ['edificio', 'placa', 'gabinete', 'robot', 'calibre', 'circuito'];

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
    { id: 'elec.portada', nombre: 'Pila, rayo y lámpara', sector: 'Electricidad' },
    { id: 'elec.atomo', nombre: 'Átomo, conductor y aislante', sector: 'Electricidad' },
    { id: 'elec.cargas', nombre: 'Cargas y ley de Coulomb', sector: 'Electricidad' },
    { id: 'elec.circuito', nombre: 'Circuito real y esquema', sector: 'Electricidad' },
    { id: 'elec.simbolos', nombre: 'Símbolos eléctricos', sector: 'Electricidad' },
    { id: 'elec.ohm', nombre: 'Triángulo de la ley de Ohm', sector: 'Electricidad' },
    { id: 'elec.multimetro', nombre: 'Multímetro: medir V e I', sector: 'Electricidad' },
    { id: 'elec.serie_paralelo', nombre: 'Resistencias en serie y en paralelo', sector: 'Electricidad' },
    { id: 'elec.mixto', nombre: 'Circuito mixto', sector: 'Electricidad' },
    { id: 'elec.divisor', nombre: 'Divisor de tensión', sector: 'Electricidad' },
    { id: 'elec.colores', nombre: 'Código de colores de resistencias', sector: 'Electricidad', datos: true },
    { id: 'elec.potencia', nombre: 'Potencia de aparatos', sector: 'Electricidad' },
    { id: 'mec.portada', nombre: 'Engranaje y calibre', sector: 'Mecánica' },
    { id: 'mec.calibre', nombre: 'Calibre (pie de rey)', sector: 'Mecánica', datos: true },
    { id: 'mec.nonio', nombre: 'Lectura del nonio', sector: 'Mecánica', datos: true },
    { id: 'mec.micrometro', nombre: 'Lectura del micrómetro', sector: 'Mecánica', datos: true },
    { id: 'mec.errores', nombre: 'Error de paralaje', sector: 'Mecánica' },
    { id: 'mec.tolerancias', nombre: 'Zonas de tolerancia (juego / aprieto)', sector: 'Mecánica', datos: true },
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
