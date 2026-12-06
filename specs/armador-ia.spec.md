# Armador IA — una IA propia que arma cuadernillos

Estado: **APROBADA** (Walter, 05/12/2026: «quiero que continúes con la versión del "armador" de
cuadernillos por IA así ya lo conecto y empieza a trabajar»; maqueta `maqueta-armador.png` aprobada).
Relacionadas: `specs/cuadernillo-ia.spec.md` (contrato de piezas, editor, biblioteca, plan por DCP).

## Para qué

Que los cuadernillos de la biblioteca los arme una IA configurada en el servidor, sin pedírselos a
Claude cada vez. El superadministrador conecta uno o más proveedores, define **tareas** (un modelo +
un tipo de trabajo + su prompt) y las lanza sobre **archivos de trabajo** (libros, apuntes, exámenes).
Lo que sale se aplica a los cuadernillos: imágenes al banco, borradores a la biblioteca, ejercicios y
controles a un cuadernillo existente.

## Pantalla: Superadmin → Armador IA (`/superadmin/armador`)

Pestañas: **Tareas · Trabajos · Archivos de trabajo · Banco de imágenes · Cuadernillos · Conexiones**.

### Conexiones (`ArmadorConexion`)
- Proveedor: DeepSeek, OpenAI, Claude (Anthropic, capa compatible), Gemini, **OpenCode Zen**
  (`https://opencode.ai/zen/v1`, solo los modelos que atiende por `/chat/completions`), **OpenCode Go**
  (`https://opencode.ai/inference/go/openai/v1`, solo modelos chat-completions) u «Otro compatible»
  (cualquier API con `/chat/completions` y `/models` al estilo OpenAI). Dirección solo `https://`.
- **AR-R1** La clave la pega el superadmin; se guarda cifrada (AES-256-GCM, llave derivada de
  `ARMADOR_CLAVE` o `JWT_SECRET`) y **nunca** vuelve al navegador: solo se muestran los últimos 4.
  Si cambia el secreto, hay que volver a cargarla.
- «Traer modelos» lista los modelos del proveedor y marca los que parecen de visión (se corrige a mano).
- «Probar» manda un pedido mínimo y guarda el resultado.

### Tareas (`ArmadorTarea`)
Nombre, tipo, conexión, modelo, prompt, temperatura, máximo de tokens, precios (US$ por millón de
tokens, entrada y salida) y **tope por trabajo** en US$.

| Tipo | Hace | Entra | Sale |
|---|---|---|---|
| Extraer imágenes | Saca las figuras del PDF (`pdfimages`), descarta chicas y repetidas; la IA de visión dice cuáles sirven y las etiqueta. Si el PDF es escaneado, la IA marca regiones en cada página. | PDF o imagen + rango de páginas | Banco de imágenes |
| Guardar capturas | Mira las páginas de a 3 y recorta las partes importantes (tablas, esquemas, resúmenes). | PDF + rango | Banco (tipo captura) |
| Armar cuadernillo | Lee el DCP de la materia (PDF curricular de la escuela, desde su página) y los archivos de apoyo; propone índice, escribe cada capítulo (puede usar imágenes del banco por ID) y el cierre. | Escuela + materia del plan + páginas, enfoque, ejes, observaciones, diseño | Cuadernillo de biblioteca **en revisión** |
| Ejercicios desde un documento | Por capítulo, arma una actividad nueva a partir del documento. Guarda versión (se deshace). | Cuadernillo + archivos + tipos + cantidad | Actividades en el cuadernillo |
| Control contra el DCP | Lista los aprendizajes del DCP y dice cubierto / parcial / falta. | Cuadernillo | Informe y % (queda en el cuadernillo) |
| Libre | El prompt del superadmin sobre los archivos. | Archivos | Texto |

- **AR-R2** El prompt de la tarea **se suma** a las reglas fijas de cada tipo (formato JSON, contrato
  de piezas, español rioplatense); no las reemplaza. Todo lo que vuelve se valida con
  `services/cuadernillo.js` (lo que no cumple el contrato se descarta).
- **AR-R3** Nunca viajan datos de alumnos: las entradas son libros, apuntes, el DCP y cuadernillos.

### Trabajos (`ArmadorTrabajo`) y cola
- Corren en el servidor (`services/armador/cola.js`), de a uno por proceso, con reclamo atómico en
  Mongo; se ven los pasos, el avance y el costo. Se pueden cancelar.
