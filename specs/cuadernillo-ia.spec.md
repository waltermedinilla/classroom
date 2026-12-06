# Cuadernillos con IA: armado por piezas y editor por bloques

> **Estado:** APROBADA por Walter el 2026-12-05 («dale para adelante con las specs»), con D1–D4 respondidas.
> F1, F2 y F3 implementadas (ver «Implementación» al final); F4 queda para cuando Walter la active.
> Flujo SDD: arquitecto → **spec aprobada** → tester → implementador → revisor.
> Base: `origin/main` v1.0.157. Es parte del módulo **Ideas** (`specs/ideas-con-ia.spec.md`) y usa
> el mismo cliente de IA (`services/ia/texto.js`) y el motor de documentos (`services/motor/`).
> Maquetas aprobadas: `cuadernillo-editar.png`, `cuadernillo-agregar.png`, `cuadernillo-bloques.png`,
> y el cuadernillo de muestra «Cuando la tierra se mueve» (Diseño Sismorresistente, 20 páginas + clave).

## Qué pidió Walter

Que el docente pueda pedir un **cuadernillo** «así de bonito» como los que Walter armó para sus
materias (varias páginas, explicaciones, dibujos, recuadros, ejercicios), **basado en el DCP de su
materia** y en lo que el docente elija, **sin que lo diseñe Claude para cada uno**: hay que dejar
especificado lo necesario para que **otra IA** (DeepSeek, la del módulo Ideas) lo pueda hacer.
Después, que el docente pueda **tocar cualquier parte** y cambiarla: agregar o cambiar ejercicios,
agregar **imágenes**, **achicar** un bloque, agregar **texto**, **separadores** y pedir **ayuda a la IA**.

## Quién arma los cuadernillos (D2)

**Al principio los cuadernillos los genera Claude, de a poco, a pedido de Walter**, con el mismo
contrato de piezas de esta spec (como el de muestra). Cada entrega trae:
- el **JSON de piezas** del cuadernillo y su clave (que el superadministrador **importa** en la plataforma);
- si hacen falta, **dibujos nuevos para el banco** del sector (esos sí van en un parche de código).

Los cuadernillos importados quedan en una **biblioteca por materia** (según el DCP). El docente que
dicta esa materia los ve en Ideas → Cuadernillos, toca **«Usar en mi materia»** (se hace una copia
suya) y la edita con el editor. La generación completa con DeepSeek queda diseñada pero **apagada**
hasta que Walter decida activarla (fase F4).

## La idea central: la IA escribe piezas, la plataforma diseña

La IA **nunca escribe HTML ni decide el diseño**. Devuelve un JSON de **piezas** (el «contrato» de
abajo). La plataforma tiene las **plantillas** y el **banco de dibujos**, y con eso arma las páginas.
Por eso:
- todos los cuadernillos salen con el mismo nivel de diseño, aunque la IA sea barata;
- cada pieza se puede cambiar o rehacer sola (pedidos chicos y baratos);
- las respuestas (la clave) viven en la pieza y nunca se imprimen en la versión del alumno.

## Quién lo usa

- **Docente** que dicta la materia (dueño o co-docente) y tiene habilitado Ideas con la opción
  `cuadernillo`. Lo habilita el **superadministrador** en su solapa, como el resto de las opciones.
- **Superadministrador (Walter):** carga el **DCP** (D1), **importa** los cuadernillos que genera
  Claude, los asigna a una materia o sector, y ve el uso y el costo.
- **Alumno:** solo ve el cuadernillo **publicado** (PDF o vista web), sin clave.

## Flujo del docente

0. **Biblioteca** (lo de entrada): Ideas → Cuadernillos muestra los cuadernillos de su materia, con
   portada y cantidad de páginas. «Usar en mi materia» crea su copia, que puede editar.

Cuando se active la generación con DeepSeek (F4), además:

1. **Pedir** (en Ideas → «Cuadernillo»): ejes o temas (del DCP y de su programa; marca los ya dados),
   período, cantidad aproximada de páginas (8 / 12 / 20 / 30), **diseño** (Revista o Simple para
   fotocopiar en blanco y negro), nivel (año) e indicaciones libres.
