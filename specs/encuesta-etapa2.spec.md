# Encuesta 2026 · Etapa 2: la asistencia de cada clase en vivo, para preceptoría

> **Estado:** APROBADA para empezar (Walter, 23/12/2026: «vamos con la etapa 2»). Sale de la encuesta
> «¿Cómo viste la plataforma?»: José Luis Alcorta pidió «que el preceptor revise la asistencia de cada clase
> en la plataforma y no tener que enviar captura de pantalla después de cada clase» (y Emilse Rojo, en parte).
> Base: `origin/main` v1.0.205. Flujo SDD: spec → tester → implementador → revisor.

## Qué hay hoy

- `/preceptor/en-vivo`: las clases abiertas ahora, con «N de M presentes», y las cerradas de hoy en una línea.
- La toma de asistencia del día (`/preceptor/asistencia/:division`) ya **sugiere** a los que están o estuvieron
  en una clase en vivo hoy (`sugerenciaDeSalas`, services/attendance.js).
- Lo que falta: ver **clase por clase** quién estuvo y cómo, que es lo que hoy el docente manda en capturas.

## Pantalla nueva: «Asistencia de las clases en vivo» (`/preceptor/en-vivo/clases`)

- Se entra desde «En vivo» con el botón «Asistencia de las clases de hoy».
- **Filtros:** día (hoy por defecto, con anterior / siguiente) y curso (los del alcance del preceptor).
- **Lista:** cada clase en vivo del día, por hora de apertura: hora, materia, docente, curso y
  «Estuvieron N de M» (alumnos de la materia con presencia en esa clase / alumnos de la materia).
  Verde si estuvo el 80 % o más, ámbar si menos. Las abiertas dicen «En vivo».
- **Detalle de la clase** (al tocarla): cada alumno de la materia con su estado:
  - «Toda la clase» (verde): entró a tiempo y estuvo hasta el final;
  - «Entró hh:mm» (ámbar): entró más de 10 minutos después de abierta la sala;
  - «Salió a hacer la actividad» (azul): dejó la sala con la materia abierta (`enMateriaAt`);
  - «Se fue hh:mm» (ámbar): dejó de estar más de 10 minutos antes del cierre;
  - «No entró» (rojo): no tiene presencia en esa clase.
  Con los minutos que estuvo en la sala (`msPresente`).
- **«Ir a la toma de asistencia»** lleva a la toma del día de ese curso, donde ya están las sugerencias.
- Aviso fijo: «Es una ayuda: la asistencia oficial la sigue confirmando el preceptor». Nunca marca falta sola.
- Docentes, preceptores y demás personal de la sala no cuentan como alumnos (`STAFF_ROLES`).
- Alcance: solo cursos del preceptor (`req.scopeDivisionIds`); una clase de otro curso da 404.

## Novedad guiada (D6)

Preceptores, en `/preceptor/en-vivo`, sobre el botón nuevo: «Asistencia de cada clase».

## Pruebas (tester)

- AC-01: sin presencia → «No entró».
- AC-02: entró a los 25 minutos → «Entró hh:mm» (tarde); a los 5 → no es tarde.
- AC-03: salió con la materia abierta → «Salió a hacer la actividad».
- AC-04: dejó de estar 20 minutos antes del cierre → «Se fue hh:mm»; en una clase abierta, se mide contra ahora.
- AC-05: el resumen cuenta solo alumnos de la materia, ignora al personal y ordena por apellido.
- AC-06: «Estuvieron N de M» y el color: 80 % o más verde.
- Capturas reales antes/después del preceptor, en PC y en celular.