- **AR-R4** Al pasar el tope de la tarea el trabajo se corta; lo ya guardado (imágenes) queda.
- Un lote de imágenes que falla se saltea; tres fallas seguidas cortan el trabajo.
- Un trabajo que queda «corriendo» más de una hora (reinicio del servidor) pasa a error.

### Archivos de trabajo (`ArmadorFuente`)
- PDF, Word, imágenes, texto (hasta 200 MB c/u).
- **AR-R5** Se guardan en `archivos/armador/` (fuera de `public/`): no se bajan por URL ni se
  comparten con las escuelas. No entran al backup (copias de originales que el superadmin conserva;
  lo extraído sí se respalda).

### Banco de imágenes (`BancoImagen`)
- WebP ≤ 1600 px en `public/archivos/banco/`, con título, descripción, etiquetas y **fuente** (libro
  y página). Sin duplicados (huella SHA-1).
- **AR-R6** Derechos de autor: cada imagen guarda de dónde salió y, al usarla en un cuadernillo, la
  fuente se agrega al epígrafe. Uso educativo dentro de la escuela.
- El superadmin edita título/etiquetas o la quita del banco (los cuadernillos que ya la usan la conservan).
- Docentes: en el editor, **Agregar → Imagen guardada** busca en el banco (`GET /cuadernillos/banco/buscar`).

### Cuadernillos (revisión)
- **AR-R7** Lo que arma el Armador queda `estado: 'revision'`: ningún docente lo ve ni lo copia.
  El superadmin lo abre en el editor (sin escuela; sin IA del docente ni «Publicar»), lo corrige y lo
  pasa a la biblioteca (o lo vuelve a revisión).

## Producción

- Requiere `poppler-utils` en el VPS (pdfinfo, pdftotext, pdftoppm, pdfimages). Si faltan, la
  pantalla lo avisa. **Instalarlo necesita el OK de Walter.**
- `ARMADOR_CLAVE` opcional (si no, se usa `JWT_SECRET`).
- `ARMADOR_HTTP_LOCAL=1` solo para pruebas locales (permite una IA falsa en 127.0.0.1; nunca en producción).

## Pruebas

- Unitarias: `tests/unit/armador.test.js` (AR-01…AR-06).
- Integración con Mongo e IA falsa: los seis tipos, tope, sin duplicados.
- E2E: conexión → modelos → probar → subir → tareas → trabajos → banco → revisión → biblioteca →
  docente usa una imagen guardada → control DCP → ejercicios.

## ¿Lleva novedad guiada?
Sí para docentes, dentro de la del editor (`cuadernillo-editor`, aún no publicada): «+ Agregar aquí»
menciona la **imagen guardada**. La pantalla del Armador es solo del superadmin: no lleva.

## Piloto automático

Estado: **APROBADA** (Walter, 05/12/2026: «Está bien, solo arma para una escuela por vez, sí que lo
reutilice»; maqueta `maqueta-piloto.png`). Implementada.

Pestaña **Piloto automático** del Armador. Recorre las materias del plan de **una escuela por vez**
(sectores elegidos; primero las marcadas «en preparación», después de 1.° a 7.° año) y con cada una:

1. **Arma el cuadernillo** con la tarea Redactor (tipo «Armar cuadernillo»). El Redactor suma como
   material de apoyo lo más pertinente de la **base de conocimiento** de la escuela (libros asignados).
2. **Lo controla contra el DCP** con la tarea Controlador (tipo «Control contra el DCP»).
3. **Completa lo que falta**: si cubre menos de la cobertura mínima (85 % por defecto), el Redactor
   escribe explicación, ejemplo y actividad para cada aprendizaje que falta (acción `completar`; deja
   una versión para deshacer) y se vuelve a controlar. Hasta 2 vueltas (configurable).
4. **Queda «en revisión»**. La pestaña Cuadernillos muestra cuántos hay para revisar.

- **AR-R8 Reutilizar**: si otra escuela ya tiene el cuadernillo de esa materia (en la biblioteca o en
  revisión), se **copia** a esta escuela en revisión, sin gasto (con sus imágenes propias).
- **AR-R9** Nunca toca lo que la escuela ya tiene (en la biblioteca o en revisión): esa materia queda
  «salteada».
- **Límites**: horario y días (hora de Mendoza; puede cruzar la medianoche), máximo de cuadernillos
  por día, tope de gasto por día (al llegar se pausa hasta el día siguiente) y por mes.