2. **Índice:** la IA propone capítulos, qué lleva cada uno y las actividades. El docente lo corrige
   (renombrar, quitar, agregar, reordenar capítulos) **antes** de gastar en el contenido.
3. **Armado capítulo por capítulo:** un pedido por capítulo, con barra de avance. Si uno falla, se
   reintenta solo ese. El docente puede ir mirando los que ya están.
4. **Editor** (abajo): revisar y cambiar lo que quiera.
5. **Salidas:** PDF (alumno), PDF de la **clave** (solo docente), Word, y **Publicar en la materia**
   como material (borrador oculto, igual que las actividades de Ideas).

## El contrato de piezas (lo que devuelve la IA)

```
{ materia, curso, titulo, subtitulo, dcp: [ejes], portada: { ilustracion },
  capitulos: [ { titulo, intro, bloques: [ … ] } ],
  cierre: { autoevaluacion: [..], glosario: [[termino, definicion]], mapa: { centro, ramas: [{ nombre, hijos }] } } }
```

Tipos de bloque (cerrados; lo desconocido se descarta al normalizar):

| tipo | campos | notas |
|---|---|---|
| `texto` | texto | admite `**negrita**`; nada de HTML |
| `subtitulo` | texto | nunca queda solo al pie de una página |
| `definicion` | termino, texto | recuadro azul |
| `clave` | texto | «Idea clave» |
| `cuidado` | texto | errores comunes, lo que exige la norma |
| `dato` | texto | «Dato curioso» |
| `ejemplo` | titulo, pasos[], tabla?, resultado | ejemplo resuelto |
| `formula` | expresion, donde[[símbolo, significado]] | |
| `tabla` | titulo, columnas[], filas[][] | máx. 6 columnas, 12 filas |
| `conceptos` | items[{ icono, termino, texto }] | 2 a 4 tarjetas |
| `diagrama` | id, datos?, epigrafe | **solo ids del banco**; si no existe, se reemplaza por un recuadro «dibujo a elegir» |
| `actividad` | titulo, ejercicios[] | ejercicios = los mismos tipos de `services/ideasEjercicios.js` (vf, completar, multiple, unir, caso, esquema, ordenar, codigo, desarrollo), con respuestas |

Bloques que **solo agrega el docente** (la IA no los genera): `imagen`, `separador`.

Cada bloque guarda además, para el editor: `id`, `tamano` (S / M / L o porcentaje), `alinear`
(izquierda con texto al lado / centrada / derecha), `color` (solo recuadros), `hojaNueva`, `oculto`.

## El banco de dibujos

Dibujos que la plataforma genera a partir de datos (SVG), para que la IA solo elija:
- **Genéricos:** línea de tiempo, curva fuerza–desplazamiento, mapa conceptual, tabla comparativa,
  diagrama de flujo, pantalla/terminal, íconos de conceptos.
- **Por sector**, que se va ampliando: Informática (placa madre, gabinete, robot — ya existen en
  `services/ideasIlustraciones.js`), Construcciones (placas tectónicas, ondas, desempeño, plantas,
  irregularidades en altura, modelo de fuerzas, CM/CR, estribos, mesa vibradora, esquema de edificio).
- La IA recibe la **lista de ids disponibles para la materia** en el pedido. Agregar un dibujo nuevo
  al banco es tarea del equipo (no de la IA).

## Plantillas

- **Revista** (la del cuadernillo de muestra): portada ilustrada, «Cómo usar este cuadernillo» con
  índice y números de página, portadilla de color por capítulo, recuadros, actividades en violeta,
  cierre con autoevaluación, glosario y mapa conceptual, encabezado y pie con número de página.
- **Simple (blanco y negro):** las mismas piezas, sin fondos ni color, para fotocopiar barato.
- **Técnico (lámina de plano):** hoja con grilla celeste y marco, rótulo al pie como un plano
  (materia, tema, escala, hoja N/total), títulos en tipografía técnica, recuadros punteados. (D3)
- El docente cambia de diseño con un toque; las piezas son las mismas y se vuelve a paginar.
- **Paginador A4:** reparte las piezas en hojas; un subtítulo o el título de una actividad nunca
  quedan solos al pie; un capítulo empieza en hoja nueva salvo que la hoja tenga más de la mitad
  libre. El docente puede forzar «empezar en hoja nueva» en cualquier bloque.

