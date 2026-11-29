# Encuesta de satisfacción al terminar la transmisión

> **Estado:** APROBADA por Walter el 2026-11-28 ("excelente"), con una vez por día por docente.
> Flujo SDD: arquitecto → **spec aprobada** → tester → implementador → revisor.
> Base: la solapa Videollamadas (specs/monitor-videollamadas.spec.md), que va en el mismo parche.

## Problema

Sabemos cuánto duró cada transmisión y cómo terminó, pero no **cómo le anduvo al docente**: si
se cortaba, si se escuchaba mal, si los alumnos no podían entrar. Eso solo lo sabe él.

## Decisiones de diseño

### D1 — La pregunta

Al tocar **"Terminar"** (o "Dejar de hablar"), sobre la sala aparece:

- **"¿Cómo anduvo la transmisión?"**, con la materia, la duración y cuántos alumnos la vieron.
- **Cinco estrellas** (obligatorias para enviar), con la palabra debajo: Muy mala, Mala, Regular,
  Buena, Excelente.
- **"¿Algo falló?"** (opcional, varias): Se cortaba · Se escuchaba mal · Se veía mal · Tardó en
  arrancar · Alumnos no podían entrar · Compartir pantalla. Si elige 4 o 5 estrellas, esta
  parte queda plegada.
- **Un comentario** opcional (hasta 300 caracteres).
- **"Ahora no"** y **"Enviar"**.

En la computadora es un cuadro en el centro; en el celular, una hoja que sube desde abajo.

### D2 — Cuándo se pregunta

- Solo si la transmisión duró **2 minutos o más** (las de segundos son pruebas o fallas al
  arrancar; esas ya quedan registradas solas).
- **Una vez por día por docente** como máximo: si ya respondió o tocó "Ahora no" hoy, no se le
  vuelve a preguntar hasta mañana.
- Solo cuando la termina el docente con "Terminar". Las que se cortan solas (desconexión,
  reinicio) quedan registradas por su motivo; preguntar al volver queda para más adelante.
- Nunca a los alumnos.

### D3 — Dónde queda

En el registro de la transmisión (`Transmision.valoracion`): estrellas, fallas marcadas,
comentario y fecha. Se puede responder una sola vez por transmisión, y solo el docente que la
dio.

### D4 — Dónde se ve

En la solapa **Videollamadas**, para el período elegido: un cuadro **"Satisfacción de los
docentes"** con el promedio, cuántos respondieron de cuántas transmisiones, la distribución de
estrellas, lo que más falló y los comentarios (los de 1 y 2 estrellas primero). En la lista de
transmisiones, una columna con las estrellas; en el ranking de docentes, su promedio.

### D5 — ¿Lleva novedad guiada?

**No.** La encuesta misma es lo que se ve; no hay nada que enseñar.

## Reglas

- **RN-1.** Solo el docente que abrió la transmisión puede valorarla, una sola vez.
- **RN-2.** Estrellas de 1 a 5, enteras; fallas solo de la lista; comentario recortado a 300.
- **RN-3.** "Ahora no" no guarda nada en la transmisión, pero cuenta para el "una vez por día".
- **RN-4.** La encuesta nunca bloquea: si falla el envío, se cierra igual.

## Criterios de aceptación

- **EN-01.** Validación: estrellas fuera de 1–5, fallas inventadas y comentario largo.
- **EN-02.** Cuándo preguntar: menos de 2 min no; ya preguntado hoy no; otro día sí.
- **EN-03.** La ruta rechaza a otro docente (403) y una segunda respuesta (409).
- **EN-04.** El resumen del período: promedio, respuestas/transmisiones, distribución, fallas.
- **EN-05.** La sala muestra la encuesta después de "Terminar" y "Ahora no" la cierra.