- **Fallas**: un paso que falla se reintenta; con 3 errores seguidos la materia queda «frenada» y el
  piloto sigue con la siguiente. Se puede reintentar, subir, bajar o saltear cada materia.
- Una sola materia a la vez; los 2 procesos de PM2 no se pisan (reclamo atómico del piloto).
- Datos: `ArmadorPiloto` (ajustes + fila); los trabajos del piloto llevan `piloto: true`.
- Diferencia con la maqueta: no hay «campana» en la plataforma; el aviso queda en la pestaña
  «Cuadernillos (N para revisar)».
- Pruebas: AR-08 (horario) y E2E completo (fila, pasos, completar ×2, tope diario, reuso en otra
  escuela, mover y saltear).

## Temario del DCP (implementado, dic 2026)

Pedido por Walter: «que se extraigan los temas que tiene que dar cada materia según el DCP, y en base a eso se arme el
cuadernillo», y «que antes de armar se revise el banco, las imágenes y capturas, lo que se haya sacado de los archivos».

**Por qué.** Antes el Redactor recibía el texto crudo del DCP cortado en 14.000 caracteres (los últimos ejes de un DCP
largo no llegaban), proponía el índice a ojo y recién el Controlador comparaba —sacando su propia lista cada vez, así que
el porcentaje variaba entre corridas—. El material del banco y de la base se buscaba una sola vez con el nombre de la materia.

**Cómo funciona ahora.**
1. **Temario** (`models/DcpTemario.js`, `services/armador/temario.js`): uno por materia del plan (el DCP es provincial).
   La IA lee el DCP **entero**, por partes de ~9.000 caracteres si es largo, y devuelve ejes y temas; se juntan los ejes
   repetidos entre partes y se numeran (1, 1.1, 1.2…). Se guarda con el `hash` del texto del DCP y se reutiliza mientras
   no cambie. Si alguien lo corrigió a mano (`editado`), nunca se pisa solo.
2. **Redactor**: pasos «Temario del DCP» → «Leer los archivos de apoyo» → «Proponer el índice» (cada capítulo dice qué
   códigos cubre; `TM.repartir` saca códigos inventados o repetidos y ubica los que quedaron sueltos en el capítulo de su
   eje) → «Buscar material para cada capítulo» (imágenes y capturas del banco por `$text` con el título y los temas del
   capítulo, sin repetir entre capítulos; fragmentos de la base de conocimiento de la escuela) → un paso por capítulo, que
   recibe SUS temas con código y SU material → cierre. El cuadernillo guarda `temario: { hash, firma, mapa }`.
3. **Controlador**: mide contra el temario guardado, un ítem por código (lo que la IA no nombra cuenta como «falta»);
   guarda `controlDcp.temarioFirma`. Sin DCP en PDF, sigue como antes.
4. **Completar**: los ítems que faltan van con su código.
5. **Diseños curriculares → Temarios por materia** (centroIA.js): lista de las materias de la escuela con su estado
   (Sin sacar, Listo, Corregido a mano, El DCP cambió, Falta el DCP en PDF), «Sacar los que faltan» y por materia
   «Sacar temario» / «Volver a sacar» / «Ver y corregir». El editor agrupa por eje (renombrar, quitar, agregar temas y
   ejes), muestra la cobertura del último control del cuadernillo de la escuela si se hizo con esta misma versión del
   temario (`firma`), y al guardar renumera. Sacar un temario es un trabajo (`parametros.accion = 'temario'`) que puede
   correr cualquier tarea Redactor o Controlador; se ve en la barra de estado y en Trabajos como «Temario del DCP».

Endpoints: `GET /superadmin/armador/temarios?escuela=`, `GET|POST /superadmin/armador/temarios/:planMateria`,
`POST /superadmin/armador/temarios-sacar` (`{escuela, tarea, planMateria | faltantes, forzar}`). Respaldo: `dcptemarios`.
Pruebas: AR-13, AR-14 (unitarias); E2E con la IA de prueba (armar, reutilizar, controlar, vista y edición).

## Varios trabajos a la vez (implementado, dic 2026)

