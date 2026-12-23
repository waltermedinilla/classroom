const mongoose = require('mongoose');

// Sub-schema para una calificación individual de un alumno en esta actividad
const gradeSchema = new mongoose.Schema({
  student:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // Nota asignada por el docente. NO es required: el docente puede dejar una devolución
  // escrita sin poner nota todavía (y antes eso se perdía en silencio, ver el fix del
  // 2026-08-13). points == null significa "hay devolución pero no hay nota":
  // todo lo que cuenta "calificados" debe filtrar por points != null, no por grades.length.
  points:   { type: Number, default: null, min: 0 },
  feedback: { type: String, default: '' },             // Comentario escrito del docente al alumno
  gradedAt: { type: Date, default: Date.now },         // Fecha en que se calificó
  // true = el docente la puso (o editó) manualmente vía POST /:id/grade
  // false = la puso el autocalificador (actividades con templateSnapshot)
  // Se usa en el reenvío del alumno para NO pisar overrides manuales del docente.
  // Default true: los grades históricos existentes se leen como "manuales", que
  // es exactamente lo que eran (no había autocalificador antes).
  manual:   { type: Boolean, default: true },
  // Cuándo esta corrección se le PUBLICÓ al alumno. Tres valores y los tres significan algo
  // distinto — es la misma regla de `keepFiles` (AUSENTE ≠ VACÍO) de la spec de edición:
  //
  //   ausente (undefined) → la nota es anterior a esta feature: está DEVUELTA. El alumno la
  //                         viene viendo desde el día que se la pusieron y no puede dejar de
  //                         verla porque nosotros estrenemos un campo.
  //   null                → BORRADOR. El docente la guardó y todavía no la devolvió.
  //   Date                → devuelta, y cuándo.
  //
  // ⚠️ NO LLEVA `default`, y eso es lo único que impide el peor desenlace de la feature de
  // corrección (specs/correccion-de-entregas.spec.md, RN-22): con `default: null`, el
  // próximo Activity.findById() materializa null en las miles de notas ya cargadas y TODAS
  // las notas de la escuela desaparecen de la vista del alumno — el día del deploy, y otra
  // vez el día que alguien restaure un backup anterior a la feature. Una migración no lo
  // cubriría: el backup de julio no la trae. La protección tiene que ser la semántica del
  // campo, y quien la lee es Correccion.estaDevuelta() (public/js/correccion.js).
  returnedAt: { type: Date },
});

// Sub-schema para un adjunto (archivo o enlace) agregado por el docente al crear la actividad
const attachmentSchema = new mongoose.Schema({
  type: { type: String, enum: ['file', 'link'], required: true },
  name: { type: String, required: true },  // Nombre visible (nombre original del archivo o label del link)
  url:  { type: String, required: true },  // Ruta pública (/archivos/...) o URL externa
  mime: { type: String, default: '' },
}, { _id: false }); // Sin _id propio; los adjuntos se identifican por su url

// Snapshot inmutable de la plantilla al momento de instanciar la actividad.
// Copiamos las preguntas COMPLETAS (con respuestas correctas) acá para que si el
// superadmin edita la plantilla después, las entregas de los alumnos sigan siendo
// evaluadas contra el enunciado que efectivamente vieron.
const templateSnapshotSchema = new mongoose.Schema({
  templateId: { type: mongoose.Schema.Types.ObjectId, ref: 'ActivityTemplate' },
  // Timestamp de la plantilla al momento del snapshot (para trazabilidad de "qué versión estás viendo")
  templateUpdatedAt: { type: Date },
  questions: [{ type: mongoose.Schema.Types.Mixed }],
}, { _id: false });

