# El alumno con la palabra habla (y se lo ve)

> **Estado:** APROBADA por Walter el 2026-11-28 ("si vamos"), a partir del hallazgo de
> specs/videollamadas-permisos.spec.md.
> Flujo SDD: arquitecto → **spec aprobada** → tester → implementador → revisor.
> Base de código revisada: `origin/main` v1.0.144.

## Problema

Cuando el docente le da la palabra a un alumno, el alumno ve "Tenés la palabra: te escuchan",
pero **nadie lo escucha**: el servidor le da el permiso, pero su navegador nunca prende el
micrófono. Además, si lo hiciera, el proceso de video lo tomaría como el emisor de la sala y
**reemplazaría al docente**.

## Decisiones de diseño

### D1 — El alumno con la palabra publica sin ser el emisor

En el proceso de video, un ticket de **alumno** con `emitir: true` es el alumno con la palabra:
puede publicar su voz y, si el ticket trae video, su cámara. **No** pasa a ser `sala.emisor`
(el docente sigue siéndolo) y sigue contando como espectador.

### D2 — Micrófono abierto mientras tenga la palabra

Al ver en el poll que la palabra es suya, el navegador del alumno pide un ticket nuevo, prende el
micrófono (abierto, no pulsando) y, si el docente se la dio **con cámara**, la cámara en chico:
320x180, 150 kbps. Todos lo escuchan; la cámara se ve en el cuadro chico (le gana a la cámara del
docente cuando hay pantalla). El docente también la ve en chico.

### D3 — Se corta en el acto

Cada vez que cambia quién tiene la palabra (el docente la quita, se la da a otro, el alumno baja
la mano o lo silencian), Express avisa al proceso de video (`POST /palabra`), que cierra lo
publicado por cualquier otro alumno y le manda `palabraQuitada`: su navegador suelta micrófono y
cámara sin esperar el poll. También se suelta si se corta la conexión.

### D4 — "Con cámara" para el docente

En la lista de manos, al lado de "Darle la palabra", el botón **"Con cámara"**, solo si la escuela
permite la cámara de los alumnos (specs/videollamadas-permisos.spec.md) y la transmisión es de
video (no en "Hablar").

### D5 — ¿Lleva novedad guiada?

**No.** Es lo que el botón "Darle la palabra" ya prometía; ahora lo cumple.

## Reglas

- **RN-1.** El emisor de la sala es siempre el docente: un alumno nunca lo reemplaza.
- **RN-2.** Si el micrófono no se puede prender (permiso negado), se le explica al alumno y no se
  reintenta en cada vuelta del poll.
- **RN-3.** Un alumno con la palabra cuyo ticket nuevo ya no la trae pierde lo publicado.

## Criterios de aceptación

- **PA-01.** Proceso de video: un alumno con emitir:true no cambia el emisor y puede pedir
  publicar; uno sin la palabra no.
- **PA-02.** `POST /palabra` corta a los demás alumnos con la palabra y les avisa.
- **PA-03.** Las rutas avisan al proceso de video al dar, quitar, bajar la mano y silenciar.
- **PA-04.** El cuadro chico muestra la cámara del alumno.
- **PA-05.** La sala toma y suelta la palabra según el poll, y el docente ve "Con cámara" solo si
  corresponde.
