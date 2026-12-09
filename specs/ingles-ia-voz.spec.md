# Inglés con IA de voz — práctica oral y compañera del aula

> **Estado:** APROBADA la parte visual y el diseño de la parte hablada (Walter, 2026-12-08:
> "me parece bien, continúa"). La parte visual (V1) se programa ya; la voz espera la prueba F0.
> Flujo SDD: arquitecto → **spec aprobada** → tester → implementador → revisor.
> Base: `origin/main` v1.0.151. Presupuesto: Sheet "Presupuesto: IA de voz para Inglés".

## Decisiones de Walter ya tomadas (2026-12-04)

| # | Decisión |
|---|---|
| W1 | **IA por API**, de un proveedor chino, la de **menor latencia**. No se instala un servidor de IA propio. |
| W2 | **Los dos modos:** cada alumno practica por su cuenta **y** la docente la usa con toda la clase en el aula. |
| W3 | **Solo en las materias de Inglés:** se activa sola por el nombre de la materia y el administrador puede sumar o sacar materias. |
| W4 | **Programa aparte**, pero se ve como **una solapa dentro de la materia**, con la misma sesión. |
| W5 | **Progreso tipo Duolingo** guardado en el servidor: experiencia, racha, niveles, insignias. |
| W6 | **Ranking entre compañeros.** |
| W7 | **La docente ve el progreso** y, si quiere, **usa los puntajes para la nota**. |
| W8 | **Más visual, estilo Duolingo** (2026-12-06): camino de lecciones, ejercicios con imágenes, vidas, festejo al terminar. Mockups aprobados 2026-12-08. |
| W9 | **Vidas sí**, pero nunca se paga ni se espera: se recuperan repasando los errores (2026-12-08). |
| W10 | **Miniaturas dibujadas** (no fotos), originales, del mismo estilo; la docente puede cambiar cualquiera por una imagen suya (2026-12-08). |

## Ampliación V: camino visual estilo Duolingo (W8–W10)

Todo lo de esta sección **no usa la IA de voz ni la cuenta de Alibaba**: anda con lo que ya hay.
Por eso se programa primero (fase **V1**), detrás del mismo módulo `ingles`.

### La unidad de la docente

- La docente arma **unidades** ("Unit 4 · Food and drinks") con su **nivel** (A1, A2, B1…) y una
  lista de **palabras** (hasta 40): la palabra en inglés, su significado en castellano, una
  **miniatura** y, opcional, una **frase de ejemplo** en inglés con su traducción.
- Botones de ayuda (si la IA de texto está configurada en el servidor):
  **"Dibujar con IA"** hace la miniatura de una palabra y **"Sugerir frases"** completa las frases
  que faltan. A la IA solo le llega la palabra o la lista de palabras: ningún dato de nadie.
- **Miniaturas (W10):** dibujos SVG originales y simples. Se guardan en un **banco de miniaturas de
  la escuela**: si otra docente (o la misma, en otra unidad) usa "apple", la miniatura aparece sola.
  La docente puede **subir una imagen suya** en cualquier palabra; se comprime como las fotos de las
  novedades. El SVG de la IA se **limpia** antes de guardarlo (solo figuras: sin scripts, sin
  enlaces, sin texto) y se muestra siempre como imagen.
- Una unidad está en **borrador** o **publicada**; los alumnos ven solo las publicadas, en el orden
  que elige la docente.

### El camino (lo que ve el alumno)

- Arriba, siempre: **racha** (días), **XP** de la semana y **vidas**.
- Cada unidad es un tramo del camino. Cada **4 palabras** hay una **lección**; cada dos lecciones,
  un **repaso**; al final de la unidad, un **cofre** (XP extra). Se desbloquean en orden.
- Los nodos de **hablar con la IA** aparecen cuando exista la voz (fase V3); antes no se muestran,
  para no prometer lo que todavía no hay.

### Los ejercicios visuales (sin micrófono)

Cada lección tiene 8 ejercicios, mezclados, armados de las palabras de la unidad **sin IA** (gratis):

| Tipo | Qué hace |
|---|---|
| **Tocá la imagen** | Se escucha y se lee la palabra; hay 4 miniaturas y se toca la correcta. |
| **Escuchá y elegí** | Se escucha la palabra o la frase (voz del navegador, gratis); se elige entre 4 escritas. |
| **¿Qué significa?** | Palabra en inglés → se elige el significado entre 4. |
| **Ordená la frase** | La frase de ejemplo en fichas desordenadas, con la traducción como guía. |
| **Completá** | La frase con un hueco; se elige la palabra que va. |
| **Uní los pares** | 4 palabras en inglés con sus 4 significados. |

