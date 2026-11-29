# Permisos de videollamadas por escuela

> **Estado:** APROBADA por Walter el 2026-11-28 (pedido directo, con sus respuestas: los cuatro
> permisos de alumnos y los dos de docentes por separado).
> Flujo SDD: arquitecto → **spec aprobada** → tester → implementador → revisor.
> Base: la solapa Videollamadas (specs/monitor-videollamadas.spec.md), en el mismo parche.

## Problema

Hoy los permisos de transmitir y de Hablar se manejan desde "Escuelas → editar", mezclados con
el resto de la escuela. Para los alumnos no hay ningún control: cualquiera puede levantar la
mano, y no hay forma de dejar afuera a un alumno puntual en toda la escuela.

## Decisiones de diseño

### D1 — Una sección en la solapa Videollamadas

"Quién puede usar las videollamadas": una tabla con cada escuela y su resumen (video, Hablar,
alumnos) y un botón **Configurar** que abre, debajo, los tres bloques de esa escuela con un solo
botón **Guardar cambios**.

### D2 — Docentes: los dos permisos de siempre, por separado

- **Transmitir video** y **Hablar (solo voz)**: cada uno se prende o apaga para la escuela, y
  adentro elige *Todos los docentes* o *Solo los marcados*, con buscador.
- Se guardan con la misma ruta que "Escuelas → editar" (las personas se validan contra los
  docentes de la escuela). Las dos pantallas muestran lo mismo.

### D3 — Alumnos (por escuela)

- **Pueden levantar la mano y hablar** cuando el docente les da la palabra (default: sí). Apagado:
  no levantan la mano, no hablan con "Todos pueden hablar" y el docente no puede darles la
  palabra.
- **Pueden prender la cámara con la palabra** (default: sí). Apagado: aunque el docente se la dé,
  el ticket del alumno no lleva video.
- **Cámaras tipo Meet**: se muestra apagado y no se puede prender todavía. Se habilita cuando se
  mida la capacidad real del servidor y exista la spec de la grilla.
- **Alumnos bloqueados**: buscador (3 letras) y chips con ✕. Un bloqueado no levanta la mano, no
  habla y no prende la cámara en ninguna clase de la escuela. **Sigue pudiendo mirar.**

### D4 — ¿Lleva novedad guiada?

**No.** Es una pantalla del superadmin.

## Reglas

- **RN-1.** Sin el campo nuevo, rige lo de antes (hablar y cámara sí, grilla no, nadie
  bloqueado). Sin migración.
- **RN-2.** Los bloqueados se validan contra los alumnos de ESA escuela.
- **RN-3.** La grilla se guarda siempre en false hasta que exista.
- **RN-4.** Las reglas se aplican en el servidor (levantar la mano, hablar, emitir, ticket y dar la
  palabra), no solo en la pantalla.
- **RN-5.** Cada guardado queda en la auditoría.

## Hallazgo (fuera de esta spec)

Dar la palabra a un alumno hoy no le prende el micrófono en el navegador: el servidor le da el
permiso, pero el cliente del alumno solo sabe hablar con "Todos pueden hablar" (pulsar para
hablar). Por eso no se agrega en la sala un botón "darle la palabra con cámara" hasta resolverlo.

## Criterios de aceptación

- **VP-01.** `alumnosEnVideollamadas`: defaults sin el campo; lee lo guardado.
- **VP-02.** Con hablar apagado o el alumno bloqueado: no levanta la mano, no habla, no emite.
- **VP-03.** Con cámara apagada, el ticket del alumno con la palabra no lleva video.
- **VP-04.** Las rutas: resumen, detalle, búsqueda y guardado (bloqueados validados, grilla false).
- **VP-05.** La sección está en la página y guarda docentes por la ruta de siempre.
