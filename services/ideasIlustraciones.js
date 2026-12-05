// Banco de ilustraciones propias de Ideas con IA (specs/ideas-con-ia.spec.md, "Ampliación"):
// dibujos originales en SVG, sin servicios externos ni costo. La hoja elige según el tema.
const robot = (c1 = '#1a73e8', c2 = '#fbbc04', fondo = 'none') => `<svg viewBox="0 0 240 220" xmlns="http://www.w3.org/2000/svg">
<rect width="240" height="220" fill="${fondo}"/><ellipse cx="120" cy="205" rx="90" ry="10" fill="rgba(0,0,0,.12)"/>
<rect x="56" y="118" width="128" height="70" rx="14" fill="${c1}"/><rect x="70" y="132" width="100" height="22" rx="6" fill="#fff" opacity=".9"/>
<circle cx="88" cy="143" r="5" fill="#34a853"/><circle cx="104" cy="143" r="5" fill="${c2}"/><circle cx="120" cy="143" r="5" fill="#ea4335"/>
<rect x="136" y="139" width="26" height="8" rx="4" fill="#5f6368" opacity=".5"/>
<circle cx="78" cy="192" r="16" fill="#3c4043"/><circle cx="78" cy="192" r="7" fill="#9aa0a6"/><circle cx="162" cy="192" r="16" fill="#3c4043"/><circle cx="162" cy="192" r="7" fill="#9aa0a6"/>
<rect x="84" y="56" width="72" height="56" rx="16" fill="#e8eaed" stroke="${c1}" stroke-width="5"/>
<circle cx="106" cy="84" r="9" fill="${c1}"/><circle cx="134" cy="84" r="9" fill="${c1}"/><circle cx="108" cy="81" r="3" fill="#fff"/><circle cx="136" cy="81" r="3" fill="#fff"/>
<path d="M108 100 q12 8 24 0" stroke="${c1}" stroke-width="4" fill="none" stroke-linecap="round"/>
<line x1="120" y1="56" x2="120" y2="34" stroke="#3c4043" stroke-width="4"/><circle cx="120" cy="30" r="8" fill="${c2}"/>
<rect x="166" y="150" width="34" height="14" rx="4" fill="#3c4043"/><circle cx="196" cy="157" r="4" fill="#ea4335"/>
<path d="M204 145 q10 12 0 24 M212 139 q16 18 0 36" stroke="${c2}" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`;
const laptop = (c = '#1a73e8') => `<svg viewBox="0 0 200 150" xmlns="http://www.w3.org/2000/svg"><rect x="30" y="18" width="140" height="92" rx="8" fill="#202124"/>
<rect x="38" y="26" width="124" height="76" rx="4" fill="#0f172a"/><rect x="46" y="36" width="40" height="6" rx="3" fill="#c792ea"/><rect x="90" y="36" width="50" height="6" rx="3" fill="#82aaff"/>
<rect x="56" y="48" width="30" height="6" rx="3" fill="#f78c6c"/><rect x="90" y="48" width="44" height="6" rx="3" fill="#c3e88d"/><rect x="56" y="60" width="64" height="6" rx="3" fill="#82aaff"/>
<rect x="46" y="72" width="36" height="6" rx="3" fill="#c792ea"/><rect x="86" y="72" width="28" height="6" rx="3" fill="#ffcb6b"/><rect x="56" y="84" width="52" height="6" rx="3" fill="#c3e88d"/>
<path d="M14 112 h172 l-12 16 h-148 z" fill="#5f6368"/><rect x="84" y="114" width="32" height="5" rx="2" fill="#3c4043"/></svg>`;
const trofeo = (c = '#fbbc04') => `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><path d="M36 18 h48 v26 a24 24 0 0 1 -48 0 z" fill="${c}"/>
<path d="M36 26 h-14 a14 14 0 0 0 14 22 M84 26 h14 a14 14 0 0 1 -14 22" stroke="${c}" stroke-width="6" fill="none"/><rect x="54" y="66" width="12" height="18" fill="${c}"/>
<rect x="38" y="84" width="44" height="10" rx="3" fill="#e37400"/><rect x="30" y="94" width="60" height="12" rx="3" fill="#3c4043"/><path d="M60 26 l4 9 10 1 -8 6 3 10 -9 -6 -9 6 3 -10 -8 -6 10 -1z" fill="#fff" opacity=".85"/></svg>`;
const icono = (tipo, c) => {
  const p = {
    caja: `<rect x="14" y="22" width="52" height="40" rx="6" fill="${c}"/><rect x="10" y="14" width="60" height="12" rx="4" fill="${c}" opacity=".7"/><rect x="30" y="34" width="20" height="6" rx="3" fill="#fff"/>`,
    funcion: `<rect x="10" y="12" width="60" height="56" rx="12" fill="${c}"/><text x="40" y="50" font-family="Georgia,serif" font-style="italic" font-size="30" fill="#fff" text-anchor="middle">f(x)</text>`,
    podio: `<rect x="8" y="40" width="20" height="28" rx="3" fill="${c}" opacity=".6"/><rect x="30" y="22" width="20" height="46" rx="3" fill="${c}"/><rect x="52" y="48" width="20" height="20" rx="3" fill="${c}" opacity=".45"/><path d="M40 6 l3 6 7 1 -5 5 1 7 -6 -3 -6 3 1 -7 -5 -5 7 -1z" fill="#fbbc04"/>`,
    sensor: `<rect x="10" y="30" width="34" height="22" rx="5" fill="#3c4043"/><circle cx="20" cy="41" r="6" fill="#9aa0a6"/><circle cx="34" cy="41" r="6" fill="#9aa0a6"/><path d="M50 30 q10 11 0 22 M58 24 q16 17 0 34 M66 18 q22 23 0 46" stroke="${c}" stroke-width="4" fill="none" stroke-linecap="round"/>`,
  }[tipo];
  return `<svg viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg">${p}</svg>`;
};

