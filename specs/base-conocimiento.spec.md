# Base de conocimiento (RAG), caché de IA y automatizaciones

Estado: **APROBADA** (Walter, 05/12/2026: «Dale vamos adelante»). **K1–K3 implementadas**; K4 (piloto
automático) lleva su maqueta; K5 espera la decisión A1. Maqueta: `maqueta-base-conocimiento.png`.
Relacionadas: `specs/motor-documentos.spec.md` (extraer, limpiar, secciones, fichas),
`specs/armador-ia.spec.md` (conexiones, tareas, cola), `specs/cuadernillo-ia.spec.md`.

## Para qué

Una sola base que usen todas las IAs de la plataforma (Armador, piloto automático, ayuda a los
docentes y, más adelante, un MCP): cada archivo se lee y se paga **una vez**, y toda respuesta puede
decir **de qué archivo y qué página** sale.

## Decisiones de Walter (2026-12-05)

- **B1** La base es **una por escuela**.
- **B2** Los **DCP son de la provincia**: van a una base común que todas las escuelas consultan.
- **B3** Los **docentes pueden subir sus propios archivos** a la base, además del superadmin.
- **B4** Por ahora, lo que sube un docente **lo ve solo él** (ni otros docentes ni el directivo);
  no hay opción de compartirlo con la escuela.
- **B5** Espacio: **500 MB por docente** (no todos lo van a usar). Por escuela, 10 GB (propuesta).

## Ámbitos y quién ve qué

| Ámbito | Qué tiene | Lo sube | Lo ve / lo usa la IA para |
|---|---|---|---|
| **Provincia** | DCP de cada sector u orientación | Superadmin | Todas las escuelas |
| **Escuela** | Libros del Armador asignados a la escuela, cuadernillos de la biblioteca | Superadmin | Docentes y directivos de esa escuela |
| **Docente** | Archivos propios del docente | El docente | Solo ese docente (B4) |

- **BC-R1** Una búsqueda mira: provincia + su escuela + sus propios archivos. Nunca los archivos
  de otro docente, ni otra escuela.
- **BC-R2** Nunca entran entregas, notas ni datos de alumnos.
- **BC-R3** Si el docente borra un archivo, se borran sus fragmentos y lo que esté en caché a partir de él.
- Los DCP que hoy están por escuela (`origen: 'curricular'`) pasan a la base de provincia, sin
  duplicar (misma huella = mismo documento).

## Cómo se indexa (amplía el motor de documentos)

```
archivo ─ 1. extraer (pdftotext / LibreOffice / OCR) ─ 2. limpiar a Markdown ─ 3. secciones (ya existe)
        └─ 4. fragmentos de ~600 tokens, con su página y su título de sección
        └─ 5. embedding de cada fragmento (modelo elegido por el superadmin)
        └─ todo guardado con la huella del archivo y del fragmento: si no cambió, no se repite
```

- Los archivos de trabajo del Armador pasan por este mismo camino (hoy los lee aparte).
- Embeddings: por defecto `qwen3-embedding-8b` de OpenCode Go (US$ 0,01 por millón), reducido a
  512 dimensiones y guardado comprimido. Se puede cambiar de modelo; al cambiarlo se reindexa de a poco.
- **Búsqueda mixta**: índice de texto de Mongo (palabras) + similitud de significado calculada en el
  servidor sobre los fragmentos de la escuela (en memoria, por escuela). Con el volumen de una
  escuela (decenas de miles de fragmentos) no hace falta una base vectorial aparte.
- Los vectores (centavos por libro) los paga la conexión del superadmin y se ven en su pantalla
  («vectores este mes»). Las **preguntas a la IA** cuentan en el tope mensual de IA de la escuela.
- Si no hay modelo de embeddings configurado, la búsqueda funciona igual, solo por palabras.

## Caché

| Nivel | Qué guarda | Hasta cuándo |
|---|---|---|
| Archivo | Texto, secciones y fragmentos (por huella) | Mientras exista el archivo |
| Fragmento | Su embedding | Mientras no cambie el fragmento ni el modelo |
| Respuesta | Pedido idéntico (modelo + instrucciones + material) → la misma respuesta | Lo que fije el superadmin (30 días por defecto) |

