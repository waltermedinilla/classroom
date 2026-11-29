# Cómo terminó cada transmisión

> **Estado:** APROBADA por Walter el 2026-11-28 ("me parece perfecto, continuá").
> Flujo SDD: arquitecto → **spec aprobada** → tester → implementador → revisor.
> Base de código revisada: `origin/main` v1.0.141.

## Problema

Entre el 26 y el 27/11, de 14 transmisiones, **9 duraron entre 4 y 14 segundos** (registro del
cupo en el Monitor). No se sabe si los docentes la estaban probando o si algo les falló.

El modelo `Transmision` ya guarda `cerradaPor` (`docente`, `cierre-sala`, `caida`), pero:

- Cuando **la cámara o el micrófono fallan al arrancar**, el navegador llama a
  `POST /transmision/cerrar`, el mismo que usa el botón "Dejar de transmitir". Queda como
  `cerradaPor: 'docente'`: **una falla se ve igual que un cierre a propósito**.
- No se guarda **qué falló** (permiso negado, sin cámara, cámara ocupada por Zoom o Meet…), ni
  **desde qué equipo** (celular o computadora, qué navegador).
- El docente ve un `alert` técnico ("No se pudo empezar a transmitir: Could not start video
  source") que no le dice qué hacer.
- No hay ningún lugar donde ver esto junto.

## Decisiones de diseño

### D1 — Un motivo de cierre que distingue la falla

`cerradaPor` suma un valor: **`error`**. El navegador lo manda en el cierre que hace cuando
arrancar falla: `POST /transmision/cerrar` con `{ motivo: 'error', error: { nombre, mensaje } }`.
El botón "Dejar de transmitir" sigue mandando el cierre sin motivo (= `docente`).

Campo nuevo en `Transmision`: `error: { nombre: String, mensaje: String }` (mensaje recortado a
200 caracteres, sin datos personales: es el texto del navegador).

### D2 — Qué falló, en palabras

| `error.nombre` (del navegador) | Qué significa | Lo que ve el docente |
|---|---|---|
| `NotAllowedError` | No dio permiso a la cámara o el micrófono | "No diste permiso para usar la cámara. Tocá el candado de la barra de direcciones, permití cámara y micrófono, y volvé a tocar Transmitir." |
| `NotFoundError` | El equipo no tiene cámara o micrófono | "No encontramos cámara o micrófono en este equipo." |
| `NotReadableError` / `AbortError` | La cámara está ocupada (Zoom, Meet, otra pestaña) | "La cámara está siendo usada por otro programa (Zoom, Meet u otra pestaña). Cerralo y volvé a intentar." |
| `OverconstrainedError` | La cámara no da la resolución pedida | Se reintenta solo con calidad más baja una vez; si falla, "Tu cámara no es compatible…" |
| conexión (no llega al servidor de video) | Red de la escuela o firewall | "No se pudo conectar con el servidor de video. Probá de nuevo en un momento." |
| otro | — | "No se pudo empezar a transmitir." + el detalle en chico |

El mismo cambio vale para **Hablar** (solo micrófono).

### D3 — Desde qué equipo

Al abrir la transmisión se guarda en `Transmision.equipo`: `celular` o `computadora` y el
navegador (`Chrome`, `Edge`, `Firefox`, `Safari`, `Samsung`, `otro`), sacado del
`User-Agent` en el servidor. Nada más del equipo.

### D4 — Dónde se ve

- **Monitor del superadmin, recuadro "Transmisiones"**: un resumen de los últimos 7 días:
  cuántas hubo, cuántas duraron menos de 30 segundos, y por qué terminaron (a propósito, falla
  —con el tipo—, cierre de sala, caída), separado por celular y computadora.
- Tocando el resumen, la **lista** de las transmisiones: fecha, docente, materia, duración,
  cómo terminó y el equipo.
- **"Clases anteriores"** de la materia (lo que ya ve el docente y el directivo): la línea de
  la transmisión dice cómo terminó si fue por una falla ("se cortó: la cámara estaba ocupada").

### D5 — ¿Lleva novedad guiada?

**No.** Es un cambio de mensajes y de datos para el superadmin.

## Reglas

- **RN-1** `motivo: 'error'` solo lo acepta `POST /transmision/cerrar` si la transmisión lleva
  menos de 2 minutos abierta: después de eso, una falla no es "al arrancar" y se guarda como
  `docente`. (Evita que cualquier cierre se disfrace de falla.)
- **RN-2** `error.nombre` se guarda solo si es uno de la lista de D2 o `conexion`; cualquier otro
  queda como `otro` y el mensaje se recorta a 200 caracteres.
- **RN-3** Las transmisiones viejas (antes de este cambio) se muestran como están: `docente`.
- **RN-4** El resumen del Monitor lee `Transmision` de la base (no el registro en memoria del
  cupo), así no se pierde con un reinicio.

## Lugares a tocar

| Archivo | Qué |
|---|---|
| `models/Transmision.js` | `cerradaPor` + `'error'`; `error`; `equipo` |
| `services/transmision.js` | `cerrar(..., { cerradaPor, error })`; `equipoDe(userAgent)` (pura) |
| `routes/rooms.js` | `/cerrar` acepta `motivo`/`error` (RN-1, RN-2); `/abrir` guarda `equipo` |
| `views/partials/live-room.ejs` | El cierre por falla manda el motivo; mensajes de D2 en vez del `alert` técnico |
| `routes/superadmin.js`, `views/superadmin/monitor.ejs` | Resumen y lista de D4 |
| `views/rooms/clases.ejs` | La línea de la transmisión con el motivo |

## Criterios de aceptación

- **CT-01** Un `NotAllowedError` al arrancar guarda `cerradaPor: 'error'`, `error.nombre:
  'NotAllowedError'` y muestra el mensaje del permiso.
- **CT-02** "Dejar de transmitir" sigue guardando `cerradaPor: 'docente'`.
- **CT-03** `motivo: 'error'` después de 2 minutos se guarda como `docente` (RN-1).
- **CT-04** Un nombre de error inventado queda como `otro`; un mensaje largo, recortado (RN-2).
- **CT-05** `equipoDe` reconoce celular/computadora y Chrome, Edge, Firefox, Safari, Samsung.
- **CT-06** El resumen del Monitor cuenta bien por motivo y por equipo, y las de menos de 30 s.
- **CT-07** Hablar (solo voz) guarda el error igual.

## Plan de migración

Campos nuevos con default en `Transmision`; el valor nuevo de `cerradaPor` no afecta a los
viejos. Nada que avisar antes del deploy.