- La **corrección la hace el servidor**: el navegador no recibe las respuestas antes de contestar.
- La voz que lee es la del navegador (inglés de EE. UU. o Reino Unido), con botón para escucharla
  **lenta**. Si el equipo no tiene voces en inglés, se muestra solo el texto.

### Vidas (W9)

- 5 vidas. Cada error en una lección resta una. Al día siguiente vuelven las 5.
- Sin vidas no se empieza una lección nueva, pero aparece **"Recuperar vidas"**: un repaso de los
  errores de ese alumno, donde cada acierto devuelve una vida. **Nunca** se paga, se espera ni se ve
  publicidad, y no hay monedas.
- La docente puede **apagar las vidas** en su materia.

### XP, racha, insignias, ranking (W5, W6)

- **XP:** lección 10 + 1 por acierto + 5 si fue perfecta; repaso igual; cofre 20. Repetir una
  lección ya hecha da la mitad. **Tope diario: 150 XP**.
- **Racha:** días con al menos una lección terminada. Sábados, domingos y los días de **feriado o sin
  clase del calendario escolar** no la cortan.
- **Palabra dominada:** 3 aciertos. Se ven en verde en la unidad.
- **Insignias** de esta fase: primera lección, lección perfecta, racha de 3, 7 y 30 días, unidad
  completa, 25 y 100 palabras dominadas.
- **Ranking del curso:** de la semana (se reinicia el lunes) y del año; los 10 primeros y la
  posición propia. Lo muestra con apodo **no**: con el nombre, porque es entre compañeros del mismo
  curso (como la lista de Personas). La docente lo puede apagar.
- **Fin de lección:** XP ganada, precisión, racha, insignias nuevas y puesto en el ranking.

### La docente ve

- **Progreso del curso:** por alumno, XP de la semana y total, racha, lecciones hechas, precisión,
  última práctica; quién no practicó en 7 días.
- **Palabras que más le cuestan al curso** (las de más errores).
- La **nota sugerida** (W7) llega con la evaluación oral (V3): con solo ejercicios visuales sería
  medir la parte fácil.

## Ampliación H: la parte hablada en detalle (2026-12-07)

Reemplaza y detalla "Modo 1" para cuando exista la voz (V3, después de F0).

- **Cinco actividades habladas:** *Charla* (conversación libre del tema), *Juego de roles* con
  **misiones** que se tildan solas cuando el alumno las dice ("pedí una bebida", "preguntá el
  precio"), *Repetí conmigo* (frases de la unidad), *Describí la lámina* (la IA ve la imagen de la
  docente) y *Preguntas rápidas* (5 preguntas, 1 minuto).
- **Ayudas:** *Pista* (2 o 3 formas de contestar), *Más lento*, *Repetí*, *¿Qué dijo?* (traduce
  solo esa frase). El alumno puede **interrumpir** a la IA: se calla y escucha.
- **Corrección en el momento:** lo dicho mal se subraya y abajo aparece la forma correcta; la IA lo
  repite bien en su respuesta, sin cortar la charla.
- **Pronunciación honesta:** la IA de voz no da un puntaje por sonido confiable. En *Repetí conmigo*
  se compara **lo que la IA entendió** con la frase esperada, palabra por palabra: verde (bien),
  amarillo (casi), rojo (no se entendió); hasta 3 intentos, con "escuchar lento" y "solo esta
  palabra". Lo calcula el servidor: parejo y sin costo extra.
- **Nivel que se acomoda:** si le cuesta, la IA habla más lento y con frases más cortas; si va bien,
  sube un poco, sin pasarse del nivel de la unidad.
- **Sin micrófono** (permiso negado o mucho ruido): puede escribir; suma menos XP.
- **Devolución:** los 4 aspectos, los errores con la forma correcta, las palabras usadas (verde) y las
  que faltaron, y **"Practicar estos errores (1 min)"**, que arma un *Repetí conmigo* con lo suyo.
- **Reloj a la vista:** minutos de la sesión y los que le quedan en el día (D1).

## Problema

