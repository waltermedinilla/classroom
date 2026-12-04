# Presentismo del personal: en el establecimiento y virtual

> **Estado:** APROBADA por Walter el 2026-12-04 (D1–D6 respondidas).
> Flujo SDD: arquitecto → **spec aprobada** → tester → implementador → revisor.
> Base: `origin/main` v1.0.151. Extiende `secretaria-docentes-del-dia` (ingreso diario y
> "línea del día"), `secretaria-puntualidad` (horario de cada materia y colores) y usa, cuando
> exista, `control-personal-zkteco` (fichadas del reloj). Lo virtual se apoya en el calendario
> escolar de `libro-de-temas`.

## Qué pidió Walter (2026-12-04)

1. Unir lo que hoy ve la Secretaria (actividad en la plataforma) con la presencia física en la
   escuela, para que se lea **"Docente presente en establecimiento"** o **"Docente presente
   virtual"**.
2. Que **Secretaria y Directivo** tengan el **control de presentismo total**.
3. Que sirva para **todos los roles**, también los que todavía no existen en la plataforma, como
   los **celadores**.
4. Que cada persona tenga en el día actual **una línea con su hora de entrada y de salida**, y que
   cuando esté presente **se refleje en todos los lugares necesarios**.

## El cambio de fondo

Hasta hoy la plataforma **nunca dice "presente" ni "ausente"** (regla D2 de
`secretaria-docentes-del-dia`): sin el reloj solo sabe si alguien usó la plataforma, y un docente
puede dar clase sin tocarla. Con dos fuentes reales, ahora sí puede hablar de presencia:

| Fuente | Qué prueba | De dónde sale |
|---|---|---|
| **Presencial** | Estuvo **en la escuela**, de tal hora a tal hora | La fichada del reloj (cuando esté conectado) o, mientras tanto, la **marca manual** de la Secretaria |
| **Virtual** | Trabajó **desde la plataforma** | Ingreso diario, sala en vivo, publicaciones y correcciones (lo que ya registra la plataforma) |

**Regla clave:** la actividad en la plataforma cuenta como **"presente virtual" solo cuando ese
día (o ese módulo) es virtual**: suspensión por Zonda con virtualidad, jornada virtual del
calendario escolar, o una **asignación virtual** que autoriza el directivo para esa persona y ese
día. Un día común, entrar a la plataforma desde la casa **no** es presencia: se sigue mostrando
como actividad, igual que hoy.

## Estados del día de cada persona

| Estado | Cuándo | Color |
|---|---|---|
| **Presente en establecimiento** | Fichó (o la Secretaria lo marcó) | Verde |
| **Presente virtual** | Día o módulo virtual + actividad en la plataforma | Azul |
| **Llegó tarde** | Presente, pero entró después de su horario + tolerancia (10 min) | Contorno naranja (como hoy en puntualidad) |
| **Con licencia / justificado** | La Secretaria cargó una licencia o justificación | Violeta |
| **Sin registro** | Tenía que estar y no hay fichada, ni marca, ni (si era virtual) actividad | Gris, **nunca "faltó"** hasta que la Secretaria lo confirme |
| **No le corresponde** | Feriado, receso, o ese día no tiene horario | Sin color |

"Sin registro" pasa a **"Ausente"** solo cuando la Secretaria lo confirma (un toque), porque el
reloj puede fallar o la persona pudo olvidarse de fichar. Lo confirmado queda auditado.

## La línea del día (para todos)

Cada persona, al entrar a la plataforma, ve arriba **una línea con su día de hoy**:

> **Hoy, jueves 4/12** · Horario 7:30 – 13:10 · **Entrada 7:24** (establecimiento) · Salida —

- **Horario esperado:** para los docentes, el de sus materias (`horarioClases`, ya existe); para
  quien no tiene materias (celadores, preceptores, administrativos), su **horario laboral**, que
  carga la Secretaria (nuevo, ver abajo).
- **Entrada y salida:** de la fuente presencial, o "virtual" con la hora de su primer y último
  movimiento en la plataforma, si el día es virtual.
