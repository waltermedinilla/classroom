# Ideas para mi clase: análisis de materias y sugerencia de actividades con IA

> **Estado:** APROBADA por Walter el 2026-12-04 (D1–D3 respondidas).
> Flujo SDD: arquitecto → **spec aprobada** → tester → implementador → revisor.
> Base: `origin/main` v1.0.151. Comparte el adaptador de IA con `ingles-ia-voz.spec.md`
> (`services/ia/`), pero acá todo es **texto**, que es lo más barato.

## Qué pidió Walter

Una herramienta que, con IA:
1. analice las **materias similares** (la misma materia en distintas divisiones, años o docentes);
2. analice los **PDF que suben los docentes** (programas, cuadernillos, guías);
3. analice las **actividades que el docente ya dio**;
4. y con todo eso **le sugiera actividades nuevas** para hacer con los chicos: trabajos prácticos,
   evaluaciones, actividades de clase. Como lo que se hizo durante el año con sus materias cada vez
   que pedía un TP o una evaluación, pero dentro de la plataforma y para todos los docentes.

## Qué es

Una solapa **"Ideas"** en cada materia, solo para quien la dicta (dueño o co-docente).

### 1. El perfil de la materia (lo arma la IA, el docente lo corrige)
La IA lee lo que ya está en la plataforma y arma un resumen de una pantalla:
- **Programa:** los ejes y contenidos, sacados del PDF del programa que el docente suba o elija
  (o de un programa cargado a mano).
- **Lo que ya se dio:** los temas de las actividades publicadas y de sus adjuntos, con fecha.
- **Lo que falta del programa:** contenidos que todavía no aparecen en ninguna actividad.
- **Cómo trabaja:** qué tipo de actividades usa más (TP, cuestionario, práctica en máquina,
  análisis de caso, exposición) y cuáles casi no usa.
- **Nivel y contexto:** año, orientación (por ejemplo Tecnicatura en Programación) y el marco
  curricular, si el docente lo indica.

El docente puede corregir el perfil ("este tema ya lo di, pero en papel") y la IA lo tiene en cuenta.

### 2. Pedir una actividad
El docente elige **qué quiere** y la IA la arma completa, a partir del perfil:
- **Tipo:** trabajo práctico · evaluación · actividad de clase · proyecto · repaso.
- **Tema:** uno de los que faltan, uno ya dado (para repasar o profundizar) o uno escrito por él.
- **Duración / módulos**, **modalidad** (individual, grupal, en máquina, en papel) y alguna
  **indicación libre** ("que integre lo de la Copa Robótica", "con Python, no C++").

Lo que devuelve, con el formato que se usó durante el año:
- título, objetivo, consignas numeradas y paso a paso;
- materiales y tiempo estimado;
- **rúbrica** o criterios de corrección;
- **clave de respuestas / resolución** para el docente (no se publica a los alumnos);
- una versión adaptada opcional (más guiada) para quien la necesite.

El docente la lee, la **edita** y con un botón la convierte en **actividad borrador** de la
materia (con su fecha, puntaje y adjuntos), que publica cuando quiere. También puede descargarla
en Word o PDF.

### 3. Sugerencias por correo, una vez por semana (Walter, 2026-12-04)
- Cada semana (domingo a la tarde) le llega al docente un correo con **lo que le tocaría dar** esa
  semana en cada materia: lo que sigue del programa según lo que ya dio, y **3 ideas** de
  actividades para eso. Cada idea tiene un botón que abre la solapa *Ideas* con la actividad lista
  para desarrollar.
- **Darse de baja desde el propio correo:** un enlace "No quiero recibir estas sugerencias" que
  funciona con un toque, sin iniciar sesión (enlace firmado, de esa persona). Se puede volver a
  activar desde el perfil.
- **Solo a quien sigue trabajando en la escuela:** cuenta activa y al menos una materia activa
  este ciclo lectivo. Si deja de dictar, deja de recibirlo solo. Tampoco sale en vacaciones ni en
  receso (calendario escolar del libro de temas).
- Las mismas ideas se ven al entrar a la solapa.

