// Color e icono de cada materia por defecto (aspecto 2027, pedido de Walter 2026-12-09).
// Se usa en las tarjetas del inicio y en la portada de la materia cuando la o el docente NO la
// personalizó. Si la personalizó (Course.header.color / color2 / image), manda lo suyo.
// Los iconos tienen que estar en views/partials/head-iconos.ejs (npm run iconos:actualizar);
// los nombres van en esta tabla, que se llama _ICONS a propósito para que tools/iconos.js los vea.

const TEMA_ICONS = {
  programacion: 'code',
  hardware:     'memory',
  matematica:   'calculate',
  ciencias:     'science',
  lengua:       'auto_stories',
  ingles:       'translate',
  diseno:       'architecture',
  sociales:     'public',
  deporte:      'sports_soccer',
  taller:       'build',
  otra:         'menu_book',
};

const TEMAS = [
  [/program|algoritm|lenguajes? de|python|software|inform[aá]tic|computaci/i, 'programacion', '#7c4dff', '#5e35b1'],
  [/hardware|componentes|redes|sistemas digit|electr[oó]nic|rob[oó]tic/i,     'hardware',     '#00a389', '#00796b'],
  [/matem|[aá]lgebra|estad[ií]st|c[aá]lculo/i,                                'matematica',   '#2979ff', '#1565c0'],
  [/f[ií]sica|qu[ií]mica|biolog|cienc/i,                                      'ciencias',     '#ff6d3a', '#e64a19'],
  [/ingl[eé]s|english/i,                                                      'ingles',       '#3d5afe', '#283593'],
  [/lengua|literat|comunicaci/i,                                              'lengua',       '#ec407a', '#c2185b'],
  [/dise[nñ]o|construc|sism|dibujo|edific|arquitect/i,                        'diseno',       '#ffa000', '#ef6c00'],
  [/historia|geograf|ciudadan|social|econom|derecho/i,                        'sociales',     '#8d6e63', '#5d4037'],
  [/educaci[oó]n f[ií]sica|deporte/i,                                         'deporte',      '#43a047', '#2e7d32'],
  [/taller|mec[aá]nic|electric|soldad|torner/i,                               'taller',       '#607d8b', '#455a64'],
];
const RESTO = [['#26a69a', '#00796b'], ['#5c6bc0', '#3949ab'], ['#ef5350', '#c62828'], ['#ab47bc', '#7b1fa2']];

// La primera regla que coincide gana: "Educación Física" cae en ciencias por "física" si
// deporte va después, así que se prueba primero el caso más específico.
function temaDe(nombre) {
  const n = String(nombre || '');
  if (/educaci[oó]n f[ií]sica/i.test(n)) return { clave: 'deporte', c1: '#43a047', c2: '#2e7d32', icono: TEMA_ICONS.deporte };
  for (const [re, clave, c1, c2] of TEMAS) if (re.test(n)) return { clave, c1, c2, icono: TEMA_ICONS[clave] };
  let h = 0;
  for (const ch of n) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [c1, c2] = RESTO[h % RESTO.length];
  return { clave: 'otra', c1, c2, icono: TEMA_ICONS.otra };
}

// El tema que se pinta: el automático, o los colores que eligió la o el docente.
function temaPintado(course) {
  const t = temaDe(course && course.name);
  const h = (course && course.header) || {};
  const color = /^#[0-9a-f]{6}$/i.test(h.color || '') ? h.color : null;
  const color2 = /^#[0-9a-f]{6}$/i.test(h.color2 || '') ? h.color2 : null;
  return { ...t, c1: color || t.c1, c2: color2 || (color ? color : t.c2), personalizado: !!(color || h.image), oscurecer: !!color && !color2 };
}

// "GÓMEZ, Ana María" → "Ana"; "Pablo Medina" → "Pablo".
function nombrePila(nombre) {
  const s = String(nombre || '').trim();
  const pila = (s.includes(',') ? s.split(',')[1] : s).trim().split(/\s+/)[0] || '';
  return pila ? pila.charAt(0).toLocaleUpperCase('es') + pila.slice(1).toLocaleLowerCase('es') : '';
}

module.exports = { TEMA_ICONS, temaDe, temaPintado, nombrePila };
