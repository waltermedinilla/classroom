# Cuadernillos: material del profe como libro, libros por materia y notas de actualidad

> **Estado:** APROBADA (2026-12-09, «me gusta la spec que me diste, así que continúa con eso»).
> **Fase C1 programada** (v1.0.182): libros por materia, material del profe como libro (traer → evaluar →
> recortar, con espera en la cola), bloque `recorte` con cita, Redactor que usa primero el material del profe,
> filtro por origen en el banco y hoja A4 ajustada al ancho del celular. D1–D4: se tomaron las propuestas.
> **Fase C2 programada** (v1.0.184): notas de actualidad (sitios de confianza, búsqueda por RSS, robots.txt,
> sin muros de pago, ≤ 12 meses, solo título/bajada/primer párrafo con fuente, fecha y enlace), bloque `noticia`
> («nota» ya era la nota para el docente), quitar notas desde el banco. **Cambio respecto del borrador:** no hace
> falta Chromium en el VPS: el recorte se dibuja en el cuadernillo con los datos citados (más nítido al imprimir y
> sin instalar nada). El QR al imprimir quedó afuera (no hay librería de QR en el proyecto); se imprime el enlace.
> **C3** queda sin hacer por decisión D4 («no por ahora»): con C1 y C2 la spec está completa.
> Flujo SDD: arquitecto → **spec aprobada** → tester → implementador → revisor.
> Amplía `cuadernillo-ia.spec.md` y `armador-ia.spec.md` (Redactor, banco de imágenes, banco de
> ejercicios, "Traer los PDF de los docentes"). Base: `origin/main` v1.0.181.

## Qué pidió Walter (2026-12-09)

1. Ver **qué libros hay en cada materia**.
2. Al armar el cuadernillo de una materia (por ejemplo Matemática), **buscar el material que dio
   la o el docente de esa materia**, **evaluarlo**, **recortar sus tareas como imágenes**,
   tratarlo **como un libro** y sumarlo al **banco de imágenes**, para armar el cuadernillo con eso.
3. Que el modelo, mientras construye el cuadernillo, pueda traer **información actualizada** de un
   artículo periodístico o de una página web conocida sobre el tema, **recortando la nota**.

## 1. Libros y material de cada materia

Nueva vista en **Centro de IA → Por materia** (imagen 1). Por cada materia de la escuela:

- **Libros asignados**, con lo que ya se sacó de cada uno (imágenes, recortes, ejercicios).
- **Material que dio la o el docente**: los archivos adjuntos a sus **actividades** de esa materia
  (consignas, guías, TP, evaluaciones), con su estado: procesado / sin procesar / descartado.
- **Notas de actualidad** guardadas para esa materia.
- Botón **"Procesar como libro"** cuando hay material del docente sin procesar.
- Una materia **sin libro** se marca en rojo: es la que más necesita el material del docente.

**Cómo se sabe a qué materia pertenece un libro:** la ficha que la IA ya arma de cada libro
(`ArmadorFuente.ficha`) suma **materias sugeridas** (las del DCP); el superadmin las confirma o
corrige una vez. Un libro puede servir a varias materias.

## 2. El material del profe, tratado como un libro

Al **armar el cuadernillo** se elige de dónde sale el material (imagen 2). Si se marca
**"El material que dio el profe de la materia"**, el Redactor suma tres pasos antes del índice:

1. **Traer**: los adjuntos de las actividades de las materias con ese nombre (y esa especialidad)
   en la escuela. Es lo que ya hace "Traer los PDF de los docentes", pero automático y por materia.
   Acepta PDF, Word, PowerPoint e imágenes (una foto del pizarrón o de una hoja).
2. **Evaluar**: la IA lee cada archivo y dice si sirve, para qué temas del temario del DCP
   (con sus códigos) y por qué se descarta lo que no sirve (ilegible, repetido, de otra materia).
   La evaluación queda a la vista en el trabajo (imagen 2, derecha).
3. **Recortar como libro**: con las mismas tareas que ya existen para los libros
   (imágenes, capturas y ejercicios del Armador), se recortan **los ejercicios y las figuras como
   imágenes**, se transcriben los ejercicios al banco de ejercicios y todo entra al **banco de la
   materia** con la etiqueta **"Del material del profe"**, el archivo, la página y el tema.

Después, al escribir cada capítulo, el Redactor usa **primero el material del profe** (es lo que
los chicos ya conocen de clase), **después los libros** y por último las notas de actualidad.
En el cuadernillo, esos ejercicios aparecen en un recuadro **"Del material de tu profe"** con la
fuente al pie (imagen 4).

Reglas:
- **Solo** adjuntos de **actividades** publicadas por el docente. **Nunca** las entregas de los
  alumnos ni los archivos privados de su base de conocimiento (B4 de `base-conocimiento.spec.md`).
- El recorte se guarda una vez: si el archivo ya se procesó (mismo hash), se reusa.
- A la IA no le llega ningún dato de alumnos; el nombre del docente solo va en la cita.

## 3. Notas de actualidad (recortes de la web)

Opción **"Notas de actualidad"** al armar (imagen 2). El Redactor:

