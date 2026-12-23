// Novedades guiadas — specs/recorrido-novedades.spec.md.
//
// La pantalla se oscurece, queda iluminado lo nuevo (un botón, una solapa, una parte de la
// pantalla) y un cartel lo explica. Esta es LA lista: cargar una novedad es agregar una entrada.
// La pieza visual (public/js/novedades.js) no se toca.
//
// Cada entrada:
//   id        único y PARA SIEMPRE (RN-4): con él se recuerda quién la vio. No se cambia ni se
//             reutiliza, o todos la vuelven a ver.
//   desde     'YYYY-MM-DD': antes de esa fecha no se muestra.
//   hasta     'YYYY-MM-DD' o null: después de esa fecha ya no se muestra (RN-5).
//   titulo    cómo se llama en la solapa "Novedades" del superadmin.
//   para      a quién va, en palabras, para esa misma solapa.
//   roles     los roles que la ven (D2-1).
//   modulo    opcional: el módulo que tiene que estar habilitado para la persona. Se pregunta con
//             moduloActivoPara (config/modulos.js), que resuelve también los "por persona" como
//             "¿Quiénes pueden transmitir?" (D2-2).
//   opcion    opcional: además del módulo, una de sus opciones (config/modulos.js → opcionActiva),
//             p. ej. { modulo: 'ideas', opcion: 'cuadernillo' }.
//   pantalla  RegExp sobre la ruta (sin la query): en qué páginas puede aparecer.
//   pasos     [{ donde, titulo, texto }]. `donde` es el selector de lo que se ilumina; null =
//             cartel en el centro. En `texto`, **así** va en negrita. Son TEXTO, no HTML.
//
// ⭐ D6 (regla de trabajo): cada spec que cambia algo visible para un rol responde "¿Lleva
// novedad guiada?". Si es sí, su entrada se escribe y se aprueba en esa misma spec.

const ROLES = require('../models/User').getRoles();
const { MODULOS_BY_ID, moduloActivoPara, opcionActiva } = require('./modulos');