En Inglés la parte oral es la que menos se practica: en una clase de 30, cada alumno habla unos
pocos minutos por semana, y practicar solo en casa no tiene quién conteste ni corrija. La docente
tampoco tiene cómo saber quién practicó ni cómo viene cada uno en lo oral.

## Qué es

Una IA que **habla en inglés** con el alumno sobre **lo que la docente está dando** (la unidad, el
vocabulario, las estructuras), lo corrige con suavidad y le va sumando experiencia. En el aula,
la misma IA acompaña a la docente: conversa con la clase, propone diálogos, hace preguntas.

## Proveedor (W1)

- **Qwen 3.8 Omni Flash Realtime** (Alibaba Cloud Model Studio, región internacional Singapur).
  Recibe voz y responde con voz **en un solo paso** (menor latencia que encadenar escuchar →
  pensar → hablar), y además puede **ver una imagen** (la lámina de la docente).
- Precio al 04/12/2026: US$ 0,93 por millón de tokens de audio que entra, US$ 1,87 por millón de
  audio que sale, US$ 0,23 por millón de texto o imagen que entra. Con 120 alumnos × 8 prácticas
  de 10 min por mes: **≈ US$ 66/mes** (peor caso; ver la Sheet).
- **Adaptador intercambiable:** el proveedor vive detrás de una sola interfaz
  (`services/ingles/proveedor.js`), así que pasar a DeepSeek (3 pasos, ≈ US$ 156/mes) u otro es
  cambiar una variable de entorno, sin tocar el resto.
- **F0 decide con números:** antes de construir nada, una prueba mide desde el VPS la latencia
  real (desde que el alumno termina de hablar hasta que escucha la respuesta) de Qwen y de
  DeepSeek, y el costo de 10 conversaciones de prueba (entran en la cuota gratis de Qwen).

## Arquitectura (W4)

- **Programa aparte:** un proceso nuevo de PM2, `classroom-ingles`, como `classroom-media`. Si se
  cae o se lo apaga, la plataforma sigue igual.
- **Misma sesión, sin otro login:** igual que la sala en vivo, la plataforma le firma al alumno
  un **ticket corto** (JWT, 2 min) con `{uid, curso, rol, tema, minutosRestantes}` y el proceso
  de Inglés confía solo en eso. Express lo publica en `/ingles/*` (proxy), así que es el mismo
  sitio y no hace falta otro certificado.
- **La clave de la API nunca llega al navegador.** El audio va navegador ↔ `classroom-ingles` ↔
  Qwen. Si F0 muestra que ese salto extra agrega demasiada demora, se evalúa el acceso directo
  por WebRTC con credenciales de un solo uso (solo si Alibaba lo ofrece).
- **Guarda en la misma base** (MongoDB), en colecciones propias: `inglesTemas`, `inglesSesiones`,
  `inglesProgreso`, `inglesInsignias`.

## Dónde aparece (W3)

- Una materia es "de Inglés" si su nombre coincide con `/ingl[eé]s|english/i`, **salvo** que el
  administrador la haya marcado distinto: `Course.ingles` = `null` (automático), `true` o `false`.
- Además, la escuela tiene el módulo **"Inglés con IA"** en `config/modulos.js`, **apagado de
  entrada**. Lo prende el superadmin (ver Privacidad).
- En esas materias aparece una solapa **"Speaking"** (alumno y docente). En las demás no existe
  nada: ni la solapa, ni las rutas (404).

## La docente: qué está dando

Antes de que nadie practique, la docente carga el **tema activo** de la materia:

- **Unidad / tema** ("Unit 4 – Food and drinks").
- **Vocabulario** (lista de palabras o frases).
- **Estructuras** ("There is / there are", "some / any").
- **Nivel** (A1, A2, B1…), que regula la velocidad y la dificultad con que habla la IA.
- **Situación** opcional para un juego de roles ("Estás en un restaurante y pedís la comida").
- **Lámina** opcional (imagen) que la IA puede ver y comentar.

Los temas quedan guardados y se pueden reusar o copiar a otra materia. Uno solo está **activo**
por materia; es el que usan las prácticas y el modo aula.

## Modo 1: práctica del alumno (W2)

1. Entra a la solapa *Speaking*: ve el tema activo, su racha y su nivel, y el botón **"Practicar"**.
2. La IA lo saluda por un apodo (no por su nombre, ver Privacidad) y arranca la conversación
   sobre el tema. El alumno habla **manteniendo apretado** un botón grande (por defecto) o en
   manos libres. Abajo se ven los **subtítulos** de los dos.