- **BC-R4** No se guarda en caché ninguna respuesta de un pedido con datos personales; los pedidos
  sobre archivos de un docente quedan en la caché de ese docente, nunca compartidos.
- Además, los pedidos arrancan con el mismo prefijo, que el proveedor cobra como «cache hit».

## Pantallas (ver maqueta)

1. **Docente — Ideas → Base de conocimiento**
   - *Buscar*: caja de búsqueda, filtros (Todo / DCP provincia / Escuela / Mis archivos), respuesta
     de la IA con notas numeradas y, debajo, cada fuente con la cita, la página y «Abrir».
   - *Mis archivos*: subir, estado (indexado / leyendo / error), espacio usado (de 500 MB).
2. **Superadmin — Base de conocimiento**: por escuela (archivos, fragmentos, espacio, pendientes),
   base de provincia (DCP), caché (aciertos, gasto ahorrado, vaciar) y ajustes (modelo de embeddings,
   espacio por docente y por escuela, vencimiento de la caché, «Procesar archivos ya subidos»).

¿Lleva novedad guiada? **Sí**, para docentes: dónde está la base, cómo subir y cómo buscar.

## Datos

- `DocumentoTexto` (existe) suma: `ambito (escuela | docente)`, `owner`, `bytes`, `indice`
  (pendiente | listo | error) y el origen `base` (archivo propio del docente, sin ficha).
  Los archivos propios viven en `archivos/base/<escuela>/<docente>/` (fuera de public/, con backup).
- `ArmadorFuente` suma `escuelas` (a qué bases se suma el libro).
- `BaseFragmento`: `{ ambito, escuelas[], owner, origen {tipo: documento|libro|cuadernillo, id},
  hash, nombre, pagina, seccion, texto, tokens, fhash, vec (Int8), modeloVec }` con índice de texto
  en castellano.
- `IACache`: `{ clave (sha256), tipo, school, owner, fuentes[], respuesta, costo, aciertos, venceEl }`
  con índice TTL (no entra al backup).
- `BaseConsulta`: cada pregunta (escuela, docente, desde caché o no, costo) para el gasto y las estadísticas.
- `BaseAjustes`: conexión y modelo de embeddings, dimensiones, precio, vencimiento de la caché,
  espacio por docente y por escuela, gasto del mes.

## Implementación (2026-12-05)

- `services/base/indice.js` (partir con página, vectores, cola), `services/base/buscar.js` (alcance,
  búsqueda mixta con RRF, preguntas con caché), `routes/base.js` (docente), `routes/superadminBase.js`.
- Opción **«Base de conocimiento»** dentro del módulo Ideas (se habilita por escuela, para los
  docentes que ya tienen Ideas).
- Pruebas: `tests/unit/baseConocimiento.test.js` (BC-01…BC-06); integración con Mongo (alcance,
  privacidad, caché de vectores y respuestas, borrar); E2E completo del docente y del superadmin.

## Fases

| Fase | Qué |
|---|---|
| **K1** | Ámbitos y fragmentos con página; DCP a provincia; búsqueda por palabras con citas. |
| **K2** | Embeddings y búsqueda mixta; caché de respuestas. |
| **K3** | Pantallas del docente (subir, compartir, buscar con respuesta de la IA) y del superadmin. |
| **K4** | Piloto automático de cuadernillos sobre la base. |
| **K5** | Automatizaciones por docente (falta definir, ver A1). |
| **K6** | MCP de solo lectura sobre la base. |

## Decisiones abiertas

- **A1** Automatizaciones por docente: ¿qué página tiene que revisar la IA y qué busca? ¿Pide
  usuario y contraseña? (Páginas públicas: sí. Páginas con la contraseña del docente: no se guardan
  contraseñas; solo con una clave de acceso oficial que el docente genere y pueda revocar.)

Resueltas: visibilidad (B4) y espacio (B5); la del directivo ya no aplica (B4).