1. Arma **búsquedas** con los temas del índice (por ejemplo "sismo Mendoza", "funciones lineales
   estadística").
2. Busca **solo en sitios de confianza** (lista que edita el superadmin): por ejemplo educ.ar,
   CONICET, INDEC, INPRES, argentina.gob.ar, diarios de Mendoza y nacionales. **Últimos 12 meses**.
3. La IA lee el texto de los resultados y elige **hasta 3 notas** que sirvan de verdad para el tema.
4. **Recorta la nota**: abre la página en un navegador del servidor y saca una imagen del
   **título, la bajada y el primer párrafo**. Guarda también el texto, la fuente, la fecha y el
   enlace.
5. Entra al banco como **"Nota de actualidad"** y el Redactor la pone en un recuadro **"En la
   actualidad"** con una pregunta **"Para pensar"** que la conecta con el tema (imagen 4).

Reglas (derecho de cita, Ley 11.723 art. 10):
- **Nunca la nota completa**: solo título, bajada y primer párrafo, con **fuente, fecha y enlace**
  visibles, y con fin educativo.
- **Fotos de la nota:** solo si el sitio es público o de licencia abierta (sitios `.gob.ar`,
  CONICET, Wikimedia). De un diario, el recorte va **sin la foto**.
- No se saltean **muros de pago** ni se ignora el `robots.txt`: si la nota no está abierta, no va.
- El superadmin ve cada nota en el banco y puede **quitarla** antes de publicar.

## 4. Cómo se ve en el cuadernillo

- Dos bloques nuevos del cuadernillo (`services/cuadernillo.js → TIPOS_BLOQUE`):
  - **`nota`**: imagen del recorte, fuente, fecha, enlace (y QR al imprimir) y "Para pensar".
  - **`recorte`**: imagen de un ejercicio o figura del material del profe, con la cita al pie.
- La o el docente los ve y los puede **quitar, mover o reemplazar** en su edición, como cualquier
  otro bloque. Lleva **novedad guiada**: "Tu material en el cuadernillo".
- **En el celular** (revisado al hacer las imágenes): hoy la hoja A4 del cuadernillo se corta a
  la derecha. Se ajusta para que **la hoja entre a lo ancho de la pantalla** (imagen 4, derecha).

## Pantallas por rol

| Rol | Qué ve |
|---|---|
| Superadmin | Libros y material por materia; opciones al armar; evaluación y pasos en el trabajo; banco con filtros "Del material del profe" y "Notas de actualidad"; lista de sitios de confianza. |
| Docente | En su edición del cuadernillo, los recuadros "Del material de tu profe" y "En la actualidad", editables. Novedad guiada. |
| Alumno | Los recuadros en el cuadernillo, en PC y celular. |

## Técnica

- **Material del profe:** reutiliza `ArmadorFuente` (con `origen.curso/actividad`), las tareas de
  imágenes, capturas y ejercicios, `BancoImagen` y `BancoEjercicio`, con un campo nuevo
  `origen: 'libro' | 'docente' | 'web'`. La evaluación es una tarea nueva del Armador (`evaluar`).
  Convertir Word / PowerPoint a PDF con LibreOffice, que ya está en el servidor para las entregas.
- **Notas de actualidad:**
  - **Buscador** (D1): un servicio de búsqueda por API, limitado a los sitios de la lista.
    Alternativa sin API: los canales RSS de esos sitios.
  - **Recorte:** un navegador sin pantalla (Chromium) en el VPS, de a una nota por vez, dentro de
    la cola del Armador. **Instalarlo en el VPS necesita tu OK.**
  - Modelo `NotaWeb` (`{ url, sitio, titulo, bajada, fecha, texto, imagen, temas, materia }`).
- **Costos:** el material del profe usa los mismos modelos que los libros (los de visión para
  los recortes). Las notas suman el buscador y unas pocas llamadas a la IA por cuadernillo
  (estimado en el diálogo antes de armar).

## Fases

| Fase | Qué |
|---|---|
| **C1** | Libros y material por materia; materias de cada libro; material del profe como libro (traer, evaluar, recortar); bloque `recorte`; prioridad en el Redactor; hoja a lo ancho en el celular. Sin nada nuevo en el VPS. |
| **C2** | Notas de actualidad: lista de sitios, buscador, recorte con Chromium, bloque `nota`. Necesita instalar Chromium en el VPS (con tu OK) y, según D1, una clave de búsqueda. |
| **C3** | (Opcional) Material de otras escuelas para la misma materia, solo el que sus docentes compartieron. |

## Pruebas (tester)

- Material del profe: trae solo adjuntos de actividades de esa materia (nunca entregas ni la base
  privada); la evaluación descarta un archivo ilegible; los recortes llegan al banco con
  `origen: 'docente'`, archivo y página; el mismo archivo no se procesa dos veces.
- Redactor: con material del profe y libro, el capítulo usa primero el del profe.
- Notas: solo de sitios de la lista; nada más viejo que 12 meses; recorte sin foto si el sitio es
  un diario; con muro de pago se descarta; la cita (fuente, fecha, enlace) siempre visible.
- Cuadernillo: bloques `nota` y `recorte` se normalizan, se editan y se imprimen; la hoja entra a
  lo ancho en un celular de 390 px.

## Decisiones abiertas

- **D1** Buscador de notas: ¿API de búsqueda (más completo, puede tener costo según el volumen) o
  solo RSS de los sitios (gratis, más limitado)? Propuesta: arrancar con RSS y sumar una API si no alcanza.
- **D2** La lista inicial de **sitios de confianza**: ¿cuáles querés? (propuesta: educ.ar,
  CONICET, INDEC, INPRES, argentina.gob.ar, Los Andes, Infobae, Página/12, La Nación, Clarín).
- **D3** ¿Se le **avisa al docente** que su material se usó en el cuadernillo, o alcanza con la
  cita "Del material de tu profe"? Propuesta: la cita y la novedad guiada.
- **D4** ¿Los recortes del material de un docente pueden usarse en cuadernillos de **otras
  escuelas**? Propuesta: no por ahora (C3, opcional).
