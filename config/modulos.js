// Catálogo ÚNICO de los módulos OPCIONALES: funcionalidades completas que una escuela puede
// tener prendidas o apagadas, y que no existen para la que no las usa.
//
// Es el hermano de config/sections.js y sigue su misma filosofía —una sola lista que leen la
// pantalla, el enforcement y la configuración— pero resuelve una pregunta distinta:
//
//   config/sections.js  →  "¿este ROL ve esta solapa?"      restrictivo y FAIL-OPEN
//   config/modulos.js   →  "¿esta ESCUELA tiene esto?"      aditivo y FAIL-CLOSED
//
// La diferencia de default no es un detalle. Las solapas existen para todos y la escuela
// solo puede QUITARLAS, así que lo que no está denegado pasa. Un módulo opcional es al
// revés: no existe hasta que alguien lo prende, y una escuela que nunca oyó hablar de
// reservas de recursos no tiene que ver la solapa ni que la ruta le conteste algo.
//
// QUIÉN LO PRENDE: el superadmin, desde /superadmin/schools. Vive en School.modules, FUERA
// de School.settings, y por el mismo motivo que rolePermissions y soeAccess (ver los
// comentarios largos en models/School.js): `settings` lo edita el ADMIN de la escuela desde
// /admin/tasks, y el admin no puede ser quien se habilita a sí mismo un módulo. Son dos
// dueños distintos, dos campos distintos.
//
// Campos de cada módulo:
//   id         lo que se guarda en School.modules. NO cambiarlo nunca aunque cambie el label.
//   label      nombre visible.
//   icon       material symbol.
//   descripcion una línea, la que lee el superadmin al decidir si prenderlo.
//   localsKey  el nombre de la variable de res.locals que publica si está prendido. Tiene que
//              coincidir con el campo `flag` de las secciones del módulo en config/sections.js
//              (ahí se compara `res.locals[flag] === false` para esconder la solapa).
//   secciones  las claves de config/sections.js que este módulo trae. Sirve para que, al
//              apagarlo, se entienda qué solapas desaparecen.
//   opciones   [{ id, label, descripcion }] interruptores DENTRO del módulo que también prende el
//              superadmin (se guardan en School.modules.<id>.<opcion>, Boolean). Leerlas con
//              opcionActiva(): sin el módulo prendido, ninguna opción vale.
//   alcance    'escuela'         → la escuela lo prende y vale para TODOS los que corresponda.
//              'escuela+persona' → la escuela lo prende Y ADEMÁS elige a qué personas.
//              Ausente equivale a 'escuela', que es como se comportaban los módulos antes de
//              que existiera este campo.
//
// ⚠️ Un módulo se agrega acá recién CUANDO SU CÓDIGO EXISTE. Listar uno que todavía no está
// implementado le daría al superadmin un interruptor que no prende nada, que es peor que no
// tener el interruptor.
const MODULOS = [
  {
    id:          'recursos',
    label:       'Recursos y reservas',
    icon:        'event_seat',
    localsKey:   'recursosEnabled',
    descripcion: 'Calendario de la sala de computación, netbooks y demás recursos, con pedido '
               + 'del docente y aprobación del administrativo.',
    secciones:   ['admin_recursos', 'app_reservas'],
    alcance:     'escuela',
  },
  {
    id:          'transmision',
    label:       'Transmisión en vivo',
    icon:        'cast',
    localsKey:   'transmisionEnabled',
    descripcion: 'La o el docente transmite voz, pantalla y cámara dentro de la sala en vivo '
               + 'de su materia. Se habilita docente por docente.',
    // Sin solapas propias A PROPÓSITO: la transmisión vive adentro de la solapa "En vivo", que
    // ya existe y ya tiene resueltos sus permisos por rol en config/sections.js. Un módulo con
    // `secciones: []` es legítimo — significa "agrega capacidades, no pantallas".
    secciones:   [],
    // El eje nuevo. Ver D10 de specs/transmision-en-vivo.spec.md: la transmisión consume el
    // puerto de salida de TODAS las escuelas del servidor, así que lo sensato es arrancar con
    // dos o tres docentes y mirar qué pasa, no repartirla de golpe.
    alcance:     'escuela+persona',
    // La pregunta que encabeza la lista de docentes en /superadmin/schools → editar.
    preguntaPersonas: '¿Quiénes pueden transmitir?',
  },
  {
    // La mitad barata de la transmisión: SOLO la voz. Ver specs/sala-hablar.spec.md.
    //
    // Es un módulo aparte y no una opción de `transmision` por decisión del usuario
    // (2026-09-23): Hablar cuesta ~6 veces menos que el video a 180p, y es razonable querer la
    // voz para todos los docentes y el video para dos o tres. Con un solo módulo eso no se
    // puede expresar. Comparte TODO lo demás con la transmisión: el proceso de medios, el
    // ticket, el túnel /rtc y el gobernador.
    id:          'hablar',
    label:       'Hablar en la sala',
    icon:        'mic',
    localsKey:   'hablarEnabled',
    descripcion: 'La o el docente habla por voz en la sala en vivo, y puede habilitar a los '
               + 'alumnos para que hablen pulsando un botón. Se habilita docente por docente.',
    secciones:   [],
    // Mismo eje que la transmisión, y con la misma sutileza: se le pregunta a quien ABRE la
    // voz (el docente), nunca al alumno que escucha o que pulsa para hablar.
    alcance:     'escuela+persona',
    preguntaPersonas: '¿Qué docentes pueden hablar en la sala?',
  },
  {
    id:          'verificacion',
    label:       'Verificación de contacto',
    icon:        'verified',
    localsKey:   'verificacionEnabled',
    descripcion: 'Cada persona confirma su correo (por enlace o código) y su celular desde su '
               + 'perfil, y la escuela ve quién es contactable de verdad.',
    // Sin solapas propias, mismo caso que la transmisión: los botones viven en "Mi perfil" —que
    // ya existe para todos los roles— y los chips en las pantallas de usuarios que ya existen.
    secciones:   [],
    // Alcance de ESCUELA y no 'escuela+persona': verificar no consume ningún recurso compartido
    // ni hay razón para dárselo a unos docentes sí y a otros no. El segundo eje que sí tiene
    // esta feature es otro y no se configura acá — es que la verificación NUNCA bloquea a nadie
    // (ver D1 de specs/verificacion-de-contacto.spec.md).
    //
    // ⚠️ Prenderlo con los dos canales en 'off' (config/verificacion.js) deja los chips y la
    // verificación asistida —que es útil por sí sola— pero sin botón de "mandame un código".
    // El botón no se dibuja si el canal no puede mandar: un botón que no hace nada es peor que
    // no tener el botón.
    alcance:     'escuela',
  },
  {
    // Libro de temas digital (specs/libro-de-temas.spec.md). Una solapa "Libro" dentro de cada
    // materia para el docente, y la revisión para secretaria/directivo.
    id:          'libro',
    label:       'Libro de temas',
    icon:        'menu_book',
    localsKey:   'libroEnabled',
    descripcion: 'Cada docente lleva el libro de temas de sus materias (una fila por módulo, armada '
               + 'con el horario), y secretaría y dirección lo revisan y visan.',
    secciones:   ['secretaria_libro'],
    alcance:     'escuela',
    opciones: [
      { id: 'ia', label: 'Ayuda con IA para redactar',
        descripcion: 'Botón "Ayudame a redactar" en cada fila. Usa una API de texto externa (DeepSeek); '
                   + 'no se envían datos de alumnos. Necesita LIBRO_IA_API_KEY en el servidor.' },
    ],
  },
  {
    // Presentismo del personal (specs/presentismo.spec.md): marca en el establecimiento,
    // presente virtual, licencias, suplencias, la línea del día y el rol Celador.
    id:          'presentismo',
    label:       'Presentismo del personal',
    icon:        'how_to_reg',
    localsKey:   'presentismoEnabled',
    descripcion: 'Secretaría marca quién está en la escuela, carga licencias y suplencias; cada '
               + 'persona ve su línea del día (entrada y salida). Habilita el rol Celador.',
    secciones:   ['secretaria_presentismo'],
    alcance:     'escuela',
    opciones: [
      { id: 'reloj', label: 'Reloj de control (ZKTeco)',
        descripcion: 'Las entradas y salidas llegan del reloj de la escuela (specs/control-personal-zkteco.spec.md). '
                   + 'El directivo registra el reloj desde Presentismo → Reloj.' },
    ],
  },
  {
    // Ideas con IA (specs/ideas-con-ia.spec.md) + motor de documentos (specs/motor-documentos.spec.md).
    id:          'ideas',
    label:       'Ideas con IA',
    icon:        'lightbulb',
    localsKey:   'ideasEnabled',
    descripcion: 'Solapa "Ideas" en cada materia: perfil del programa y lo ya dado, y la IA arma '
               + 'actividades completas (consignas, rúbrica y clave). Se habilita docente por docente.',
    secciones:   [],
    alcance:     'escuela+persona',
    preguntaPersonas: '¿Qué docentes pueden pedir ideas?',
    opciones: [
      { id: 'cuadernillo', label: 'Cuadernillos',
        descripcion: 'Biblioteca de cuadernillos por materia (los importa el superadministrador) y editor por bloques '
                   + 'para que cada docente arme su versión e imprima o publique (specs/cuadernillo-ia.spec.md).' },
      { id: 'base', label: 'Base de conocimiento',
        descripcion: 'Cada docente sube sus archivos (solo los ve él) y busca en ellos, en los libros de la escuela y en el DCP; '
                   + 'la IA responde citando archivo y página (specs/base-conocimiento.spec.md).' },
    ],
  },
  {
    // Inglés con IA (specs/ingles-ia-voz.spec.md). V1: el camino visual estilo Duolingo, sin voz.
    // La IA de voz (y su interruptor) se suman cuando exista su código.
    id:          'ingles',
    label:       'Inglés con IA',
    icon:        'translate',
    localsKey:   'inglesEnabled',
    descripcion: 'Solapa "Inglés" en las materias de Inglés: la docente arma unidades con palabras e '
               + 'imágenes, y los alumnos avanzan por un camino de lecciones con XP, racha, vidas y ranking.',
    secciones:   [],
    // Se le pregunta a la DOCENTE; los alumnos de su materia lo ven si ella está habilitada.
    alcance:     'escuela+persona',
    preguntaPersonas: '¿Qué docentes de Inglés lo usan?',
  },
  {
    // Plantillas interactivas para docentes (specs/encuesta-etapa1.spec.md, E1-C). Antes solo se
    // prendían con la variable TASK_TEMPLATES_TEACHER_ENABLED, para todas las escuelas a la vez; la
    // variable sigue valiendo (services/actividadAbierta.js → plantillasParaDocentes).
    id:          'plantillas_docente',
    label:       'Plantillas para docentes',
    icon:        'quiz',
    localsKey:   'plantillasDocenteEnabled',
    descripcion: 'En «Nueva tarea», el docente puede usar las plantillas interactivas que aceptó la escuela '
               + '(opción múltiple, verdadero o falso, unir, completar), que se corrigen solas.',
    secciones:   [],
    alcance:     'escuela',
  },
  {
    // Preguntas que arma el docente (specs/encuesta-etapa3.spec.md, E3-C): el mismo runner y
    // corrector de las plantillas, pero las preguntas las escribe el docente al crear la actividad.
    id:          'preguntas_docente',
    label:       'Preguntas en la plataforma',
    icon:        'checklist',
    localsKey:   'preguntasDocenteEnabled',
    descripcion: 'En «Nueva actividad», el docente puede armar preguntas para que el alumno responda en la '
               + 'plataforma: opción múltiple, verdadero o falso, unir, completar y respuesta escrita.',
    secciones:   [],
    alcance:     'escuela',
  },
  {
    // Material de la materia (specs/encuesta-etapa4.spec.md, E4-A): apuntes y archivos de consulta
    // en una solapa propia, por unidad, sin crear una actividad.
    id:          'material',
    label:       'Material de la materia',
    icon:        'folder_open',
    localsKey:   'materialEnabled',
    descripcion: 'Una solapa «Material» en cada materia: el docente sube apuntes, imágenes y vínculos por unidad, '
               + 'sin crear una actividad, y ve cuántos alumnos abrieron cada uno.',
    secciones:   [],
    alcance:     'escuela',
  },
];

