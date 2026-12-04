# Motor de documentos: leer PDF y archivos una vez, gastar pocos tokens siempre

> **Estado:** APROBADA por Walter el 2026-12-04 (D-M1 a D-M3 respondidas).
> `ideas-con-ia`, `libro-de-temas` (ayuda con IA) e `ingles-ia-voz`.

## Problema

Cada vez que la IA necesita "saber" qué dice un programa, una guía o una actividad, mandarle el
archivo entero cuesta caro y es lento: un programa de 12 páginas son unos **8.000 tokens**, y una
materia con su programa y 20 actividades pasa los **40.000**. Si eso se manda en cada pedido, el
gasto se multiplica por la cantidad de docentes y de pedidos.

## La idea: leer una vez, resumir una vez, mandar solo lo justo

```
archivo (PDF, Word, PowerPoint, Excel, imagen)
  └─ 1. Extraer texto ......... en el servidor, sin IA, gratis
  └─ 2. Limpiar a Markdown ..... sin IA, gratis (30-50 % menos tokens)
  └─ 3. Partir en secciones .... por títulos: ejes, unidades, consignas
  └─ 4. Ficha .................. la IA la hace UNA vez por archivo (~400 tokens)
  └─ guardado con la huella (hash) del archivo: si no cambia, no se vuelve a procesar
pedido a la IA = instrucciones fijas + ficha + 1 o 2 secciones relevantes  (~1.500 tokens)
```

### 1. Extraer (sin IA)
| Archivo | Cómo |
|---|---|
| PDF con texto | `pdftotext` (poppler), con la disposición de columnas. |
| PDF escaneado o foto | OCR local con **Tesseract** en castellano (gratis, más lento), o el OCR del proveedor (D-M1). |
| Word / PowerPoint | LibreOffice, que **ya está instalado** para las vistas previas de entregas, → texto. |
| Excel / CSV | Tablas a Markdown, solo las primeras filas de cada hoja. |

### 2. Limpiar
Se sacan encabezados y pies repetidos en cada página, números de página, guiones de corte de
línea, espacios y líneas vacías, y logos. Quedan los títulos, las listas y las tablas en
**Markdown**, que es el formato que la IA lee con menos tokens y sin perder la estructura.

### 3. Partir en secciones
Por los títulos del documento ("Eje 3: Estructuras de datos", "Unidad 2", "Consigna 4"). Cada
sección queda guardada con su título y su tamaño en tokens. Para buscar la sección que hace falta
alcanza el **índice de texto de Mongo** (palabras clave): no hace falta una base vectorial.

### 4. Ficha (la única parte con IA)
Un resumen **estructurado** (JSON), hecho una sola vez por archivo:
- **Programa:** materia, año, ejes con sus contenidos, capacidades y criterios de evaluación.
- **Actividad o guía:** tema, tipo (TP, evaluación, clase), consignas en una línea, nivel.
- **Unidad de Inglés:** vocabulario, estructuras gramaticales y funciones comunicativas.

Cuesta una vez lo que pesa el archivo (US$ 0,002 un programa típico con DeepSeek) y después se
reusa en todos los pedidos.

## Cuánto se ahorra

| Uso | Sin motor | Con motor |
|---|---|---|
| *Ideas con IA*: pedir un TP | programa + actividades ≈ 40.000 tokens | ficha + eje + títulos de actividades ≈ 1.500 |
| *Libro de temas*: "Ayudame a redactar" | (ya es chico) ≈ 400 | ≈ 450, pero con el eje del programa para acertar el contenido |
| *Inglés con voz*: tema de la clase | la unidad entera en las instrucciones | la ficha de la unidad ≈ 200 tokens |

Además, todos los pedidos arrancan con el **mismo prefijo** (instrucciones fijas + ficha). DeepSeek
cobra ese prefijo repetido como **"cache hit"**, mucho más barato que la entrada normal.

## ¿MCP o servicio interno?

- **Para la plataforma:** un **servicio interno** (`services/motorDocumentos`), con una cola de a
  uno en segundo plano, como la de las vistas previas. La plataforma ya habla directo con la API de
  la IA; un MCP en el medio sumaría un proceso y no ahorraría nada.
- **MCP, opcional y después:** el mismo motor se puede publicar como **servidor MCP de solo
  lectura** para que Walter, desde Claude, consulte "¿qué dice el programa de 3.º sobre
  diccionarios?" o "¿qué actividades dio Medina en noviembre?". Es la misma base; solo cambia la
  puerta (D-M3).

## Privacidad

- Solo se procesan materiales **de docentes**: programas y adjuntos de actividades. **Nunca** las
  entregas de los alumnos.
- A la IA va la ficha y secciones de esos materiales: sin nombres de alumnos.
- Se guarda el texto extraído (para no volver a extraerlo) y la ficha. Si el docente borra el
  archivo, se borran también.

## Datos

- `DocumentoTexto`: `{ escuela, materia, origen (programa | actividad | unidad), archivo, hash,
  markdown, secciones: [{ titulo, texto, tokens }], ficha, tokens, estado (pendiente | listo |
  sinTexto | error), procesadoEl }`.

## Fases

| Fase | Qué |
|---|---|
| **M1** | Extraer + limpiar + secciones (sin IA) para PDF, Word y PowerPoint. Cola en segundo plano. |
| **M2** | Fichas con IA, con la huella del archivo para no repetir. |
| **M3** | OCR de escaneados (Tesseract y, si sale pobre, el del proveedor). Botón del superadmin para procesar los archivos ya subidos (D-M2). |
| **M4** | (Después, D-M3) Servidor MCP de solo lectura para Walter. |

## Decisiones de Walter (2026-12-04)

- **D-M1** OCR: **los dos**. Primero Tesseract en el servidor (gratis). Si el resultado sale pobre
  (poco texto reconocido o mucha basura por página), ese archivo pasa al OCR del proveedor, con un
  tope mensual que fija el superadmin y que cuenta dentro del gasto de IA de la escuela.

- **D-M2** Los archivos que **ya están subidos** no se procesan solos: se procesan **solo cuando
  el superadmin lo pide** (botón "Procesar archivos ya subidos", por escuela o por materia), en
  segundo plano y de a poco. Los archivos nuevos sí entran al motor al subirse.
- **D-M3** El servidor MCP **queda para después** (fase M4, fuera de esta entrega).

## Decisiones abiertas

Ninguna. Lista para aprobar.

## Implementación (2026-12-04)

- `services/motor/` (extraer, limpiar, ocrProveedor, cola en Mongo con `DocumentoTexto`), cliente
  de IA compartido `services/ia/texto.js`. M1, M2 y M3 hechos; M4 (MCP) queda para después.
- Herramientas del servidor: `pdftotext`/`pdftoppm` (poppler-utils), `tesseract` con castellano y
  LibreOffice. La pantalla del superadmin muestra cuáles están; si falta alguna, ese archivo queda
  "sinHerramienta" sin romper nada.
- El OCR del proveedor se activa con `IA_OCR_API_KEY`, `IA_OCR_BASE_URL` e `IA_OCR_MODELO`.