- Si no fichó y ya pasó su hora de entrada: "Todavía no registramos tu entrada" (sin tono de
  reproche), con un botón **"Avisar a secretaría"** (llega una nota a la Secretaria: "olvidé
  fichar", "llego tarde", "estoy en otra sede").

## Control total: Secretaria y Directivo

- **Tablero del día:** todo el personal (o el asignado, para la Secretaria), agrupado por rol, con
  su estado, entrada y salida, y los contadores arriba: *En la escuela 34 · Virtual 3 ·
  Licencia 2 · Sin registro 4*.
- **Acciones:** marcar presente a mano (mientras no haya reloj, o si falló), cargar licencia o
  justificación, confirmar ausente, corregir una hora (todo con motivo y auditado).
- **Vista del mes por persona:** días, entradas, salidas, llegadas tarde y licencias. Exportable
  a planilla. **No** se calculan horas trabajadas (D4).
- **Asignación virtual:** el directivo autoriza "trabaja virtual" a una persona en una fecha
  (o para un módulo), y ese día su actividad cuenta como presente virtual.

## Roles nuevos: celador y personal sin materias

- Se agrega el rol **Celador** (y queda listo el mismo esquema para *Auxiliar* y
  *Administrativo*, a confirmar en D2). Entra a la plataforma con su cuenta y ve **solo su línea
  del día y su historial**. No ve cursos, alumnos ni nada más.
- **Horario laboral:** para cada persona sin materias, la Secretaria carga días y horas de
  entrada y salida (por ejemplo, lunes a viernes 7:00–13:00). Con eso se calcula su puntualidad
  igual que la de un docente.
- Las personas que tienen varios roles (por ejemplo directivo y docente) tienen **una sola línea**
  de presentismo: la presencia es de la persona, no del rol.

## Dónde impacta estar presente

| Lugar | Qué cambia |
|---|---|
| **Inicio de cada persona** | La línea del día. |
| **Secretaria → Docentes del día** | El estado nuevo reemplaza a "Con actividad / Solo ingresó" cuando hay fuente presencial; la actividad en la plataforma se sigue viendo al lado. |
| **Puntualidad** | La **fichada del reloj** pasa a ser la hora de llegada (hoy es el primer ingreso a la plataforma); la plataforma queda como respaldo. |
| **Panel del directivo** | Resumen del día del personal, con acceso al tablero. |
| **Libro de temas** | Si el docente no estuvo (licencia o ausente confirmado), sus módulos de ese día se **sugieren** como "Docente ausente"; si estuvo virtual, como "Virtual". Siempre sugerencia, no automático. |
| **Materias del docente (alumnos)** | Nada (D5): a los alumnos no les figura la licencia. |

## Datos

- `PresenciaDia`: `{ persona, escuela, fecha, estado, entrada, salida, fuenteEntrada
  (reloj | manual | virtual), fuenteSalida, tarde (min), confirmadoPor, motivo }`. Se calcula y se
  guarda al cierre de cada fichada o marca; se recalcula si cambia algo del día.
- `HorarioLaboral`: `{ persona, escuela, dias: [{ dia, entrada, salida }] }` (para quien no tiene
  materias, o para sobrescribir el de un docente).
- `Licencia`: `{ persona, desde, hasta, tipo, nota, cargadaPor }`.
- `AsignacionVirtual`: `{ persona, fecha, modulos | todoElDia, autorizadaPor }`.
- Las fichadas del reloj quedan en su propia colección (spec del ZKTeco); el presentismo las lee.

## Quién ve qué

| Rol | Qué ve |
|---|---|
| Cada persona | Su línea del día y su historial. |
| Secretaria | El presentismo del personal asignado; marcar, corregir, licencias, confirmar ausentes. |
| Directivo / admin | Todo el personal; asignación virtual; reportes. |
| Jefe de sección / taller | El presentismo de los docentes de sus secciones o talleres (solo ver). |
| Alumnos | Nada (D5). |

## Fases

| Fase | Qué | Necesita el reloj |
|---|---|---|
| **F1** | Estados del día, presente virtual con el calendario, **marca manual** de la Secretaria, licencias y **suplencias**, línea del día para todos, rol Celador y horario laboral, tablero de Secretaria y Directivo. | No |
| **F2** | Conectar las fichadas del reloj (cuando se sepa el modelo) como fuente presencial principal, y la puntualidad con la fichada. | Sí |
| **F3** | Vista del mes, exportación e impacto en el libro de temas. | No |

Con F1 la escuela ya tiene presentismo completo **sin esperar al reloj**: lo presencial lo marca
la Secretaria, y cuando llegue el reloj solo cambia de dónde sale la marca.

## Pruebas (tester)

- Un día común: entrar a la plataforma desde casa **no** da "presente virtual"; un día de Zonda
  con virtualidad, sí.
- Fichada 7:41 con horario 7:30 y tolerancia 10 → tarde 11 min; 7:39 → a horario.
- Sin fichada → "Sin registro" (gris), nunca "Ausente" hasta que la Secretaria lo confirma.
- Persona con dos roles → una sola línea.
- Celador: solo ve su línea; cualquier otra ruta, 403.
- Suplencia: el suplente ve la materia del titular solo entre "desde" y "hasta"; el día después,
  403 sin que nadie haga nada; lo que publicó sigue en la materia; los alumnos no ven la licencia.
- Licencia cargada → el libro de temas sugiere "Docente ausente" para esos módulos.
- Permisos: la Secretaria no ve personal no asignado; cada uno solo su historial.

## Habilitación: la prende el superadmin (Walter, 2026-12-04)

Esta funcionalidad es un **módulo opcional** del catálogo que ya existe (`config/modulos.js`,
`School.modules`, `middleware/modulos.js`). Se prende y se apaga **solo desde el superadmin**:
*Superadmin → Escuelas → Editar → Módulos*, igual que hoy *Recursos y reservas*, *Transmisión en
vivo* y *Hablar*. El administrador de la escuela **no** puede prenderlo (vive fuera de
`settings`, a propósito).

- **Arranca apagado** en todas las escuelas. Apagado = no aparece ninguna solapa y las rutas
  contestan 403 aunque se escriban a mano (fail-closed).
- **Id del módulo:** `presentismo` · alcance `escuela`.
- El reloj ZKTeco, cuando exista, será una opción dentro de este módulo, no otro módulo.
- Se agrega al catálogo **recién cuando su código existe** (regla del catálogo): no se publica
  un interruptor que no prende nada.
- Apagarlo **no borra datos**: al volver a prenderlo, todo sigue donde estaba.

## Decisiones de Walter (2026-12-04)

- **D1** Mientras no esté el reloj, la presencia en el establecimiento la **marca la Secretaria**
  (el directivo y el admin también pueden, porque tienen el control total). No hay botón "Llegué":
  la persona solo puede **avisar a secretaría**.
- **D2** Por ahora solo se agrega **Celador**. Los demás roles de personal se ven más adelante; el
  esquema queda listo para sumarlos sin cambiar nada más.
- **D4** **No** se calculan horas trabajadas.
- **D5** A los alumnos **no** les figura la licencia del docente. La Secretaria se encarga de
  llamar a la suplencia.

## Novedades guiadas (D6 de recorrido-novedades)

Sí lleva, con `modulo: 'presentismo'`:
- `presentismo-linea` — todos los roles con horario: ilumina **la línea del día** ("acá ves tu
  entrada y tu salida de hoy; si no registramos tu entrada, avisá a secretaría").
- `presentismo-tablero` — secretaria, directivo y admin: ilumina **Presentismo** en el panel
  ("marcá presente, cargá licencias y confirmá ausentes").

- **D3** Licencias con **tipo + nota**: enfermedad, artículo, capacitación, comisión u otra, y una
  nota libre opcional. Las carga la Secretaria (el directivo y el admin también pueden).
- **D6** **Cargar al suplente** (ver sección siguiente).

## Suplencias (D6)

Al cargar una licencia de un docente, el tablero muestra **"Falta asignar suplencia"** hasta que
la Secretaria la resuelve:

- **Asignar suplente:** elige a la persona (una cuenta de la escuela; si todavía no tiene, la crea
  el administrador como hoy) y **desde / hasta** (por defecto, las fechas de la licencia), y qué
  materias del titular cubre (por defecto, todas).
- **Mientras dura**, el suplente ve y gestiona esas materias **como co-docente**: publica, corrige,
  toma la sala en vivo y llena el **libro de temas** de esos días (las filas de esos días quedan a
  su nombre). Su **línea del día** usa el horario de esas materias.
- **Al terminar** (fecha "hasta"), el acceso se cierra solo. Lo que publicó o corrigió queda en la
  materia. Se puede terminar antes o extender, con un toque.
- El titular, durante la licencia, sigue viendo sus materias (no se le quita nada).
- Los alumnos no ven la licencia (D5): solo ven que hay otro docente en la materia.
- Todo queda auditado: quién asignó, a quién, qué materias y fechas.
- `Suplencia`: `{ escuela, licencia, titular, suplente, materias[], desde, hasta, asignadaPor,
  terminadaEl }`. El permiso se calcula al vuelo (suplencia activa hoy), no se toca
  `Course.coTeachers`: así el acceso no puede quedar colgado si nadie lo saca.

## Decisiones abiertas

Ninguna. Lista para aprobar.

## Implementación (2026-12-04)

- Módulo `presentismo` (apagado por defecto; lo prende el superadmin). Rol nuevo **Celador**:
  aterriza en `/presentismo` y solo entra ahí, a su perfil y a lo imprescindible (403 al resto).
- **F1**: `services/presentismo.js` (puro: horario del día, estados, tolerancia 10 min, licencias,
  suplencias), `services/presentismoDatos.js`, `routes/presentismo.js`. Tablero
  *Secretaría → Presentismo* (marcar presente/salida/corregir, confirmar ausente, licencias con
  tipo, suplencias, avisos), mes por persona con planilla CSV (sin horas, D4), horario laboral,
  día virtual (directivo y admin). Línea del día en las pantallas de entrada (header).
- **Suplencias**: el permiso del suplente se calcula en cada pedido (`user._suplencia`, cache de
  60 s por worker) y lo mira `puedeGestionar()`; no se toca `Course.coTeachers`.
- **F3 (parte)**: el libro de temas sugiere "Docente ausente" (licencia sin suplente) o
  "Virtual" (día virtual asignado).
- Novedades guiadas: `presentismo-linea` y `presentismo-tablero`.
- **Pendiente**: F2 (reloj ZKTeco), que *Docentes del día* muestre el estado nuevo, y la vista
  de solo lectura para jefes de sección/taller.