## El editor por bloques (maquetas)

- **Vista:** miniaturas de páginas a la izquierda, la página en el centro, panel a la derecha.
  Arriba: Deshacer, Ver clave, PDF, Publicar en la materia; guardado automático.
- **Tocar un bloque** lo selecciona y muestra una barra: mover (arrastrar, subir, bajar), duplicar,
  borrar, **Rehacer con IA**, **Editar** a mano; en imágenes, tamaño S/M/L, alineación y Reemplazar.
- **Panel del bloque seleccionado:**
  - *Ejercicio:* cantidad con − y + (al sumar, la IA escribe solo los nuevos), **cambiar por otro tipo**
    sobre el mismo tema, lista de ítems (editar, rehacer uno, borrar, reordenar, ver la respuesta
    correcta), «Escribir uno yo» y «Pedile a la IA» con indicaciones propias.
  - *Texto y recuadros:* edición directa y **ayuda de la IA**: simplificar, ampliar, agregar un
    ejemplo, adaptar a otro año, pasar a viñetas, corregir ortografía, cambiar el tipo de recuadro.
  - *Imagen:* tamaño (chica / mediana / ancho completo o arrastrando las esquinas), ubicación
    (centrada o con texto al lado), epígrafe (a mano o «que la IA lo escriba»), reemplazar
    (subir de la compu, sacar foto con el celular, elegir del banco de dibujos).
  - *Cualquier bloque:* achicar / agrandar, color del recuadro, empezar en hoja nueva, ocultar al alumno.
- **«+ Agregar aquí»** entre dos bloques abre el menú: Texto, Imagen o foto, Dibujo del banco,
  Separador, Recuadro, Tabla, Ejercicio, **Pedirle a la IA** (texto libre: «agregá una explicación
  corta de qué es un estribo con un ejemplo de la obra»).
- **Clave:** se actualiza sola con cada cambio; «Ver clave» la muestra en rojo; nunca sale en el PDF
  del alumno ni en lo publicado.
- **Historial:** cada cambio guarda la versión anterior del bloque; Deshacer / Rehacer en la sesión
  y «volver a esta versión» por bloque.

## Imágenes subidas

- JPG, PNG o WebP, hasta 8 MB; se guardan **optimizadas** con `sharp` (máx. 1600 px, WebP) en
  `public/archivos/{escuela}/cuadernillos/{id}/`. Se cuentan en el espacio de la escuela.
- Antes de publicar, la plataforma **recuerda** que las fotos no deben mostrar caras de alumnos sin
  autorización ni datos personales. **Las imágenes no se mandan a la IA** (el epígrafe con IA usa el
  texto que rodea la imagen y lo que escriba el docente).

## IA, costos y límites

- **Nunca** se mandan datos de alumnos. Al pedido van: materia, curso, el resumen del DCP y del
  programa (ficha del motor, no el PDF entero), el índice aprobado y las indicaciones del docente.
- Pedidos: índice (1), un pedido por capítulo, y pedidos chicos por cada ayuda del editor.
  Con DeepSeek, un cuadernillo de 20 páginas son centavos de dólar; cada ayuda del editor, menos.
- Cuenta contra los topes de Ideas del superadministrador (ver D2).
- Todo queda registrado como los pedidos de Ideas (`IdeaPedido`), visible para el superadministrador.

## Datos (modelo)

- `Cuadernillo`: escuela, curso, docente, titulo, plantilla, estado (`armando` / `borrador` /
  `publicado`), `piezas` (el JSON del contrato con ids por bloque), `imagenes[]`, `paginas` (cache),
  costos, fechas. Va a `routes/backup.js` con `optional: true`.
- `CuadernilloVersion`: id de cuadernillo, id de bloque, pieza anterior, quién, cuándo (para el historial).
- `DocumentoTexto` (motor) con `origen: 'dcp'` y `materia` para el DCP cargado por el superadministrador.

## Rutas (resumen)

- `POST /ideas/:curso/cuadernillo` (pedido) → `POST /cuadernillo/:id/indice` (aprobar índice) →
  armado en cola por capítulo; `GET /cuadernillo/:id` (editor) y `GET /cuadernillo/:id/data`.