3. La IA corrige con suavidad, repitiendo bien lo que el alumno dijo mal, y empuja a usar el
   vocabulario del tema. Responde **solo** en inglés y **solo** sobre práctica de inglés.
4. Al terminar (o al llegar al límite de minutos), la IA devuelve una **evaluación en texto**:
   pronunciación, uso del vocabulario, gramática, fluidez (1–5 cada una), las palabras del tema
   que usó bien, y una devolución breve en castellano.
5. Se suman la experiencia y la racha, y se muestran las insignias nuevas.

## Modo 2: en el aula con la docente (W2)

- La docente abre **"Modo aula"** en la compu del aula (proyector y parlante).
- Habla la docente o el alumno al que ella le da la palabra (botón de la docente). La IA responde
  en voz alta y en pantalla grande: propone diálogos, hace preguntas a la clase, dicta, lee.
- Botones rápidos: *"Preguntale a la clase"*, *"Diálogo de ejemplo"*, *"Más lento"*, *"Repetí"*,
  *"Corregí lo que dijo"*.
- No suma experiencia individual (no se sabe quién habló), salvo que la docente elija al alumno.

## Progreso y ranking (W5, W6)

- **Experiencia (XP):** por minuto hablado, multiplicado por el puntaje de la sesión. Un tope
  diario de XP evita que se gane "dejando el micrófono abierto".
- **Racha:** días seguidos con al menos una práctica de 3 minutos hablados. Feriados y vacaciones
  del calendario escolar no la cortan.
- **Niveles:** 1 a 20, con nombres en inglés ("Beginner", "Explorer", "Speaker"…).
- **Insignias:** primera conversación, 7 días seguidos, 30 días, "dominé la unidad", 100 palabras
  del tema usadas bien, etc.
- **Vocabulario dominado:** por tema, qué palabras ya usó bien (verde) y cuáles le faltan.
- **Ranking por curso:** de la semana (se reinicia el lunes) y del año. Muestra los **10 primeros
  y la posición propia**; nunca una lista de los últimos. La docente puede apagarlo por curso.
  Solo entre compañeros del mismo curso, nunca entre escuelas.

## La docente: progreso y nota (W7)

- **Tablero del curso:** quién practicó esta semana, minutos, racha, nivel, y el promedio de cada
  aspecto (pronunciación, vocabulario…). Marca a quien no practicó en 7 días.
- **Por alumno:** sus sesiones, la evolución de cada aspecto y las devoluciones de la IA.
- **Qué le cuesta al curso:** las palabras y estructuras del tema que menos se usan bien.
- **Nota sugerida (1–10):** calculada de los puntajes del período que ella elija. Es una
  **sugerencia**: la docente la ve, la cambia si quiere y recién ahí la pasa a la libreta de
  calificaciones con un botón. Nunca se carga sola.

## Privacidad (los alumnos son menores)

- **No se guarda la voz.** El audio pasa al proveedor y no se graba en ningún lado nuestro.
- **A la IA no se le manda ningún dato personal:** ni nombre, ni DNI, ni curso. El alumno es
  "Student" con un apodo que él elige (y que el sistema revisa que no sea su nombre).
- **Se guarda solo texto:** puntajes, minutos, palabras y la devolución. La **transcripción** de
  la conversación se guarda **30 días** para que la docente pueda revisarla, y después se borra
  (decisión abierta D2).
- **El módulo arranca apagado.** Al prenderlo, el superadmin confirma que la escuela tiene la
  autorización de las familias (la voz viaja a un servidor de Alibaba en Singapur).
- **Uso seguro:** la IA tiene instrucciones de no salir del tema ni de la práctica de inglés, y
  de no tratar temas inapropiados para menores. Si un alumno lo intenta, la IA vuelve al tema y
  la sesión queda **marcada** para la docente.

## Costos y límites

- **Minutos por alumno por día** (por defecto 15), configurables por escuela.
- **Tope mensual en dólares por escuela** (por defecto US$ 80): al 80 % se avisa al administrador;
  al 100 % se cortan las prácticas individuales hasta el mes siguiente (el modo aula sigue, con
  su propio tope).
- **Consumo a la vista:** en Superadmin → Videollamadas (o una solapa "IA") se ve el gasto del
  mes por escuela, por materia y por modo, calculado de lo que reporta el proveedor.

## Fases