const MODULOS_BY_ID = Object.fromEntries(MODULOS.map(m => [m.id, m]));

// ¿Esta escuela tiene prendido este módulo?
//
// FAIL-CLOSED, al revés que isDenied() de config/sections.js: sin escuela, sin campo, con el
// id equivocado o con la base a medio migrar, la respuesta es NO. Es lo correcto para algo
// que no existía hasta que alguien lo prendió: el error se ve como "la solapa no aparece",
// que se arregla prendiéndola, y nunca como "una escuela vio algo que no le correspondía".
//
// `school` es el doc plano que server.js deja en res.locals.school (viene de un .lean(), así
// que es un objeto común y no un documento de Mongoose).
function moduloActivo(school, id) {
  if (!MODULOS_BY_ID[id]) return false;
  if (!school) return false;
  return school.modules?.[id]?.enabled === true;
}

// ¿Esta PERSONA puede usar este módulo?
//
// Es el segundo eje, y NO reemplaza a moduloActivo(): lo compone. Primero tiene que estar
// prendido para la escuela; recién después se mira la lista de personas.
//
// ⭐ LA SUTILEZA QUE HAY QUE ENTENDER O LA FEATURE QUEDA AL REVÉS: en `transmision` esta
// pregunta se le hace a QUIEN EMITE, nunca a quien mira. Si se le hiciera al que mira, cada
// alumno tendría que estar en la lista para poder ver a su profesora, que es absurdo. Para el
// alumno la transmisión simplemente está prendida o no está, y eso ya lo dice el estado de la
// sala. Ver D10 de specs/transmision-en-vivo.spec.md.
//
// FAIL-CLOSED igual que su hermana, y con un motivo extra: sin `user` la respuesta es NO. Un
// llamado sin usuario es un bug de quien llama, y el default seguro es no habilitar a nadie.
function moduloActivoPara(school, user, id) {
  if (!moduloActivo(school, id)) return false;

  const mod = MODULOS_BY_ID[id];
  // Un módulo de un solo eje ya contestó todo lo que tenía que contestar.
  if (mod.alcance !== 'escuela+persona') return true;

  const cfg = school.modules[id];
  if (cfg.alcance === 'todos') return true;

  // 'lista' (el default): hay que estar adentro. Sin usuario, no.
  if (!user?._id) return false;
  return (cfg.personas || []).some(p => String(p) === String(user._id));
}

// Qué pueden hacer los alumnos de esta escuela en las videollamadas
// (specs/videollamadas-permisos.spec.md). Sin el campo, lo de antes: hablar y cámara con la
// palabra sí, grilla no, nadie bloqueado.
function alumnosEnVideollamadas(school) {
  const a = (school && school.modules && school.modules.transmision && school.modules.transmision.alumnos) || {};
  return {
    hablar: a.hablar !== false,
    camara: a.camara !== false,
    grilla: a.grilla === true,
    bloqueados: (a.bloqueados || []).map(String),
  };
}

// ¿Esta opción del módulo está prendida? Exige el módulo prendido (fail-closed).
function opcionActiva(school, id, opcion) {
  const mod = MODULOS_BY_ID[id];
  if (!mod || !(mod.opciones || []).some(o => o.id === opcion)) return false;
  return moduloActivo(school, id) && school.modules[id][opcion] === true;
}

// Los ids de los módulos prendidos, para pintar el resumen de la escuela.
const modulosActivos = (school) => MODULOS.filter(m => moduloActivo(school, m.id)).map(m => m.id);

module.exports = { MODULOS, MODULOS_BY_ID, moduloActivo, opcionActiva, moduloActivoPara, modulosActivos, alumnosEnVideollamadas };
