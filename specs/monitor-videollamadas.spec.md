# Monitor de videollamadas

> **Estado:** APROBADA por Walter el 2026-11-28 ("Bueno dale").
> Flujo SDD: arquitecto → **spec aprobada** → tester → implementador → revisor.
> Base de código revisada: `origin/main` v1.0.143.

## Problema

Lo de las transmisiones está desparramado dentro de `/superadmin/monitor`, mezclado con memoria,
rate limit y salas: el cuadro "Transmisiones" (cupo en vivo y registro de hoy) y, debajo, "Cómo
terminaron · últimos 7 días". No hay:

- una vista de **qué está al aire ahora** con el detalle de cada clase (desde cuándo, cuántos
  miran, calidad, qué publica, si está reconectando, desde qué equipo);
- **historia del día**: el proceso de video guarda solo los últimos 5 minutos de mediciones;
- un **ranking por docente** ni filtros ("solo las que tuvieron problemas");
- otros períodos que no sean 7 días.

## Decisiones de diseño

### D1 — Una solapa propia: "Videollamadas"

`/superadmin/videollamadas`, en el menú del superadmin entre "Monitor" y "Auditoría" (icono
`videocam`). Cubre Transmitir y Hablar de todas las escuelas. En el Monitor, el cuadro de
Transmisiones queda como un resumen de una línea con el enlace a la solapa nueva.

### D2 — "Ahora" (se actualiza cada 5 s)

- Seis números: transmitiendo, alumnos mirando, en lista de espera, salida en Mbit/s contra el
  tope (con barra), procesador del video, pérdida de paquetes. La barra se pone amarilla pasando
  el 60 % del tope y roja pasando el 75 % (los mismos umbrales del cupo).
- Una tarjeta por clase al aire: docente, materia y división, desde qué hora y cuánto lleva,
  cuántos miran, calidad, qué publica (cámara, pantalla, voz), equipo y navegador. Si está en
  los 2 minutos de reconexión, la tarjeta se marca en amarillo con la cuenta regresiva.
- La lista de espera, si hay alguien, con su posición y cuánto lleva esperando.

### D3 — "Hoy": el gráfico del día

Salida del servidor de video minuto a minuto, con la línea del tope y, al pasar el mouse, la
hora, los Mbit/s y cuántas clases había al aire. Debajo, el pico del día.

Para tenerlo, la app guarda **una muestra por minuto** (salida, procesador, pérdida, clases al
aire, mirando) en una colección nueva `TxMuestra`, que se borra sola a los 30 días (índice TTL).
La toma el mismo worker que ya muestrea la sala cada minuto, y solo si el proceso de video
contesta. Son ~600 muestras por día de clases: nada.

### D4 — Período: Hoy / Últimos 7 días / Últimos 30 días

- **Cinco números:** transmisiones, horas transmitidas, docentes distintos, con problemas (falla
  al arrancar, pérdida de conexión o reinicio) y pico de alumnos.
- **Cómo terminaron:** barras por motivo, y el detalle de las fallas.
- **Desde qué equipo:** celular/computadora con sus fallas, y navegadores. Si un tipo de equipo
  concentra más de la mitad de los problemas, se avisa en una línea.
- **Docentes que más transmiten:** veces, tiempo total, pico de alumnos y problemas.
- **Cada transmisión:** la lista, con el filtro "Todas / Solo problemas". Cada fila abre la
  clase en "Clases anteriores".

### D5 — ¿Lleva novedad guiada?

**No.** La ve solo el superadmin, que la pidió.

## Reglas

- **RN-1.** Solo superadmin (como todo `/superadmin`).
- **RN-2.** Si el proceso de video no contesta, "Ahora" lo dice en una línea y el resto de la
  página (que sale de la base) se ve igual.
- **RN-3.** Las cuentas del período se hacen en la base con una sola consulta (agregación), con
  tope de 2000 transmisiones; la lista muestra las últimas 200.
- **RN-4.** Todo se pinta con `textContent`: los nombres vienen de la base.
- **RN-5.** El muestreo por minuto no escribe si no hay nada al aire en toda la escuela y la
  muestra anterior tampoco tenía nada (no se llena la base de ceros a la noche).

## Lugares a tocar

| Archivo | Qué |
|---|---|
| `models/TxMuestra.js` (nuevo) | muestra por minuto, TTL 30 días |
| `server.js` | guardar la muestra en el muestreo de cada minuto |
| `services/videollamadas.js` (nuevo) | cuentas puras del período (resumen, motivos, equipos, ranking, problemas) |
| `routes/superadmin.js` | `GET /videollamadas` (página), `/videollamadas/ahora`, `/videollamadas/hoy`, `/videollamadas/periodo?dias=` |
| `views/superadmin/videollamadas.ejs` (nuevo) | la página |
| `views/partials/superadmin-nav.ejs` | la solapa |
| `views/superadmin/monitor.ejs` | el cuadro de Transmisiones pasa a una línea con enlace |

## Criterios de aceptación

- **MV-01.** Las cuentas del período: total, horas, docentes distintos, problemas y pico, con
  transmisiones de ejemplo.
- **MV-02.** El ranking ordena por tiempo total y cuenta los problemas de cada docente.
- **MV-03.** El aviso de equipo aparece solo si un tipo concentra más de la mitad de los
  problemas (y hay al menos 3).
- **MV-04.** `TxMuestra` tiene índice TTL de 30 días; RN-5 no guarda ceros repetidos.
- **MV-05.** Las rutas son solo de superadmin; `/ahora` contesta aunque el video esté caído.
- **MV-06.** La solapa aparece en el menú y el Monitor enlaza a ella.
