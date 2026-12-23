# Encuesta 2026 · Etapa 1: plantillas para docentes, «La abrió» y el horario de cada clase

> **Estado:** APROBADA para empezar (Walter, 23/12/2026: «dale arranca con las etapas, volveme a traer el
> antes y el después»). Sale de la encuesta «¿Cómo viste la plataforma?» (13 respuestas, 22–23/12/2026) y
> de la página «Propuestas de la encuesta: antes y después». Base: `origin/main` v1.0.203.
> Flujo SDD: spec → tester → implementador → revisor. Antes de entregar: capturas reales antes/después por rol.

## E1-A · «La abrió» en la ficha del alumno (preceptoría) — propuesta 2

Pedido (preceptor/a, anónimo): «a los alumnos en virtualidad por escolaridad protegida no podemos
visualizar si ven o abren los archivos subidos en las materias».

- Hoy `/preceptor/students/:id` ya muestra materias, actividades, si entregó y la nota.
- **Se agrega** la columna **«La abrió»**: «Sí · dd/mm hh:mm» (la PRIMERA vez que la abrió, de
  `ActivityView.firstViewedAt`) o «No la abrió». Si la abrió más de una vez: «· N veces».
- **Se agrega «Ver la consigna»** en cada fila: se despliega ahí mismo la consigna y los nombres de los
  adjuntos (solo lectura, sin descargar nada nuevo: los enlaces son los mismos que ve el alumno).
- No se muestra nada más de la actividad (ni entregas de otros alumnos ni correcciones).
- Alcance: el mismo de hoy (solo alumnos de los cursos del preceptor; `alumnoEnAlcance`).

## E1-B · El horario de cada clase (docente y alumno) — propuesta 6

Pedido (Analía Romera): «el horario de cada clase».

- Fuente: `Course.horarioClases` (lo carga Secretaría en `/secretaria/horario` o con «Pasar el horario
  oficial») + la grilla de la escuela (`Horario`). La hora se lee de la grilla, como en la puntualidad.
- **Portada de cada materia:** junto al curso, «Lun 08:00–09:20 · Mié 09:40–11:00». Módulos seguidos del
  mismo día se unen en un solo tramo.
- **Inicio («Materias»):** una tira «Tus clases de hoy» (docente) / «Hoy tenés» (alumno) con las clases
  del día ordenadas por hora; la que está en curso dice «Ahora». Toca y lleva a la materia.
- Sin horario cargado, o sin clases hoy: **no se muestra nada** (ni la tira ni el texto). Nunca un cartel
  de error.
- Día y hora: zona de la escuela (`liveRoom.diaEscolar` / `liveRoom.hora`), lunes = 1.

## E1-C · Plantillas interactivas para docentes, por escuela — propuesta 5 (primera parte)

Pedido (María de los Ángeles Cahiza): «hay muy pocas opciones» en el formato de tareas.

- Ya existen las plantillas de opción múltiple, verdadero o falso, unir y completar, que arma el
  superadmin y acepta cada escuela. Para que el docente las use hoy hace falta la variable
  `TASK_TEMPLATES_TEACHER_ENABLED` del servidor.
- **Se agrega el módulo «Plantillas para docentes»** en `config/modulos.js`: el superadmin lo prende por
  escuela (sin tocar el `.env`). La variable de entorno sigue valiendo como «prendido para todas».
- **Novedad guiada** para docentes en «Nueva tarea», sobre «Usar plantilla» (regla D6).
- Que el docente escriba sus propias preguntas queda para la **Etapa 3**.

## Pruebas (tester)

- HM-01: dos módulos seguidos del mismo día se unen; uno con recreo en medio queda separado.
- HM-02: `textoHorario` ordena por día y usa «Lun Mar Mié Jue Vie Sáb».
- HM-03: una entrada cuya franja ya no existe en la grilla se ignora.
- HM-04: `clasesDeHoy` devuelve solo las del día, ordenadas, y marca «ahora» por minuto.
- HM-05: sin grilla o sin horario → listas vacías.
- AB-01: «La abrió» toma la primera vez y cuenta las veces; sin registro → «No la abrió».
- PD-01: con el módulo prendido para la escuela, `taskTemplatesTeacherEnabled` es verdadero; apagado y sin
  variable de entorno, falso.
- Capturas reales: preceptor (ficha del alumno), docente e alumno (inicio y materia), en PC y celular.