Hasta `ARMADOR_A_LA_VEZ` trabajos corren juntos entre todos los procesos (por defecto 3; de 1 a 8): por ejemplo sacar
imágenes de un libro mientras se arman cuadernillos. Cada proceso toma de la cola mientras haya lugar y, después de tomar
uno, controla el total en la base (si el otro proceso llenó el lugar, lo devuelve a la cola). Cada trabajo renueva un
`latido` por minuto: uno «corriendo» sin latir hace 3 minutos quedó huérfano (cada subida de un parche recarga el servidor)
y **vuelve solo a la cola una vez** (`reintentos`); si se corta de nuevo, queda con error. Si lo habían mandado a cancelar,
queda cancelado, y «Cancelar» sobre uno huérfano lo cancela al instante (antes el pedido no lo leía nadie y quedaba
«trabajando» hasta una hora). La barra de estado muestra «Trabajando en N cosas a
la vez» y la lista de los demás.

## Libros: ficha, repetidos y lo que se hizo (implementado, dic 2026)

Pedido por Walter: «que figure si se hizo una extracción de imágenes o temas, que se identifique si el libro ya es
repetido, que identifique de qué se trata para etiquetarlo, y presentame mejor los archivos cuando vaya a hacer una tarea».

- **Al subir**: nombre limpio (`FU.limpiarNombre` saca la extensión y los «(z-library.sk, 1lib.sk…)»; el original queda en
  `archivo`), `hash` sha1 del contenido —un archivo idéntico no se guarda: responde «ya estaba: …»— y aviso de «parece el
  mismo libro que…» (`parecidoA`, por palabras del título y páginas parecidas).
- **Ficha** (`ficha`): un trabajo `accion: 'ficha'` con la tarea Controladora del piloto (o la primera de texto activa)
  lee las primeras 12 páginas y los datos del PDF y guarda título, autor, de qué trata, etiquetas y especialidades del plan.
  Con el título real se vuelve a buscar el parecido. «Etiquetar los que faltan» pone al día los que se subieron antes
  (calcula el hash, marca repetidos exactos y lanza las fichas).
- **Lo que se hizo** (`FU.usoDe`): imágenes y capturas guardadas en el banco y qué páginas se procesaron (de los trabajos
  terminados), en la base de cuántas escuelas está y en cuántos cuadernillos se usó como apoyo.
- **Libros y archivos**: una tarjeta por archivo con todo lo anterior.
- **Al lanzar una tarea**: tarjetas con buscador; cada una dice qué páginas ya se procesaron con ese tipo de tarea, ofrece
  «Seguir desde la N» (y «Todo») y abajo resume cuántos archivos y páginas se eligieron.

Pruebas: AR-16; E2E con la IA de prueba (subida, repetido, ficha, tarjeta, selector).

## Banco de ejercicios, «todo lo que encuentre» y tareas a varios libros (implementado, dic 2026)

- **Banco de ejercicios** (`models/BancoEjercicio.js`): la tarea Ejercicios **sin cuadernillo** recorre el libro de a 8
  páginas y transcribe los ejercicios que el libro trae (no inventa) al formato del cuadernillo, con su respuesta (si el
  libro no la da, la resuelve), tema, etiquetas y página. Sin repetir (hash). Con cuadernillo, sigue como antes. El Redactor
  busca hasta 4 ejercicios del banco por capítulo (por `$text` con sus temas) y puede usarlos en la actividad.
- **Todo lo que encuentre**: en imágenes, capturas y ejercicios, `cantidad: 0` = sin máximo (recorre el rango entero, sin
  el límite de 80 páginas de las capturas); lo frena el tope de gasto de la tarea. Viene tildado por defecto.
- **Varios libros × varias tareas** (Libros y archivos → casillas, «Elegir todos», «Lanzar tareas»): `POST
  /trabajos-lote` crea un trabajo por libro y tarea (imágenes, capturas, ejercicios, libre). Páginas «seguir donde quedó»
  (después de lo último que ese tipo de tarea ya hizo; si ya lo hizo entero, se saltea) o «todo el libro». Las tareas cuyo
  modelo no ve imágenes no se pueden elegir para imágenes o capturas.
- La tarjeta del libro y el selector muestran también los ejercicios sacados y sus páginas. Respaldo: `bancoejercicios`.
- **Traer los PDF de los docentes** (Libros y archivos): lista los PDF que los docentes adjuntaron a sus actividades
  (`GET /docentes-pdf`, con docente, curso, escuela y actividad) y copia los elegidos a los archivos de trabajo con su
  `origen` (`POST /docentes-pdf/traer`; solo URLs que son adjuntos de una actividad; repetidos por hash). No se listan
  las entregas de los alumnos ni los archivos privados de la base de conocimiento de cada docente.
- Lo elegido en la lista sobrevive a la actualización automática (antes se borraba a los 4 s); la lista solo se
  repinta si cambió algo.