| Fase | Qué | Se aprueba por separado |
|---|---|---|
| **V1** | **Camino visual**: módulo `ingles`, unidades con miniaturas, lecciones visuales, vidas, XP, racha, insignias, ranking y progreso de la docente. Sin voz. | Aprobada 2026-12-08 |
| **F0** | Prueba de latencia y costo desde el VPS (Qwen vs DeepSeek). Sin pantallas. | Sí |
| **F1** | Proceso `classroom-ingles`, materias de Inglés, tema activo de la docente, práctica individual con evaluación, límites y tope. | Sí |
| **F2** | Experiencia, racha, niveles, insignias, ranking, tablero de la docente y nota sugerida. | Sí |
| **F3** | Modo aula. | Sí |
| **V3** | La parte hablada de la Ampliación H dentro del camino (nodos de hablar) y la nota sugerida. | Sí |

## Pruebas (tester)

- Unitarias: detección de materias de Inglés (nombre + corrección del admin), ticket del proceso
  (sin ticket o vencido no hay conversación), que la clave nunca salga al navegador, que no se
  mande el nombre del alumno al proveedor, cálculo de XP con su tope, racha con feriados, ranking
  (solo el curso, 10 + la propia), tope mensual (80 % avisa, 100 % corta), nota sugerida que no
  se carga sola.
- Proveedor simulado: un "Qwen de mentira" local que responde audio fijo, para probar todo el
  recorrido sin gastar.
- Recorrido real en Chrome con micrófono falso: alumno practica 3 min, ve su evaluación y su XP;
  docente ve el tablero y pasa una nota.
- Prueba de carga moderada (con aviso previo a Walter): 30 conversaciones simultáneas contra el
  proveedor simulado, midiendo memoria y CPU del VPS.

## Habilitación: la prende el superadmin (Walter, 2026-12-04)

Esta funcionalidad es un **módulo opcional** del catálogo que ya existe (`config/modulos.js`,
`School.modules`, `middleware/modulos.js`). Se prende y se apaga **solo desde el superadmin**:
*Superadmin → Escuelas → Editar → Módulos*, igual que hoy *Recursos y reservas*, *Transmisión en
vivo* y *Hablar*. El administrador de la escuela **no** puede prenderlo (vive fuera de
`settings`, a propósito).

- **Arranca apagado** en todas las escuelas. Apagado = no aparece ninguna solapa y las rutas
  contestan 403 aunque se escriban a mano (fail-closed).
- **Id del módulo:** `ingles` · alcance `escuela+persona`.
- Segundo eje: *¿Qué docentes de Inglés lo usan?* Se puede arrancar con una sola docente.
- Además, un **interruptor general de emergencia** para el superadmin: corta la IA de voz en todas las escuelas si el gasto se dispara.
- Se agrega al catálogo **recién cuando su código existe** (regla del catálogo): no se publica
  un interruptor que no prende nada.
- Apagarlo **no borra datos**: al volver a prenderlo, todo sigue donde estaba.

## V1: detalles de implementación

- **Módulo `ingles`** en `config/modulos.js`, alcance `escuela+persona` ("¿Qué docentes de Inglés lo
  usan?"). El **alumno** ve la solapa si la escuela tiene el módulo, la materia es de Inglés
  (`Course.ingles`, W3) y alguno de sus docentes está habilitado.
- Solapa **"Inglés"** en la materia (icono `translate`), para docente y alumnos.
- Colecciones: `inglesunidades`, `inglesminiaturas`, `inglesprogresos`, `inglesintentos`,
  `inglescursos` (ajustes de la materia: vidas, ranking). Entran en el backup.
- Rutas en `/ingles/:courseId/...`; las del alumno exigen estar inscripto; las de la docente,
  dictar la materia y estar habilitada.
- **Novedad guiada:** sí, para la docente ("Inglés: armá tu primera unidad").

## Decisiones abiertas

- **D1** Minutos por alumno por día (propuesta: 15) y tope mensual por escuela (propuesta: US$ 80).
- **D2** ¿Se guardan las transcripciones en texto 30 días para que la docente las revise, o nada?
- **D3** ¿Quién crea la cuenta de Alibaba Cloud y con qué tarjeta? (la clave la carga Walter en el
  servidor, como la del correo).
- ~~**D4** ¿El ranking cuenta la semana, el año, o los dos?~~ Los dos, con selector (V1).
- **D5** ¿Para qué cursos/años arranca? (sugerido: un curso piloto en F1).