const activitySchema = new mongoose.Schema({
  // Curso al que pertenece esta actividad (requerido para filtrar por curso)
  course:  { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  // Docente que creó la actividad (siempre el owner del curso)
  author:  { type: mongoose.Schema.Types.ObjectId, ref: 'User',   required: true },
  title:   { type: String, required: [true, 'El título es requerido'], trim: true },
  description: { type: String, default: '', trim: true },
  // Fecha límite de entrega; null = sin fecha límite
  dueDate: { type: Date, default: null },
  // Fecha desde la que la actividad es visible para los alumnos; por defecto ahora mismo
  availableFrom: { type: Date, default: Date.now },
  // Override manual de la visibilidad, el botón de ojo de la tarjeta del docente:
  //   null (o ausente) → automático: visible cuando availableFrom <= ahora
  //   true             → visible ya, aunque availableFrom sea futura
  //   false            → oculta, aunque availableFrom ya haya pasado
  // Los documentos anteriores a la feature no tienen el campo y se leen como automático,
  // así que nada de lo ya cargado cambia de comportamiento. La regla que combina este campo
  // con availableFrom vive en un solo lugar: public/js/visibilidadActividad.js.
  visibleOverride: { type: Boolean, default: null },
  // Puntaje máximo; null = sin calificación numérica
  points:  { type: Number, default: null, min: 0 },
  // Array de calificaciones; cada alumno tiene como máximo una entrada (upsert en la ruta /grade)
  grades:  [gradeSchema],
  // Array de adjuntos del docente (archivos + links)
  attachments: [attachmentSchema],
  // Cuándo el docente cambió la consigna (descripción o adjuntos) después de crearla. Lo usa el
  // aviso al alumno que ya había entregado (specs/encuesta-etapa3.spec.md, E3-B). Sin default:
  // las actividades de antes no lo tienen y no muestran aviso.
  consignaEditadaAt: { type: Date },
  // Clasificación de la actividad; afecta el ícono y color de la tarjeta.
  //
  // 'examen' se retiró el 2026-07-29: era indistinguible de 'evaluacion' para el docente y
  // no lo había usado nadie (0 registros en producción, verificado antes del cambio). Los
  // tipos quedan en tres HASTA NUEVO AVISO. Si alguna vez quedara un documento histórico con
  // type:'examen', se LEE sin problema (Mongoose no valida en lectura) pero cualquier
  // activity.save() falla con ValidationError — y eso rompe calificar, editar y recibir
  // entregas. Para eso está migrate-examen-to-evaluacion.js.
  type: { type: String, enum: ['tarea', 'evaluacion', 'tp'], default: 'tarea' },
  // Flag que habilita entregas fuera de término (lo activa/desactiva el docente con toggle-late)
  allowLateSubmissions: { type: Boolean, default: false },
  // Flag que permite al alumno editar su entrega después de la primera vez (lo activa/
  // desactiva el docente con el check "Edición del alumno").
  //
  // Default TRUE desde el 2026-09-04: antes era false y eso congelaba 1350 de las 1852
  // entregas de la base sin que ningún docente lo hubiera decidido — el alumno que subía el
  // archivo equivocado se quedaba con eso puesto (ver specs/edicion-de-la-entrega.spec.md).
  // Ahora el docente lo DESTILDA para congelar una evaluación, que es la decisión que
  // realmente quiere tomar a mano.
  //
  // Este flag ya NO alcanza para decidir si el alumno puede editar: la regla completa vive
  // en public/js/edicionEntrega.js y cierra la edición igual cuando el docente corrigió o
  // cuando venció el plazo. Los documentos SIN el campo se leen como marcados.
  allowResubmission: { type: Boolean, default: true },
  // Presente solo si la actividad fue instanciada desde una plantilla del gestor
  // (ver services/autoGrader.js para la evaluación). Actividades "clásicas" no lo llevan.
  templateSnapshot: { type: templateSnapshotSchema, default: undefined },
}, { timestamps: true });

// Índices usados por el panel directivo (tasa de entrega, actividades vencidas sin calificar)
// y por las queries frecuentes de listado en /activities/course/:id
activitySchema.index({ course: 1, availableFrom: 1 });
activitySchema.index({ course: 1, dueDate: 1 });

// Producción por AUTOR (no por dueño del curso): lo usan la serie temporal de actividad
// docente del panel directivo (routes/directivo.js, GET /teachers) y getUserActivityStats
// (services/userActivityStats.js) para las columnas Nov/Act/Msg de admin y superadmin.
// Sin este índice, ambos hacen collscan sobre `activities`.
activitySchema.index({ author: 1, createdAt: -1 });

module.exports = mongoose.model('Activity', activitySchema);