// Esquemas numerados (los números van en las posiciones de cada parte, del 1 al 6).
const num = (pts, color = '#8430ce') => pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="11" fill="${color}"/><text x="${p[0]}" y="${p[1] + 4}" font-size="12" font-weight="700" fill="#fff" text-anchor="middle" font-family="Arial">${i + 1}</text>`).join('');
const ESQUEMA_SVG = {
  placa: (c) => `<svg viewBox="0 0 360 230" xmlns="http://www.w3.org/2000/svg"><rect x="4" y="4" width="352" height="222" rx="10" fill="#e6f4ea" stroke="#188038" stroke-width="3"/>
<rect x="40" y="30" width="80" height="70" rx="6" fill="#bdc1c6"/><rect x="58" y="46" width="44" height="38" rx="4" fill="#80868b"/>
${[0, 1, 2, 3].map(i => `<rect x="${150 + i * 16}" y="22" width="10" height="120" rx="2" fill="#5f6368"/>`).join('')}
<rect x="40" y="150" width="200" height="16" rx="3" fill="#1a73e8"/><rect x="40" y="180" width="200" height="12" rx="3" fill="#174ea6" opacity=".7"/>
<circle cx="80" cy="200" r="13" fill="#fbbc04"/><rect x="270" y="40" width="60" height="44" rx="4" fill="#3c4043"/><rect x="300" y="110" width="40" height="80" rx="4" fill="#9aa0a6"/>
${num([[80, 24], [180, 14], [250, 158], [96, 214], [300, 34], [320, 104]], c)}</svg>`,
  gabinete: (c) => `<svg viewBox="0 0 360 230" xmlns="http://www.w3.org/2000/svg"><rect x="60" y="6" width="240" height="218" rx="10" fill="#e8eaed" stroke="#5f6368" stroke-width="3"/>
<rect x="76" y="20" width="90" height="56" rx="4" fill="#3c4043"/><rect x="180" y="24" width="104" height="120" rx="4" fill="#e6f4ea" stroke="#188038" stroke-width="2"/>
<rect x="190" y="110" width="88" height="18" rx="3" fill="#1a73e8"/><rect x="80" y="160" width="70" height="44" rx="4" fill="#9aa0a6"/><circle cx="230" cy="180" r="26" fill="#bdc1c6" stroke="#5f6368" stroke-width="3"/>
<path d="M230 158 l6 22 -6 22 -6 -22z M208 180 l22 -6 22 6 -22 6z" fill="#5f6368"/>${[0, 1].map(i => `<rect x="${250 + i * 10}" y="34" width="6" height="60" rx="2" fill="#5f6368"/>`).join('')}
${num([[120, 48], [196, 40], [234, 119], [115, 182], [262, 196], [276, 34]], c)}</svg>`,
  robot: (c) => `<svg viewBox="0 0 360 230" xmlns="http://www.w3.org/2000/svg"><ellipse cx="180" cy="214" rx="150" ry="10" fill="rgba(0,0,0,.1)"/>
<rect x="70" y="80" width="220" height="100" rx="14" fill="#1a73e8"/><rect x="120" y="100" width="90" height="50" rx="6" fill="#e6f4ea" stroke="#188038" stroke-width="2"/>
<rect x="290" y="112" width="44" height="22" rx="5" fill="#3c4043"/><circle cx="302" cy="123" r="6" fill="#9aa0a6"/><circle cx="322" cy="123" r="6" fill="#9aa0a6"/>
<circle cx="110" cy="188" r="26" fill="#3c4043"/><circle cx="250" cy="188" r="26" fill="#3c4043"/><rect x="222" y="98" width="50" height="30" rx="4" fill="#fbbc04"/>
<rect x="88" y="150" width="34" height="22" rx="4" fill="#80868b"/><rect x="228" y="62" width="20" height="18" rx="3" fill="#ea4335"/>
${num([[318, 100], [166, 92], [104, 150], [110, 188], [248, 90], [238, 56]], c)}</svg>`,
};
const esquema = (k, color) => (ESQUEMA_SVG[k] || ESQUEMA_SVG.placa)(color);

// Ilustración del encabezado según la materia/tema.
function cabecera(materia = '', tema = '') {
  const t = (materia + ' ' + tema).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (/robot|sensor|copa/.test(t)) return 'robot';
  if (/program|python|algoritm|codigo|lenguaj/.test(t)) return 'laptop';
  if (/hardware|arquitect|placa|fuente|bios/.test(t)) return 'laptop';
  return 'trofeo';
}

// También lo usa el navegador (editor de cuadernillos): /js/cuadernillo/ilus.js sirve este archivo.
if (typeof module !== 'undefined' && module.exports) module.exports = { robot, laptop, trofeo, icono, esquema, cabecera };
else self.IdeasIlus = { robot, laptop, trofeo, icono, esquema, cabecera };