const NOVEDADES = [
  {
    id: 'transmitir',
    desde: '2026-11-26',
    hasta: null,
    titulo: 'Transmití tu clase en vivo',
    para: 'Docentes habilitados para transmitir',
    // Los roles que pueden ser titulares o co-docentes de una materia. Lo fino (que sea docente
    // de ESA materia y esté en la lista de la escuela) lo resuelven `modulo` y que el botón esté
    // a la vista: el botón solo se dibuja para quien puede transmitir en esa sala (puedeEmitir).
    roles: ['teacher', 'jefe', 'jefetaller', 'directivo', 'admin', 'superadmin'],
    modulo: 'transmision',
    pantalla: /^\/courses\/[0-9a-f]{24}\/?$/,
    pasos: [
      {
        donde: '#txAbrir',
        titulo: 'Transmití tu clase en vivo',
        texto: 'Con **Transmitir** tus alumnos te ven y te escuchan desde su casa: podés compartir '
             + 'la cámara, el micrófono o tu pantalla. Para terminar, tocá **Dejar de transmitir** '
             + 'en el mismo lugar.',
      },
    ],
  },
  {
    // Cámaras de los alumnos, fase 1 (specs/camaras-alumnos.spec.md). El botón solo se dibuja
    // mientras el docente transmite y la escuela permite las cámaras de los alumnos.
    id: 'camaras-alumnos',
    desde: '2026-11-29',
    hasta: null,
    titulo: 'Ver a tus alumnos en la videollamada',
    para: 'Docentes que transmiten',
    roles: ['teacher', 'jefe', 'jefetaller', 'directivo', 'admin', 'superadmin'],
    modulo: 'transmision',
    pantalla: /^\/courses\/[0-9a-f]{24}\/?$/,
    pasos: [
      {
        donde: '#txCamarasAlumnos',
        titulo: 'Ahora podés ver a tus alumnos',
        texto: 'Con **Cámaras de alumnos → Solo yo las veo**, cada alumno puede prender su cámara '
             + 'y vos los ves en un mosaico debajo de la clase, o en grande con **Ver a mis alumnos** '
             + '(al lado de Compartir pantalla). Ellos te ven solo a vos. '
             + 'Tocando la imagen de un alumno le apagás la cámara. No se graba nada.',
      },
    ],
  },
  {
    // Roles múltiples (specs/roles-multiples.spec.md, D8): solo a quien tiene más de un rol.
    id: 'cambiar-rol',
    desde: '2026-11-29',
    hasta: null,
    titulo: 'Cambiá de rol sin volver a entrar',
    para: 'Personas con más de un rol en la escuela',
    roles: ['admin', 'directivo', 'jefetaller', 'teacher', 'preceptor', 'jefe', 'soe', 'secretaria'],
    soloSi: (user) => require('../services/roles').tieneVariosRoles(user),
    pantalla: /^\/(courses|directivo|secretaria|admin|preceptor|jefatura|soe|taller)\/?$/,
    pasos: [
      {
        donde: '#rolChip',
        titulo: 'Tu rol, siempre a la vista',
        texto: 'Acá ves **con qué rol estás trabajando**: el color de la franja de arriba es el del rol. '
             + 'Tocalo para **cambiar a otro de tus roles** sin volver a entrar: cada rol tiene su pantalla.',
      },
    ],
  },
  {
    // Libro de temas (specs/libro-de-temas.spec.md). La solapa solo se dibuja para la o el
    // docente de la materia con el módulo prendido, así que iluminarla alcanza.
    id: 'libro-de-temas',
    desde: '2026-12-04',
    hasta: null,
    titulo: 'Tu libro de temas, en la materia',
    para: 'Docentes (escuelas con el Libro de temas)',
    roles: ['teacher', 'jefe', 'jefetaller', 'directivo', 'admin'],
    modulo: 'libro',
    pantalla: /^\/courses\/[0-9a-f]{24}\/?$/,
    pasos: [
      {
        donde: '.tab[data-tab="libro"]',
        titulo: 'Nuevo: el libro de temas',
        texto: 'En **Libro** tenés el libro de temas de esta materia: las filas ya están armadas con tu '
             + 'horario (una por módulo). Solo completás **objetivo, contenido y actividades**. Con '
             + '**Llenar varios** completás muchos módulos de una vez, e **Igual que el anterior** copia la fila de arriba.',
      },
    ],
  },
  {
    // Libro de temas, lado de la revisión (secciones 4 y 7 de la spec).
    id: 'libro-de-temas-revision',
    desde: '2026-12-04',
    hasta: null,
    titulo: 'Revisar los libros de temas',
    para: 'Secretaría, dirección y administración (escuelas con el Libro de temas)',
    roles: ['secretaria', 'directivo', 'admin'],
    modulo: 'libro',
    pantalla: /^\/secretaria(\/(dia|curso|oficial|horario))?\/?$/,
    pasos: [
      {
        donde: 'a.admin-nav-item[href="/secretaria/libro"]',
        titulo: 'Nuevo: libros de temas',
        texto: 'Acá ves **qué libros están al día y cuáles atrasados**. Entrando a cada uno podés dejar '
             + 'una **observación** y **visarlo** hasta una fecha. También está el **calendario escolar** '
             + '(feriados, días virtuales por Zonda, eventos).',
      },
    ],
  },
  {
    // El botón solo existe en Horario oficial y para quien carga horarios (secretaria, admin).
    id: 'pasar-horario-oficial',
    desde: '2026-12-04',
    hasta: null,
    titulo: 'Pasar el horario oficial a las materias',
    para: 'Secretaría y administración (escuelas con el Libro de temas)',
    roles: ['secretaria', 'admin'],
    modulo: 'libro',
    pantalla: /^\/secretaria\/oficial\/?$/,
    pasos: [
      {
        donde: 'a[href="/secretaria/oficial/pasar"]',
        titulo: 'Cargá los horarios de una vez',
        texto: 'Con **Pasar a las materias** se cargan los horarios del horario oficial en todas las '
             + 'materias, curso por curso. Revisás, tildás y confirmás: no se pisa nada y se puede deshacer.',
      },
    ],
  },
  {
    // Presentismo (specs/presentismo.spec.md): la línea del día, para todo el personal.
    id: 'presentismo-linea',
    desde: '2026-12-04',
    hasta: null,
    titulo: 'Tu línea del día',
    para: 'Todo el personal (escuelas con Presentismo)',
    roles: ['teacher', 'jefe', 'jefetaller', 'directivo', 'admin', 'preceptor', 'soe', 'secretaria', 'celador'],
    modulo: 'presentismo',
    pantalla: /^\/(courses|directivo|secretaria|admin|preceptor|jefatura|soe|taller|presentismo)\/?$/,
    pasos: [
      {
        donde: '#lineaDelDia',
        titulo: 'Nuevo: tu línea del día',
        texto: 'Acá ves **tu horario de hoy**, a qué hora **entraste** y a qué hora **saliste**. La presencia '
             + 'en la escuela la marca secretaría. Si todavía no figura tu entrada, tocá **Avisar a secretaría**.',
      },
    ],
  },
  {
    id: 'presentismo-tablero',
    desde: '2026-12-04',
    hasta: null,
    titulo: 'Presentismo del personal',
    para: 'Secretaría, dirección y administración (escuelas con Presentismo)',
    roles: ['secretaria', 'directivo', 'admin'],
    modulo: 'presentismo',
    pantalla: /^\/secretaria(\/(dia|curso|oficial|horario|libro))?\/?$/,
    pasos: [
      {
        donde: 'a.admin-nav-item[href="/secretaria/presentismo"]',
        titulo: 'Nuevo: Presentismo',
        texto: 'Desde acá **marcás quién está en la escuela**, cargás **licencias** y asignás la **suplencia**, '
             + 'y confirmás los ausentes. "Sin registro" nunca es ausente hasta que vos lo confirmás.',
      },
    ],
  },
  {
    // Ideas con IA (specs/ideas-con-ia.spec.md): docentes habilitados, en la materia.
    id: 'ideas-con-ia',
    desde: '2026-12-04',
    hasta: null,
    titulo: 'Ideas para tu clase con IA',
    para: 'Docentes habilitados para Ideas con IA',
    roles: ['teacher', 'jefe', 'jefetaller', 'directivo', 'admin'],
    modulo: 'ideas',
    pantalla: /^\/courses\/[0-9a-f]{24}\/?$/,
    pasos: [
      {
        donde: '.tab[data-tab="ideas"]',
        titulo: 'Nuevo: Ideas con IA',
        texto: 'En **Ideas** subís el **programa** de la materia y ves qué ya diste y qué falta. Elegís un tema y la IA '
             + 'te arma la **actividad completa**: consignas, rúbrica y clave de respuestas (solo para vos). '
             + 'La revisás y la convertís en **actividad borrador** con un toque.',
      },
    ],
  },
  {
    // Ideas con IA, ampliación (specs/ideas-con-ia.spec.md, "Ampliación: tipo, diseño y ejercicios").
    id: 'ideas-ejercicios',
    desde: '2026-12-04',
    hasta: null,
    titulo: 'Ideas: evaluaciones con diseño y ejercicios',
    para: 'Docentes habilitados para Ideas con IA',
    roles: ['teacher', 'jefe', 'jefetaller', 'directivo', 'admin'],
    modulo: 'ideas',
    pantalla: /^\/courses\/[0-9a-f]{24}\/?$/,
    pasos: [
      {
        donde: '.tab[data-tab="ideas"]',
        titulo: 'Nuevo en Ideas: armá evaluaciones con ejercicios',
        texto: 'Ahora elegís el **tipo** (evaluación, examen, tarea…), el **diseño** de la hoja (Clásica, Visual o Misiones) '
             + 'y los **ejercicios**: verdadero o falso, completar, opción múltiple, esquemas para rotular y más, '
             + 'con los temas que ya diste en el período. Suma **10 puntos**, se imprime o se guarda en PDF, '
             + 'y la **clave** queda solo para vos.',
      },
    ],
  },
  {
    // Cuadernillos (specs/cuadernillo-ia.spec.md): la biblioteca en la solapa Ideas.
    id: 'cuadernillo-ia',
    desde: '2026-12-05',
    hasta: null,
    titulo: 'Cuadernillos de la materia',
    para: 'Docentes con Ideas y la opción Cuadernillos',
    roles: ['teacher', 'jefe', 'jefetaller', 'directivo', 'admin'],
    modulo: 'ideas',
    opcion: 'cuadernillo',
    pantalla: /^\/courses\/[0-9a-f]{24}\/?$/,
    pasos: [
      {
        donde: '.tab[data-tab="ideas"]',
        titulo: 'Nuevo: cuadernillos completos de tu materia',
        texto: 'En **Ideas → Cuadernillos** hay cuadernillos con explicaciones, dibujos y actividades, según el DCP. '
             + 'Tocá **«Usar en mi materia»** y tenés tu copia: cambiás lo que quieras, elegís el diseño '
             + '(Revista, Simple o Técnico), lo imprimís o lo publicás. Las respuestas quedan solo para vos.',
      },
    ],
  },
  {
    // Cuadernillos (specs/cuadernillo-ia.spec.md): la primera vez que se abre el editor.
    id: 'cuadernillo-editor',
    desde: '2026-12-05',
    hasta: null,
    titulo: 'Editor de cuadernillos',
    para: 'Docentes con Ideas y la opción Cuadernillos',
    roles: ['teacher', 'jefe', 'jefetaller', 'directivo', 'admin'],
    modulo: 'ideas',
    opcion: 'cuadernillo',
    pantalla: /^\/cuadernillos\/[0-9a-f]{24}\/?$/,
    pasos: [
      {
        donde: '#ceHojas .pz[data-e]',
        titulo: 'Tocá cualquier parte para cambiarla',
        texto: 'Al tocar un ejercicio, un texto o un dibujo aparece el panel de la derecha: lo editás a mano, '
             + 'cambiás el tamaño, o le pedís ayuda a la **IA** (sumar preguntas, cambiar el tipo, simplificar…).',
      },
      {
        donde: '#ceDeshacer',
        titulo: 'Agregá lo que quieras y deshacé sin miedo',
        texto: 'Pasá por encima de cualquier parte y tocá **«+ Agregar aquí»**: texto, tu foto, una **imagen guardada** de los libros, dibujo, separador, '
             + 'recuadro, tabla, ejercicio o un pedido a la IA. Todo se guarda solo; si algo no te gusta, **Deshacer**.',
      },
    ],
  },
  {
    // Cuadernillos, Ampliación 2 §4 y §5: versiones y ediciones del docente y del alumno.
    id: 'cuadernillo-versiones',
    desde: '2026-12-05',
    hasta: null,
    titulo: 'Versiones y edición del docente',
    para: 'Docentes con Ideas y la opción Cuadernillos',
    roles: ['teacher', 'jefe', 'jefetaller', 'directivo', 'admin'],
    modulo: 'ideas',
    opcion: 'cuadernillo',
    pantalla: /^\/cuadernillos\/[0-9a-f]{24}\/?$/,
    pasos: [
      {
        donde: '#ceVersiones',
        titulo: 'Todo queda guardado en versiones',
        texto: 'Cada cambio tuyo o de la IA queda como una **versión**. Podés guardar una con nombre («Antes del examen»), '
             + 'mirar cualquiera y **volver** a ella. Si la biblioteca suma algo nuevo, te avisa y lo sumás sin perder lo tuyo.',
      },
      {
        donde: '#ceClave',
        titulo: 'Dos ediciones: la tuya y la del alumno',
        texto: 'El **PDF docente** trae las respuestas, las **notas para el docente** y lo marcado «Solo para el docente». '
             + 'El **PDF alumno** no: es lo que se publica en la materia.',
      },
    ],
  },
  {
    // Bloques nuevos, logo y «Encuadernar» (specs/cuadernillo-ia.spec.md, Ampliación 3).
    id: 'cuadernillo-bloques-encuadernar',
    desde: '2026-12-06',
    hasta: null,
    titulo: 'Columnas, línea de tiempo y encuadernar',
    para: 'Docentes con Ideas y la opción Cuadernillos',
    roles: ['teacher', 'jefe', 'jefetaller', 'directivo', 'admin'],
    modulo: 'ideas',
    opcion: 'cuadernillo',
    pantalla: /^\/cuadernillos\/[0-9a-f]{24}\/?$/,
    pasos: [
      {
        donde: '#ceHojas',
        titulo: 'Tres bloques nuevos',
        texto: 'Con el **+** entre dos partes ahora podés agregar **Columnas** (2 o 3 tarjetas lado a lado), una **Línea de tiempo** '
             + '(horizontal para los pasos de una clase, vertical para una historia) y una **Lista para tildar**.',
      },
      {
        donde: '#ceClave',
        titulo: 'Para imprimir y anillar',
        texto: 'Al abrir el PDF, tocá **Encuadernar**: el margen grande queda del lado del lomo en cada hoja (alternado en pares e impares) '
             + 'para pasar el anillo. Imprimí doble faz. El logo de la escuela va en la carátula y de fondo en el índice y en cada capítulo.',
      },
    ],
  },
  {
    // Inglés con IA, V1 (specs/ingles-ia-voz.spec.md, Ampliación V). Solo se ve en una materia de
    // Inglés: en las demás la solapa no existe y el paso no tiene qué iluminar (D2-3).
    id: 'ingles-camino',
    desde: '2026-12-09',
    hasta: null,
    titulo: 'Inglés: el camino de lecciones',
    para: 'Docentes de Inglés habilitadas',
    roles: ['teacher', 'jefe', 'jefetaller', 'directivo', 'admin'],
    modulo: 'ingles',
    pantalla: /^\/courses\/[0-9a-f]{24}\/?$/,
    pasos: [
      {
        donde: '.tab[data-tab="ingles"]',
        titulo: 'Inglés, estilo Duolingo',
        texto: 'En la solapa **Inglés** armás **unidades**: una lista de palabras con su imagen y una frase de ejemplo. '
             + 'Con eso se arman solas las lecciones del camino de tus alumnos: tocar la imagen, escuchar y elegir, ordenar '
             + 'la frase, completar y unir pares, con XP, racha, vidas y ranking.',
      },
      {
        donde: '.tab[data-tab="ingles"]',
        titulo: 'Imágenes y frases con ayuda',
        texto: 'En cada palabra podés tocar la imagen para **Dibujar con IA** o **subir una tuya**, y **Sugerir frases** completa '
             + 'las que faltan. A la IA solo le llegan las palabras. En **Progreso del curso** ves quién practicó y qué palabras les cuestan.',
      },
    ],
  },
  {
    // Base de conocimiento (specs/base-conocimiento.spec.md): la primera vez que se abre la página.
    id: 'base-conocimiento',
    desde: '2026-12-05',
    hasta: null,
    titulo: 'Base de conocimiento',
    para: 'Docentes con Ideas y la opción Base de conocimiento',
    roles: ['teacher', 'jefe', 'jefetaller', 'directivo', 'admin'],
    modulo: 'ideas',
    opcion: 'base',
    pantalla: /^\/base\/?$/,
    pasos: [
      {
        donde: '#bcForm',
        titulo: 'Preguntá o buscá',
        texto: 'Escribí una pregunta: la IA responde con lo que dicen **tus archivos, los libros de la escuela y el DCP**, '
             + 'y cada dato lleva un número que te lleva a la **página** de donde sale.',
      },
      {
        donde: '#bcTabMios',
        titulo: 'Subí tus propios archivos',
        texto: 'En **Mis archivos** subís libros, apuntes o guías (hasta 500 MB). **Los ves solo vos**: ni otros docentes ni el directivo. '
             + 'No subas entregas ni datos de alumnos.',
      },
    ],
  },
  {
    // Aspecto 2027 (2026-12-09): cada materia con su color y su icono por defecto.
    id: 'aspecto-2027',
    desde: '2026-12-09',
    hasta: null,
    titulo: 'Nuevo aspecto: un color para cada materia',
    para: 'Docentes',
    roles: ['teacher', 'jefe', 'jefetaller', 'directivo', 'admin'],
    pantalla: /^\/courses\/[0-9a-f]{24}\/?$/,
    pasos: [
      {
        donde: '.header-customize-btn',
        titulo: 'Un color para cada materia',
        texto: 'Ahora cada materia trae **su propio color y su icono**, y tus alumnos la reconocen de un vistazo, '
             + 'también en el celular. Si preferís otro color o una foto, cambialo con **Personalizar**.',
      },
    ],
  },
  {
    // Reloj de control de personal (specs/control-personal-zkteco.spec.md). Solo con la opción prendida.
    id: 'reloj-zkteco',
    desde: '2026-12-09',
    hasta: null,
    titulo: 'Las entradas llegan del reloj',
    para: 'Secretaria, Directivo y Admin con el reloj',
    roles: ['secretaria', 'directivo', 'admin'],
    modulo: 'presentismo',
    opcion: 'reloj',
    pantalla: /^\/secretaria\/presentismo\/?$/,
    pasos: [
      {
        donde: '#rlSegReloj',
        titulo: 'Las entradas llegan del reloj',
        texto: 'Cuando el reloj de la entrada está conectado, la entrada y la salida de cada persona llegan solas: las '
             + 'marca la **huella** al lado de la hora. Lo que corregís a mano manda. En **Reloj** ves si está conectado, '
             + 'si tiene la hora corrida y las **fichadas sin dueño**, para elegir una vez de quién es cada número.',
      },
    ],
  },
  {
    // Cuadernillos con el material del profe (specs/cuadernillo-fuentes.spec.md): avisa que lo que el docente
    // adjunta en sus actividades puede aparecer recortado, con su nombre, en el cuadernillo de la materia.
    id: 'cuadernillo-material-profe',
    desde: '2026-12-09',
    hasta: null,
    titulo: 'Tu material en el cuadernillo',
    para: 'Docentes con Ideas y la opción Cuadernillos',
    roles: ['teacher', 'jefe', 'jefetaller'],
    modulo: 'ideas',
    opcion: 'cuadernillo',
    pantalla: /^\/courses\/[0-9a-f]{24}\/?$/,
    pasos: [
      {
        donde: '.tab[data-tab="ideas"]',
        titulo: 'Tu material en el cuadernillo',
        texto: 'Los cuadernillos nuevos de tu materia usan **primero lo que vos diste en tus actividades** (guías, TP, '
             + 'evaluaciones): los ejercicios y figuras aparecen **recortados tal cual, con tu nombre**. '
             + 'Las entregas de los alumnos y tus archivos privados nunca se usan.',
      },
    ],
  },
  {
    // Notas de actualidad en los cuadernillos (specs/cuadernillo-fuentes.spec.md, C2).
    id: 'cuadernillo-notas-actualidad',
    desde: '2026-12-09',
    hasta: null,
    titulo: 'Notas de actualidad en el cuadernillo',
    para: 'Docentes con Ideas y la opción Cuadernillos',
    roles: ['teacher', 'jefe', 'jefetaller'],
    modulo: 'ideas',
    opcion: 'cuadernillo',
    pantalla: /^\/courses\/[0-9a-f]{24}\/?$/,
    pasos: [
      {
        donde: '.tab[data-tab="ideas"]',
        titulo: 'En la actualidad',
        texto: 'Algunos cuadernillos traen un recuadro **«En la actualidad»** con una nota de un sitio de confianza '
             + '(título, bajada y primer párrafo, con fuente, fecha y enlace) y una pregunta **«Para pensar»**. '
             + 'En tu edición podés cambiar la pregunta, moverlo o quitarlo.',
      },
    ],
  },
  {
    // Plantillas interactivas para docentes, prendidas por escuela (specs/encuesta-etapa1.spec.md, E1-C).
    // Pedido de la encuesta 2026: «hay muy pocas opciones» en el formato de tareas.
    id: 'plantillas-docente',
    desde: '2026-12-23',
    hasta: null,
    titulo: 'Tareas que se corrigen solas',
    para: 'Docentes de escuelas con Plantillas para docentes',
    roles: ['teacher', 'jefe', 'jefetaller'],
    modulo: 'plantillas_docente',
    pantalla: /^\/activities\/new\/?$/,
    pasos: [
      {
        donde: '#templateCard',
        titulo: 'Usar una plantilla',
        texto: 'Además de pedir un archivo, ahora podés elegir una **plantilla interactiva**: opción múltiple, '
             + 'verdadero o falso, unir o completar. El alumno responde en la plataforma y **se corrige sola**.',
      },
    ],
  },
  {
    // Asistencia de cada clase en vivo (specs/encuesta-etapa2.spec.md). Pedido de la encuesta 2026.
    id: 'asistencia-clases-en-vivo',
    desde: '2026-12-23',
    hasta: null,
    titulo: 'Asistencia de cada clase en vivo',
    para: 'Preceptores',
    roles: ['preceptor'],
    pantalla: /^\/preceptor\/en-vivo\/?$/,
    pasos: [
      {
        donde: '#nvClasesHoy',
        titulo: 'Quién estuvo en cada clase',
        texto: 'Acá ves **clase por clase** quién entró, quién llegó tarde y quién no entró, según la sala. '
             + 'Los docentes **ya no tienen que mandarte capturas**. La asistencia oficial la seguís confirmando vos.',
      },
    ],
  },
];

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

