# Libro de temas digital

> **Estado:** APROBADA por Walter el 2026-12-04 (D1–D6 respondidas). **Implementada F0–F3**
> el 2026-12-04 (rama libro-de-temas). Pendiente para una segunda vuelta: el acceso de los jefes de
> sección/taller a la revisión, y el aviso "cargó el libro" en *Docentes del día*.
> Flujo SDD: arquitecto → **spec aprobada** → tester → implementador → revisor.
> Base: `origin/main` v1.0.151. Usa: el horario de cada materia (`Course.horarioClases`, que
> carga la secretaria en /secretaria/horario), la actividad del docente que ya registra la
> plataforma (publicaciones, sala en vivo, asistencia) y el rol Secretaria.

## Problema

Cada docente lleva un **libro de temas** por materia: una fila por cada **módulo** dado, con la
fecha, el objetivo, el contenido y las actividades. Hoy se llena a mano y casi siempre **atrasado**
(semanas o meses sin llenar), reconstruyendo de memoria qué se dio cada día. Las reglas son muchas
y fáciles de olvidar:

- **Una fila por módulo:** un día con 2 módulos son 2 filas.
- **Objetivo:** un solo verbo en infinitivo ("Identificar", "Programar"), nada más.
- **Contenido y actividades:** breves, porque el espacio del libro es chico.
- **Días especiales:** suspensión por viento Zonda con trabajo virtual se registra como clase
  virtual ("Trabajar" + la actividad virtual), nunca como "suspensión"; el docente ausente se
  registra como ausente; los feriados y los actos no llevan fila de clase.
- **Evaluaciones:** se anotan como tales (TP, análisis de caso, etc.).

## Qué hace

### 1. El libro de cada materia
Por cada materia, una vista que **se parece al libro de papel**: una fila por módulo, en orden de
fecha, con cuatro columnas: **Fecha · Objetivo · Contenido · Actividades**.

- **Las filas las arma la plataforma sola**, cruzando el horario de la materia (qué días y cuántos
  módulos) con el **calendario escolar** (feriados, actos, cierre de período). El docente no tiene
  que acordarse de cuántas filas van ni qué días hubo clase: solo completa.
- **Atraso a la vista:** "Tu libro de *Arquitectura* está sin llenar desde el 19/08 — 34 módulos
  pendientes". Un botón lleva al primero pendiente.

### 2. Llenar rápido
- **Tipo de módulo** con un toque: *Clase* (por defecto) · *Virtual* · *Evaluación* ·
  *Docente ausente* · *Sin actividad* (acto, salida, jornada). Cada tipo completa lo que
  corresponde: *Docente ausente* deja la fila marcada sin pedir nada más; *Virtual* propone
  "Trabajar" como objetivo.
- **"Igual que el módulo anterior":** copia la fila de arriba (el caso típico de 2 módulos
  seguidos con el mismo tema).
- **Llenar varios de una vez:** elegir varios módulos pendientes y escribir una sola vez (por
  ejemplo, una actividad de 3 días = 6 módulos).
