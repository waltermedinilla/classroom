# Encuesta 2026 · Etapa 3: cargar sin salir de la clase, editar y duplicar, preguntas del docente

> **Estado:** APROBADA para empezar (Walter, 23/12/2026: «dale con la etapa 3»). Sale de la encuesta
> «¿Cómo viste la plataforma?» (propuestas 3, 4 y 5). Base: `origin/main` v1.0.207.

## E3-A · Nueva actividad sin salir de la clase (Emilse Rojo: «no salir del chat si salimos a subir una actividad»)

- Hoy el botón «Crear actividad» de la sala abre el modal de siempre, que **tapa** la sala y el chat.
- Abierto desde la sala, el mismo modal pasa a ser un **panel al costado** (PC) o **abajo** (celular, hasta
  el 70 % de la pantalla): sin fondo oscuro y con la sala detrás usable (se puede leer y escribir en el chat).
- Título «Nueva actividad · sin salir de la clase», línea «La sala y el chat siguen funcionando mientras la
  cargás.» y botón «Publicar y avisar en el chat». El aviso en el chat ya existe (`fromRoom`).
- Abierto desde la solapa Actividades, el modal queda igual que hoy.

## E3-B · Editar los archivos y duplicar (María Eugenia Bravo: «modificar tareas sin armar una nueva»)

- «Editar actividad» muestra los adjuntos actuales con una × para quitar cada uno, y «Subir archivo»,
  «Subir imagen» y «Agregar vínculo» (las mismas rutas de presubida de la creación).
- `PUT /activities/:id` acepta `attachments` (JSON). **Ausente = no se tocan** (los clientes viejos no
  borran nada). Reglas (`services/edicionActividad.js`):
  - un archivo que ya estaba se conserva solo por su URL exacta; uno nuevo tiene que estar en la carpeta de
    esa escuela y esa materia (`/archivos/<escuela>/actividades/<materia>/`) y pasar `esUrlDeAdjunto`;
  - un vínculo tiene que ser `http(s)://`; máximo 20 adjuntos;
  - lo que no cumple corta la edición entera con 400 (nunca se pierde un adjunto en silencio).
- Un archivo quitado se borra del disco solo si ninguna otra actividad lo usa.
- Si cambió la consigna (descripción o adjuntos) se guarda `consignaEditadaAt`. El alumno que **ya había
  entregado** antes de ese momento ve, al abrir la actividad: «El docente actualizó la consigna el dd/mm a
  las hh:mm, después de tu entrega».
- **Duplicar para otro curso**: `POST /activities/:id/duplicar { courseId }`. Solo entre materias que el
  docente gestiona (las dos). Copia título, consigna, tipo, puntos, reentrega, vínculos, preguntas y
  **copia física** de los archivos a la carpeta de la materia destino (borrar una no rompe la otra). No copia
  entregas, notas, vistas ni fechas: nace **oculta** (`visibleOverride: false`), sin fecha de entrega, para
  que el docente la revise y la muestre con el ojo. `GET /activities/:id/duplicar` lista los destinos.

## E3-C · Preguntas en la plataforma (María de los Ángeles Cahiza: «hay muy pocas opciones»)

- Módulo por escuela **«Preguntas en la plataforma»** (`preguntas_docente`), lo prende el superadmin.
- Con el módulo prendido, «Nueva actividad» ofrece el formato: «Entrega de archivo» (como hasta ahora) o
  «Preguntas en la plataforma», con el armador que ya usan las plantillas (`public/js/task-builder.js`):
  opción múltiple, verdadero o falso, unir con flechas, completar y respuesta escrita.
- `POST /activities/create` acepta `questions` (JSON) sin `templateId`. `services/preguntasDocente.js`
  valida y **limpia** cada pregunta (solo los campos de su tipo, textos recortados, máx. 50 preguntas, enunciado
  obligatorio de hasta 2000 caracteres, puntos 0–100, opción múltiple con al menos 2 opciones y una correcta,
  unir con al menos un par válido, completar con `{{blank}}` y una respuesta aceptada) y les da ids reales.
  Se guarda como `templateSnapshot` sin `templateId`: el alumno las responde con el runner de siempre y se
  corrigen solas (la respuesta escrita la corrige el docente).
- En la corrección del docente, bloque **«Respuestas»**: cada pregunta con lo que respondió el alumno, si
  estuvo bien y los puntos; la respuesta escrita con su texto completo.

## Pruebas

- ED-01..05 (`edicionActividad`): ausente no toca; conserva solo URLs que ya estaban; archivo nuevo de otra
  materia → error; vínculo `javascript:` → error; detecta si cambió la consigna.
- DU-01..02: la copia no lleva entregas/notas/fechas, nace oculta, y los archivos se mapean a la carpeta nueva.
- PR-01..05 (`preguntasDocente`): tipos válidos, limpieza de campos extra, opción múltiple sin correcta,
  completar sin `{{blank}}`, ids temporales de unir traducidos.
- Capturas reales antes/después del docente y del alumno, en PC y en celular.