- `PATCH /cuadernillo/:id/bloque/:b` (editar a mano), `POST /cuadernillo/:id/bloque/:b/ia`
  (rehacer / ayuda), `POST /cuadernillo/:id/bloque` (agregar), `DELETE …/bloque/:b`, `POST …/mover`,
  `POST …/imagen` (subir).
- `GET /cuadernillo/:id/pdf?clave=1`, `GET /cuadernillo/:id/word`, `POST /cuadernillo/:id/publicar`.
- PDF: en F1, con la vista de impresión del navegador («Imprimir / guardar PDF»), como la hoja de
  Ideas. Hoy la plataforma no tiene Chrome sin interfaz en el servidor; generarlo del lado del servidor
  (para mandar el PDF por correo o adjuntarlo solo) requiere instalarlo en el VPS: se decide aparte,
  con el OK de Walter.

## Novedad guiada

`cuadernillo-ia`: oscurece la pantalla e ilumina **Ideas → Cuadernillo**: «Pedí un cuadernillo
completo de tu materia según el DCP. La IA arma el contenido y la plataforma el diseño; después
tocás cualquier parte para cambiarla, agregar ejercicios, imágenes o texto». Un segundo paso, la
primera vez que se abre el editor, ilumina un bloque y el «+ Agregar aquí».

## Criterios de aceptación

- CU-01 La respuesta de la IA se normaliza: bloques desconocidos se descartan, ids de dibujo
  inexistentes se reemplazan, textos se recortan, ejercicios se validan con `ideasEjercicios`.
- CU-02 La versión del alumno (PDF y publicada) **no contiene ninguna respuesta**.
- CU-03 Cambiar un ejercicio, agregar ítems o rehacer un bloque solo manda a la IA ese bloque y su contexto.
- CU-04 El paginador no deja subtítulos ni títulos de actividad solos al pie; respeta «hoja nueva».
- CU-05 Un docente no puede ver ni editar cuadernillos de otro (403); el alumno solo ve lo publicado.
- CU-06 Las imágenes se optimizan, cuentan en el espacio y nunca se mandan a la IA.
- CU-07 Deshacer recupera el estado anterior de un bloque; el historial persiste.
- CU-08 Sin datos de alumnos en ningún pedido (test que revisa lo enviado).
- CU-09 En el celular el editor funciona en una columna (panel como hoja que sube desde abajo).
- CU-10 La opción `cuadernillo` apagada por el superadministrador oculta todo.

## Fases

- **F1:** contrato + normalizador + **importar** (superadministrador) + biblioteca por materia +
  «Usar en mi materia» + plantillas Revista, Simple y Técnico + paginador + banco inicial + PDF y clave.
- **F2:** editor por bloques (seleccionar, mover, borrar, editar a mano, agregar texto / separador /
  recuadro / tabla / ejercicio, imágenes con tamaño y alineación, Deshacer, historial).
- **F3:** ayudas de IA por bloque (rehacer, cambiar tipo, sumar ítems, simplificar, ampliar, adaptar,
  epígrafe, «Pedirle a la IA») + Word + publicar como PDF adjunto + novedad guiada.
- **F4 (cuando Walter lo decida):** generación completa con DeepSeek (pedido → índice → capítulos)
  y carga del DCP con su ficha para alimentarla.

## Decisiones (respondidas por Walter el 2026-12-04)

- **D1. DCP:** lo carga Walter (superadministrador).
- **D2. Quién genera:** los primeros cuadernillos los pide Walter y los genera Claude, de a poco; la
  plataforma los importa. Las ayudas de IA del editor cuentan contra el tope diario de Ideas.
- **D3. Diseños:** tres — Revista, Simple (B/N) y Técnico (lámina de plano).
- **D4. Publicar:** como PDF adjunto en la materia; el detalle se define más adelante.

## Implementación (2026-12-05)

- **Contrato y operaciones:** `services/cuadernillo.js` (normalizar, buscar, reemplazar, agregar, borrar,
  duplicar, mover, ajustar, paraAlumno). Todo lo que no está en el contrato se descarta; las imágenes
  solo pueden ser de `/archivos/{escuela}/cuadernillos/{id}/`.