- **Sugerencias desde la plataforma:** si ese día el docente publicó una actividad, dio clase en
  la sala en vivo o tomó asistencia, la fila lo sugiere ("Publicaste *TP Componentes AMD* — ¿lo
  usás?"). Se acepta con un toque y se edita.
- **Reglas que se controlan solas:** el objetivo tiene que ser **una palabra terminada en
  -ar/-er/-ir** (si no, avisa); contenido y actividades tienen un **máximo de caracteres** (como el
  espacio del libro) y un contador.

### 3. El calendario escolar (una vez por escuela)
La secretaria o el administrador cargan una vez los **días sin clase** (feriados, actos, mesas de
examen, inscripciones) y los **días especiales** (Escuela Abierta, suspensión por Zonda con
virtualidad). Todos los libros de la escuela se acomodan solos: un feriado no genera filas; una
suspensión con virtualidad genera las filas ya marcadas *Virtual*.

### 4. Revisión
- **Directivo y secretaria** ven el libro de cada docente (los que tienen asignados), con el
  **estado al día / atrasado** de todos de un vistazo.
- Pueden dejar una **observación** en una fila y **visar** el libro hasta una fecha: lo visado
  queda cerrado y el docente ya no lo puede cambiar sin pedir que se reabra.
- **El visado es simple (D2):** se visa por **materia y curso** hasta una fecha. La plataforma
  registra sola quién visó y cuándo (para la auditoría); no hay firma.
- Se integra con la vista por día de la Secretaria: "hoy dio clase y cargó el libro".

### 5. Imprimir
Un botón **"Imprimir / PDF"** que arma las hojas con un **formato propio** (no hay formato
oficial, D1): encabezado de la escuela, materia, curso, docente, y las cuatro columnas. Al pie de
cada tramo visado: *"Visado — {materia} · {curso} · hasta el {fecha}"*.

### 6. Ayuda con IA (D5)
En cada fila, un botón **"Ayudame a redactar"**. El docente escribe en sus palabras lo que hizo
("vimos diccionarios, armaron la tabla de la copa en máquina") o elige una actividad de la
plataforma de ese día, y la IA propone **objetivo** (un solo infinitivo), **contenido** y
**actividades** respetando las reglas y los límites de caracteres. **Nunca se guarda sola:** el
docente la acepta, la edita o la descarta.

- Proveedor: la misma API de texto que *Ideas con IA* (DeepSeek, solo texto). Costo estimado:
  menos de US$ 1 por mes para toda la escuela (cada pedido son unos cientos de palabras).
- A la IA le llega solo el texto del docente, la materia y el eje del programa. **Ningún dato de
  alumnos.** Los pedidos quedan registrados y el superadmin los ve, igual que en Ideas.
- Tope: 30 pedidos por docente por día.
- Es una **opción dentro del módulo** `libro` (prendida/apagada aparte por el superadmin). Si se
  apaga, el libro funciona igual sin el botón.

### 7. Pasar el horario oficial a las materias (D6)
Hoy ninguna materia tiene horario cargado (0 de 622), pero el horario oficial de las 39 capturas
ya está en la plataforma. En *Secretaria → Horario oficial* aparece un botón **"Pasar a las
materias"**:

- Usa la **comparación que ya existe** (materia y docente por similitud, sin importar mayúsculas
  ni acentos) y arma, **curso por curso**, una vista previa: *"3° 1ª · Lenguajes de Programación
  → martes 1ª y 2ª hora, jueves 3ª hora"*.
- Cada fila viene marcada: ✓ **segura** (coincide exacto), ⚠ **dudosa** (parecida, hay que
  confirmar) o ✗ **sin materia** (no existe en la plataforma).
- La secretaria tilda lo que quiere cargar y confirma. **Nada se carga sin su confirmación.**
- **No pisa** un horario que una materia ya tenga: esas se muestran aparte para decidir.
- No crea materias ni docentes (sigue valiendo "solo comparar" para eso).
- Queda en la auditoría quién lo pasó y cuándo, y se puede deshacer por curso.
- Al cargarse, además del libro se benefician la puntualidad y *Docentes del día*, que hoy
  tampoco tienen horario.

## Quién ve qué

| Rol | Qué puede |
|---|---|
| Docente | Llenar y editar el libro de sus materias (lo no visado). Imprimir. |
| Secretaria | Ver los libros de los docentes asignados, observar, visar. Cargar el calendario. |
| Directivo | Ver todos, observar, visar, reabrir. |
| Administrador | Lo mismo que el directivo, y cargar el calendario. |
| Jefe de sección / taller | Ver (y observar) los libros de sus secciones / talleres. |
| Alumno | Nada. No ven el libro de temas (D4). |

## Datos

- `LibroTemaFila`: `{ curso, fecha, modulo (1..n del día), tipo, objetivo, contenido,
  actividades, sugeridaDe (actividad/sala/asistencia o null), observaciones[], visadoHasta }`.
- `CalendarioEscolar`: `{ escuela, fecha, tipo (feriado | sin-clase | virtual | evento), nombre }`.
- Las filas pendientes no se guardan: se calculan del horario y el calendario. Solo se guarda lo
  que el docente completó.

## Fases

| Fase | Qué |
|---|---|
| **F0** | Pasar el horario oficial a las materias (sección 7). Va primero: sin eso el libro no tiene filas. |
| **F1** | El libro por materia con las filas armadas solas, tipos de módulo, reglas, "igual que el anterior", llenar varios, atraso a la vista, calendario escolar. |
| **F2** | Sugerencias desde la plataforma, revisión (observar y visar), integración con Secretaria. |
| **F3** | Imprimir / PDF con el formato propio, y la ayuda con IA para redactar. |

## Pruebas (tester)

- Filas armadas del horario y el calendario: 2 módulos el martes = 2 filas; feriado = 0 filas;
  Zonda con virtualidad = filas *Virtual*; materia sin horario cargado = aviso, no filas inventadas.
- Reglas: objetivo de dos palabras o que no es infinitivo → aviso; textos largos → contador.
- Ayuda con IA: la propuesta respeta reglas y límites; no se guarda sin aceptar; sin opción
  prendida no hay botón y la ruta da 403; el pedido no lleva nombres de alumnos; tope diario.
- Alumno: no tiene ninguna ruta ni solapa del libro (403).
- Pasar el horario oficial: la vista previa no guarda nada; solo se carga lo tildado; no pisa
  horarios existentes; lo dudoso no viene tildado; deshacer por curso deja todo como estaba;
  solo secretaria, admin y superadmin.
- Visado: el docente no puede editar lo visado; el directivo reabre.
- Permisos: un docente no ve el libro de otro; la secretaria solo los asignados.
- Recorrido real en Chrome: docente con 34 módulos atrasados los pone al día con "llenar varios".

## Habilitación: la prende el superadmin (Walter, 2026-12-04)

Esta funcionalidad es un **módulo opcional** del catálogo que ya existe (`config/modulos.js`,
`School.modules`, `middleware/modulos.js`). Se prende y se apaga **solo desde el superadmin**:
*Superadmin → Escuelas → Editar → Módulos*, igual que hoy *Recursos y reservas*, *Transmisión en
vivo* y *Hablar*. El administrador de la escuela **no** puede prenderlo (vive fuera de
`settings`, a propósito).

- **Arranca apagado** en todas las escuelas. Apagado = no aparece ninguna solapa y las rutas
  contestan 403 aunque se escriban a mano (fail-closed).
- **Id del módulo:** `libro` · alcance `escuela`.
- Se agrega al catálogo **recién cuando su código existe** (regla del catálogo): no se publica
  un interruptor que no prende nada.
- Apagarlo **no borra datos**: al volver a prenderlo, todo sigue donde estaba.

## Decisiones de Walter (2026-12-04)

- **D1** No hay formato oficial: el PDF usa un formato propio y prolijo.
- **D2** El visado alcanza con materia y curso (más quién y cuándo, que se registra solo).
- **D3** Verificado en producción (2026-12-04, solo lectura): **0 de 622 materias** tienen
  `Course.horarioClases` cargado. Lo que sí existe es el **horario oficial** transcripto de las
  39 capturas (`HorarioOficial`), que hoy solo se usa para comparar. Sin horario por materia el
  libro no puede armar las filas solo → se resuelve con **D6**.
- **D4** Los alumnos **no** ven el libro de temas.
- **D5** **Sí** a la ayuda con IA para redactar (ver sección 6).

- **D6** **(a)** Botón de la Secretaria *"Pasar el horario oficial a las materias"* (ver sección 7).

## Implementación (2026-12-04)

- **Módulo** `libro` en `config/modulos.js` (apagado por defecto) con la **opción** `ia`. Las
  opciones de módulo son nuevas: `School.modules.<id>.<opcion>`, se dibujan en
  *Superadmin → Escuelas → Editar* y se leen con `opcionActiva()`.
- **F0** `GET /secretaria/oficial/pasar`, `POST /secretaria/oficial/pasar/:divisionId` y
  `…/deshacer`. Plan puro en `services/secretariaHorarioOficial.js` (`planDePase`, `aplicarPase`),
  el servidor lo vuelve a armar al confirmar, el update exige `horarioClases` vacío, y cada pase
  queda en `PaseHorario` para deshacer.
- **F1** `routes/libro.js` + `services/libroTemas.js` (puro) + `public/js/libro.js`. Solapa
  "Libro" en la materia (solo docente). Modelos `LibroTemaFila` (solo lo completado),
  `CalendarioEscolar` (días y ciclo lectivo). Límites: objetivo 30, contenido 90, actividades 120.
- **F2** Sugerencias (actividades publicadas y sala en vivo de ese día), observaciones, visado
  (`LibroVisado`, historial; reabren directivo y admin), *Secretaría → Libro de temas* con el
  estado de todas las materias del alcance, y el calendario escolar.
- **F3** `/libro/:id/imprimir` (formato propio, leyenda del visado) y `POST /libro/:id/ia`
  (`services/libroIA.js`, API compatible con OpenAI). La IA necesita `LIBRO_IA_API_KEY` en el
  `.env`; sin la clave el botón no aparece aunque la opción esté prendida. Tope 30 pedidos por
  docente por día; cada pedido queda en `LibroIAPedido`.
- Todo va al backup (`routes/backup.js`, `optional: true`).
- Pruebas: `tests/unit/libroTemas.test.js` y `tests/unit/paseHorarioOficial.test.js`, más un
  recorrido real en Chrome con 8 roles (secretaria, docente PC y celular, directivo, admin,
  alumno, superadmin).

## Novedades guiadas (D6 de specs/recorrido-novedades.spec.md) — Walter, 2026-12-04

Sí lleva. Tres entradas en `config/novedades.js`, todas con `modulo: 'libro'` (solo aparecen
donde el superadmin prendió el módulo):
- `libro-de-temas` — docentes, en la materia: ilumina la solapa **Libro**.
- `libro-de-temas-revision` — secretaría, dirección y administración, en el panel de Secretaría:
  ilumina **Libro de temas**.
- `pasar-horario-oficial` — secretaría y administración, en *Horario oficial*: ilumina
  **Pasar a las materias**.