// NV-09: una entrada mal cargada no llega a producción. Se valida al arrancar.
function validarNovedades(lista, { roles = ROLES, modulos = MODULOS_BY_ID } = {}) {
  const ids = new Set();
  for (const n of lista) {
    const quien = `config/novedades.js: la novedad "${n && n.id}"`;
    if (!n || typeof n.id !== 'string' || !/^[a-z0-9-]{2,40}$/.test(n.id)) throw new Error(`${quien} necesita un id de 2 a 40 letras minúsculas, números o guiones`);
    if (ids.has(n.id)) throw new Error(`${quien} tiene el id repetido`);
    ids.add(n.id);
    if (!FECHA.test(n.desde || '')) throw new Error(`${quien} necesita "desde" como AAAA-MM-DD`);
    if (n.hasta != null && !FECHA.test(n.hasta)) throw new Error(`${quien} tiene "hasta" mal escrito`);
    if (!Array.isArray(n.roles) || !n.roles.length) throw new Error(`${quien} necesita al menos un rol`);
    for (const r of n.roles) if (!roles.includes(r)) throw new Error(`${quien} tiene un rol que no existe: ${r}`);
    if (n.modulo != null && !modulos[n.modulo]) throw new Error(`${quien} tiene un módulo que no existe: ${n.modulo}`);
    if (n.opcion != null && !(n.modulo && (modulos[n.modulo].opciones || []).some(o => o.id === n.opcion))) throw new Error(`${quien} tiene una opción que no existe: ${n.opcion}`);
    if (!(n.pantalla instanceof RegExp)) throw new Error(`${quien} necesita "pantalla" como expresión regular`);
    if (!Array.isArray(n.pasos) || !n.pasos.length) throw new Error(`${quien} necesita al menos un paso`);
    for (const p of n.pasos) {
      if (!p || !p.titulo || !p.texto) throw new Error(`${quien} tiene un paso sin título o sin texto`);
      if (p.donde != null && typeof p.donde !== 'string') throw new Error(`${quien} tiene un "donde" que no es un selector`);
    }
  }
  return true;
}
validarNovedades(NOVEDADES);