- **Banco de dibujos y render compartidos** (servidor y navegador): `public/js/cuadernillo/banco.js` y
  `public/js/cuadernillo/render.js` (piezas → páginas A4, paginador, documento autónomo). Plantillas en
  `public/css/cuadernillo/{base,simple,tecnica}.css`; editor en `editor.css` y `editor.js`.
- **Modelos:** `Cuadernillo` (biblioteca: `course: null`; copia del docente: `course` + `owner`) y
  `CuadernilloVersion` (historial, últimas 40). En el backup como opcionales.
- **Rutas:** `routes/cuadernillos.js` → `/cuadernillos/materia/:courseId`, `/:id/usar`, `/:id` (editor),
  `/:id/data`, `/:id/ver?clave=1&plantilla=`, `/:id/op`, `/:id/plantilla`, `/:id/deshacer`, `/:id/imagen`,
  `/:id/ia`, `/:id/publicar`, `DELETE /:id`. Superadmin: `/superadmin/ideas/cuadernillos` (importar el
  JSON, cambiar las materias, quitar, ver).
- **Opción del módulo:** `ideas.cuadernillo` (Escuelas → Módulos → Ideas con IA → Cuadernillos).
- **Ayudas de IA:** `services/cuadernilloIA.js` (rehacer, sumar ítems, cambiar tipo, simplificar, ampliar,
  ejemplo, adaptar, viñetas, ortografía, epígrafe, ejercicio nuevo, pedido libre). Cada una queda en
  `IdeaPedido` con `tipo: 'cuadernillo'` y cuenta contra el tope diario y el mensual.
- **Publicar (D4, provisorio):** escribe la versión del alumno (sin respuestas ni ocultos) como HTML
  autónomo y la adjunta a una actividad borrador oculta; si ya estaba publicada, actualiza el adjunto.
  El alumno lo abre y usa «Imprimir / guardar PDF». El PDF generado en el servidor queda para cuando
  se decida instalar un Chrome sin interfaz en el VPS.
- **Novedades:** `cuadernillo-ia` (solapa Ideas) y `cuadernillo-editor` (primera vez en el editor). Se
  agregó el campo `opcion` a `config/novedades.js` para que solo las vea quien tiene la opción.
- **Pendiente de F3:** exportar a Word (el PDF ya está; el Word con dibujos necesita convertir los SVG).
- **Tests:** `tests/unit/cuadernillo.test.js` (CU-01…CU-07) y E2E de punta a punta en PC y celular.

## Plan de cuadernillos (Walter, 2026-12-05, maqueta aprobada)

En Superadmin → Ideas IA, por escuela: las **especialidades** de la escuela (casillas), el resumen
(materias, en la biblioteca, en preparación, pendientes, copias de docentes) y una tarjeta por
especialidad con **Ver DCP** (el PDF subido como diseño curricular), barra de progreso y las materias
por año con su página del DCP (link directo a esa página) y su estado:
- **En la biblioteca:** hay un cuadernillo importado con esa materia del plan (`Cuadernillo.planMateria`).
- **En preparación:** marcado a mano por el superadministrador (`modules.ideas.cuadernilloPreparando`).
- **Pendiente:** lo demás.

El catálogo de materias (`config/dcpMaterias.js`) sale del índice de los DCP de la DGE (2015) de
Construcciones Edilicias (25), Electricidad (24) y Mecánica (25): las materias propias de cada
especialidad de 3.° a 6.°, sin las comunes a todas. Al importar un cuadernillo se elige su materia del
plan; si no se escriben claves de materias, se usa el nombre de la materia.

## Ampliación 2: IA propia, parámetros, control contra el DCP, documentos y versiones

> **Estado:** §1–§3 quedaron cubiertas por el **Armador IA** (`specs/armador-ia.spec.md`: conexiones y tareas,
> armar según el DCP, control contra el DCP, completar, ejercicios desde un documento, superadmin en el editor
> y piloto automático). **§4 y §5 IMPLEMENTADAS** (2026-12-05, Walter: «tener versiones de cuadernillos, y uno
> para el docente y otro para el alumno»). Pendiente: **pedidos del directivo** (E1) y **ejercicios desde un
> documento para el docente** (E2).