### 4. Materias similares
- **Qué es "similar":** la misma materia (mismo nombre normalizado, ej. "Lenguajes de
  Programación") en otras divisiones o años de la escuela, y materias cuyo programa la IA detecta
  como muy parecido aunque se llamen distinto.
- **Para el docente:** "En *3° 2ª* esta materia ya dio *Funciones en Python* con un TP muy
  valorado" — puede pedir una actividad **inspirada** en esa. Solo ve el resumen y el título; el
  material completo de otro docente lo ve **solo si ese docente lo compartió** (decisión D1).
- **Para el jefe de sección y el directivo:** un cuadro de **cobertura del programa** por división
  ("3° 1ª dio el 70 % del programa; 3° 2ª el 45 %"), para coordinar entre docentes de la misma
  materia.

## Cómo lee los PDF

> Ahora lo resuelve el **motor de documentos** (`specs/motor-documentos.spec.md`), que comparten
> Ideas, el libro de temas e Inglés.

- El texto de los PDF se **saca en el servidor** (sin IA y sin costo). Solo ese texto va a la IA.
- Si el PDF es una foto escaneada (sin texto), se ofrece pasarlo por **OCR** con la API del mismo
  proveedor (DeepSeek cobra US$ 0,225 cada 1.000 páginas), avisando antes.
- Se guarda un **resumen** de cada PDF analizado, así la IA no lo vuelve a leer (ni a cobrar) cada
  vez; se recalcula si el archivo cambia.

## Proveedor y costo

- Texto con el modelo más barato que alcance: **DeepSeek V4.1 Flash** (o Qwen de texto), detrás
  del mismo adaptador que Inglés.
- Orden de magnitud: analizar una materia con un programa y 30 actividades (≈ 50.000 tokens) y
  generar un TP completo cuesta **menos de 2 centavos de dólar**. Con 60 docentes pidiendo 10
  actividades por mes: **del orden de US$ 10–15 por mes** (a confirmar en la Sheet de presupuesto,
  que se amplía con esta herramienta).
- **Tope mensual por escuela** en dólares y **pedidos por docente por día** (propuesta: 20), con el
  consumo a la vista del superadmin, igual que en Inglés.

## Lo que ve Walter (superadmin) — Walter, 2026-12-04

- **Todas las peticiones de todos los docentes**: qué pidió, en qué materia, qué le devolvió la IA,
  y la conversación completa si fue de ida y vuelta.
- **Hacia dónde va cada docente:** por docente y por materia, los temas y tipos de actividad que
  más pide, cuántas ideas convirtió en actividades reales y cuántas descartó.
- **Consumo** de cada uno en dólares.
- **Aviso al docente:** la solapa *Ideas* dice, en una línea fija, que las peticiones quedan
  registradas y que la administración de la plataforma puede verlas. Que el docente lo sepa es lo
  honesto, y evita que se use para cosas personales.

## Privacidad

- A la IA van **solo materiales del docente** (programa, consignas, adjuntos) y los títulos de
  actividades. **Nunca** entregas, notas ni nombres de alumnos.
- El material de un docente no lo ve otro docente salvo que lo comparta (D1).
- El módulo **"Ideas con IA"** arranca apagado por escuela; lo prende el superadmin.

## Quién ve qué

| Rol | Qué puede |
|---|---|
| Docente (dueño o co-docente) | Perfil, pedir actividades, sugerencias, ver similares (resumen). |
| Jefe de sección / taller | Lo anterior en sus materias + cobertura del programa de sus secciones. |
| Directivo / admin | Cobertura de todas las materias y consumo (el módulo lo prende el superadmin). |
| Alumno | Nada: solo ve la actividad cuando el docente la publica. |

## Fases

| Fase | Qué |
|---|---|
| **F1** | Perfil de la materia (programa + actividades + PDF) y pedir una actividad completa que se convierte en borrador. Topes y consumo. |
| **F2** | Correo semanal con lo que le tocaría dar (con baja en un toque), materias similares, y la vista de todas las peticiones para el superadmin. |
| **F3** | Cobertura del programa para jefes y directivos; compartir actividades entre docentes. |

## Pruebas (tester)

- Extracción de texto de PDF reales (con texto, escaneado, protegido) sin romperse.
- Que a la IA nunca le llegue un dato de alumno (prueba que inspecciona lo enviado).
- Proveedor simulado para probar el recorrido sin gastar; la actividad generada se convierte en
  borrador con sus campos y la clave de respuestas **no** queda visible para alumnos.
- Topes: el pedido 21 del día se rechaza con un mensaje claro; el tope mensual corta.
- Permisos: un docente no puede pedir ideas de una materia que no dicta ni ver material no
  compartido.

## Habilitación: la prende el superadmin (Walter, 2026-12-04)

Esta funcionalidad es un **módulo opcional** del catálogo que ya existe (`config/modulos.js`,
`School.modules`, `middleware/modulos.js`). Se prende y se apaga **solo desde el superadmin**:
*Superadmin → Escuelas → Editar → Módulos*, igual que hoy *Recursos y reservas*, *Transmisión en
vivo* y *Hablar*. El administrador de la escuela **no** puede prenderlo (vive fuera de
`settings`, a propósito).

- **Arranca apagado** en todas las escuelas. Apagado = no aparece ninguna solapa y las rutas
  contestan 403 aunque se escriban a mano (fail-closed).
- **Id del módulo:** `ideas` · alcance `escuela+persona`.
- Segundo eje: *¿Qué docentes pueden pedir ideas?* (permite arrancar con dos o tres).
- El correo semanal es una opción dentro del módulo (prendida/apagada aparte).
- Se agrega al catálogo **recién cuando su código existe** (regla del catálogo): no se publica
  un interruptor que no prende nada.
- Apagarlo **no borra datos**: al volver a prenderlo, todo sigue donde estaba.

## Decisiones de Walter (2026-12-04)

- **D1** Cada docente elige, por actividad, **"compartir con colegas de la misma materia"**. Por
  defecto, no se comparte.
- **D2** **Sí** se analiza contra el diseño curricular oficial: el superadmin lo sube una vez por
  escuela y orientación, y todas las materias de esa orientación lo usan (pasa por el motor de
  documentos como `origen: curricular`).
- **D3** Todavía no hay registro de uso. Se arranca **midiendo**: topes iniciales generosos pero
  con freno (30 pedidos por docente por día y US$ 20 por mes por escuela), **editables por el
  superadmin** desde la pantalla de Ideas IA, que muestra el consumo real del mes. Al 80 % del tope
  mensual se avisa al superadmin; al 100 % se pausa hasta el mes siguiente o hasta que lo suba.

## Decisiones abiertas

Ninguna propia de Ideas: falta cerrar D-M2 y D-M3 en `specs/motor-documentos.spec.md`.

## Implementación (2026-12-04)

- Módulo `ideas` (dos ejes: escuela + docentes), topes por escuela editables en
  *Superadmin → Ideas IA* (D3), con el consumo del mes (Ideas + fichas + OCR + libro de temas).
- **F1**: solapa *Ideas* (`routes/ideas.js`, `services/ideas.js`, `public/js/ideas.js`): subir o
  elegir el programa, perfil (avance, lo dado, lo que falta, cómo trabaja), aclaraciones y diseño
  curricular, pedir una actividad, convertirla en **actividad borrador oculta** sin la clave, y
  bajarla en Word con la clave.
- **F2 (parte)**: materias similares (mismo nombre en otros cursos) y la pantalla del superadmin
  con todas las peticiones, la conversación completa y "hacia dónde va cada docente".
- Motor de documentos (ver su spec) para leer los PDF: a la IA va la ficha + la sección relevante.
- **Pendiente**: el correo semanal (con baja en un toque), la cobertura para jefes/directivos y
  "compartir con colegas" (D1).

## Ampliación: tipo, diseño y ejercicios (Walter, 2026-12-04, con maquetas aprobadas)

Pedir una actividad pasa a ser un recorrido de 4 pasos: **Tipo → Diseño → Ejercicios → Revisar**.

1. **Tipo:** trabajo práctico, evaluación, examen/integrador, tarea, actividad de clase, proyecto, repaso.
2. **Diseño** (miniaturas): **Clásica** (hoja institucional, en gris para fotocopiar), **Visual**
   (colores, íconos, pasos numerados) y **Misiones** (niveles y puntos, tipo juego). Todas con
   ilustraciones de un **banco propio** incluido en la plataforma (sin costo ni servicios externos).
   El logo de la escuela se suma cuando lo haya.
3. **Ejercicios:** se elige el **período** (1.º, 2.º, integrador) y el **tema** (Tema 1, Tema 2, un
   solo tema). Se muestran los temas ya dados en ese período y una **mezcla sugerida** según la
   materia: verdadero o falso (justificar las falsas), completar, opción múltiple, esquema
   numerado (placa madre, gabinete, robot), unir con flechas, análisis de caso, ordenar pasos y
   completar el código. Con − y + se ajusta la cantidad; total sobre 10, aprueba con 7.
4. **Revisar:** la hoja armada en el diseño elegido, para imprimir o guardar como PDF, con la clave
   aparte solo para el docente. Al crear el borrador, la hoja (sin clave) queda adjunta.

No hay diseño curricular cargado todavía (D2): funciona igual con el programa de cada docente.