const POR_ID = Object.fromEntries(NOVEDADES.map(n => [n.id, n]));

// D2, pasos 1 y 2: el rol y el módulo, y que esté en fecha. `hoy` es 'YYYY-MM-DD'.
function corresponde(nov, { user, school, hoy }) {
  if (!nov || !user) return false;
  if (!nov.roles.includes(user.role)) return false;
  if (typeof nov.soloSi === 'function' && !nov.soloSi(user)) return false;
  if (hoy && (hoy < nov.desde || (nov.hasta && hoy > nov.hasta))) return false;
  if (nov.modulo && !moduloActivoPara(school, user, nov.modulo)) return false;
  if (nov.opcion && !opcionActiva(school, nov.modulo, nov.opcion)) return false;
  return true;
}

const entradaDe = (user, id) => ((user && user.novedadesVistas) || []).find(e => e && e.id === id) || null;

// RN-3b: pendiente = nunca la vio, o pidió volver a verla.
function pendiente(nov, user) {
  const e = entradaDe(user, nov.id);
  return !e || !!e.repetidaEn;
}

// Lo que va al navegador para ESTA página: las que corresponden, están pendientes y son de esta
// pantalla, de la más vieja a la más nueva (D3, de a una). Sin RegExp ni roles: solo lo visual.
function novedadesPara({ user, school, ruta, hoy, impersonando = false, lista = NOVEDADES }) {
  if (!user || impersonando) return [];
  return lista
    .filter(n => n.pantalla.test(ruta || '') && corresponde(n, { user, school, hoy }) && pendiente(n, user))
    .sort((a, b) => (a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : 0))
    .map(n => ({ id: n.id, pasos: n.pasos.map(p => ({ donde: p.donde || null, titulo: p.titulo, texto: p.texto })) }));
}

// Mi perfil (D8): ¿cuántas novedades le corresponden a esta persona, vistas o no?
const queLeCorresponden = ({ user, school, hoy, lista = NOVEDADES }) =>
  lista.filter(n => corresponde(n, { user, school, hoy }));

module.exports = { NOVEDADES, POR_ID, validarNovedades, corresponde, pendiente, entradaDe, novedadesPara, queLeCorresponden };