### Lo que pidió Walter
- «Poder incluir otra IA para que los vaya generando y así no tener que pedírtelo a vos»: un espacio
  en el servidor para **parametrizar la IA** que arma los cuadernillos.
- **Parametrizar cada cuadernillo**: el **directivo** puede pedir más páginas y otros ajustes; ver si se
  **ajusta al DCP**; el superadministrador también lo ve y lo edita.
- **Incluir nuevos ejercicios a partir de otro documento.**
- «Siempre se va a ir actualizando»: lo cambien la IA, Walter, el directivo, el docente u otros archivos,
  se pueden **agregar actividades y deshacerlas**: el cuadernillo tiene **versiones**.
- **Dos ediciones**: una para el **docente** y otra para el **alumno**.

### 1. La IA que arma los cuadernillos (Superadmin → Ideas IA → IA para cuadernillos)
- Proveedor con valores sugeridos: DeepSeek, OpenAI, Claude (Anthropic, por su capa compatible con
  OpenAI), Gemini u **otro compatible con la API de OpenAI** (dirección + modelo). Se usa el mismo
  cliente de `services/ia/texto.js`, con una configuración aparte de la de las ideas del día a día.
- **Clave**: la escribe Walter en un campo de contraseña; se guarda **cifrada** (AES-256-GCM con una
  clave del servidor fuera de la base) y nunca se devuelve completa (solo «termina en ••••7f3a»).
  Si hay variable de entorno, gana la variable.
- Creatividad (temperatura), largo máximo por capítulo, precios por millón de tokens, **topes** por
  cuadernillo y por mes, **quién puede generar** (superadmin; directivos sí/no), instrucciones extra
  (se suman al contrato, nunca lo reemplazan), **Probar conexión**.

### 2. Generar desde el Plan (F4, ahora con la IA configurable)
- En cada materia del plan, «Generar con IA»: ejes del DCP a cubrir (salen del texto del DCP de esa
  materia, por sus páginas), páginas (12/20/30/40), enfoque (teoría/equilibrado/práctica), diseño,
  actividades por capítulo, **documentos de apoyo** (PDF/Word por el motor) y observaciones.
- Costo estimado antes; el trabajo corre en el servidor (cola del motor) con avance por pasos:
  leer DCP y documentos → índice → capítulo por capítulo → control contra el DCP.
- El resultado queda como **borrador de la biblioteca**: no lo ven los docentes hasta «Pasar a la biblioteca».

### 3. Revisión y parámetros de cada cuadernillo
- **Control contra el DCP**: la IA recibe los aprendizajes específicos de la materia (texto del DCP en sus
  páginas) y un resumen del cuadernillo; devuelve por cada aprendizaje *cubierto / a medias / falta* y
  dónde. Botones «Completar» / «Agregar» por ítem y «Completar todo lo que falta».
- **Más páginas** (+8 / +16) y **enfoque**: la IA agrega bloques y actividades en los capítulos.
- **Ejercicios desde un documento**: se sube un PDF/Word (examen, guía, apunte); el motor lo lee; la IA
  arma N ejercicios de los tipos elegidos basados en ese texto, en una actividad nueva por capítulo o
  donde se indique. También desde el editor: «+ Agregar aquí → Ejercicios desde un documento».
- **Pedidos del directivo**: el directivo de la escuela ve el plan de su escuela (solo lectura del
  progreso) y deja pedidos por cuadernillo (más páginas, enfoque, temas, texto libre). El superadmin
  los responde o los **aplica con IA**. (E1: si el directivo también puede aplicarlos él mismo.)
- El superadmin abre cualquier cuadernillo de la biblioteca con el mismo editor.

### 4. Versiones (para todos: biblioteca y copias de docentes)
- **Cada cambio crea una versión** con autor, rol, origen (*a mano, IA, documento, control DCP, pedido
  del directivo, biblioteca*) y un resumen («+12 ejercicios desde Examen diciembre 2025.pdf»).
  Reemplaza el historial de 40 pasos: se guardan **todas**; los pasos chicos seguidos de la misma persona
  en pocos minutos se agrupan en una sola versión para no llenar la lista.
- **Guardar versión con nombre** («Antes del examen de diciembre»).
- **Ver** cualquier versión al lado de la actual con los cambios resaltados; **Volver a esta versión**
  crea una versión nueva igual a la elegida (también se puede deshacer). Deshacer sigue existiendo.
- **Novedades de la biblioteca**: si el cuadernillo de la biblioteca tiene una versión nueva, el docente
  ve «Hay una versión nueva» con «Ver qué cambió» y «Sumar a mi cuadernillo» (se agregan los bloques y
  actividades nuevos; lo que el docente cambió se mantiene).

### 5. Edición del docente y edición del alumno
- El mismo cuadernillo tiene dos ediciones. La **del docente** suma las **respuestas** y los bloques
  **«Solo para el docente»** (reemplaza «Ocultar al alumno»), más un bloque nuevo **Nota para el docente**
  (tiempos, orientaciones didácticas, materiales). La **del alumno** no los tiene.
- PDF docente y PDF alumno por separado; «Publicar» publica siempre la edición del alumno.

### Implementación de §4 y §5 (2026-12-05)
- `CuadernilloVersion` tiene dos clases: `paso` (foto antes de cada cambio, para Deshacer, las últimas 40) y
  `version` (cómo quedó, con número, autor, rol, origen, resumen y nombre; se guardan todas; los cambios a
  mano de la misma persona en 10 minutos se juntan). `services/cuadernilloVersiones.js`.
- Editor: botón **Versiones** (lista, guardar con nombre, ver, volver), **PDF docente** / **PDF alumno**,
  «Solo para el docente» (antes «Ocultar al alumno») y el bloque nuevo **Nota para el docente**.
- Copia del docente: guarda la versión y los bloques de la biblioteca que conocía (`baseVersion`,
  `baseIds`). Si la biblioteca cambia, aviso «Hay una versión nueva» con **Sumar a mi cuadernillo**
  (cada bloque nuevo va después del que lo precede; lo que el docente cambió o borró no se toca) o «Ahora no».
- Se registran versiones también desde el Armador (armado, ejercicios, completar), la importación y las copias.
- Novedad guiada `cuadernillo-versiones`. Pruebas: CU-09, CU-10 y E2E (versiones, ediciones, novedad de la biblioteca).

### Decisiones abiertas
- **E1.** ¿El directivo puede **generar y aplicar** con la IA (dentro de los topes), o solo **pedir** y lo
  aplica el superadministrador?
- **E2.** ¿Los docentes también pueden usar «Ejercicios desde un documento» en su copia (cuenta contra
  su tope diario de Ideas)? Recomendado: sí.

## Ampliación 3 — Columnas, línea de tiempo, lista para tildar, logo y encuadernar (implementado, dic 2026)

Pedido por Walter tomando como modelo el «Taller de robótica con Arduino» (que tenía buenas ideas, pero sin páginas, sin
números ni márgenes y con cajas cortadas entre hojas).

- **Bloques nuevos** (`services/cuadernillo.js`, `render.js`, `editor.js`, contrato de la IA en `cuadernilloIA.js`):
  `columnas` {titulo, items:[{titulo, texto}]} (2 o 3), `linea` {titulo, modo: horizontal|vertical, hitos:[{fecha,
  titulo, texto}]} (2 a 8) y `checklist` {titulo, items}. La IA los usa solo cuando el tema lo pide. Se agregan desde el
  «+» del editor y se editan con un formulario de renglones. Estilos para las tres plantillas. No hay un bloque de código
  general: cada cuadernillo es de un tema; los programas van en el ejercicio «¿Qué muestra la pantalla?».
- **Logo de la escuela** (`public/Logo.jpg`, embebido como data URI): en la carátula, chiquito en el encabezado de cada
  página y, en gris y muy suave, de fondo en el índice y en la página donde empieza cada capítulo.
- **Encuadernar** (`?encuadernar=1`, botón en la barra del PDF): margen de 25 mm del lado del lomo, alternado (impar a
  la izquierda, par a la derecha) para el anillado; el número de página queda siempre del lado de afuera. Para imprimir
  doble faz.
- Novedad guiada `cuadernillo-bloques-encuadernar`. Prueba CU-11.
