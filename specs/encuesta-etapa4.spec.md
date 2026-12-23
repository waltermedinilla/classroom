# Encuesta 2026 · Etapa 4: Material de la materia y Cuentas sin activar

> **Estado:** APROBADA para empezar (Walter, 23/12/2026: «dale sigamos con la 4»). Sale de la encuesta
> «¿Cómo viste la plataforma?» (propuestas 7 y 8). Base: `origin/main` v1.0.209.

## E4-A · Material de la materia (José Luis Alcorta: «un lugar para cargar apuntes sin crear una clase»)

- Módulo por escuela **«Material de la materia»** (`material`), lo prende el superadmin. Apagado: no hay solapa
  y todo `/material/*` responde 404.
- Solapa **«Material»** en cada materia (`views/course.ejs`, `public/js/material.js`).
- **Docente** (quien gestiona la materia): «Subir apunte» abre un formulario con «Unidad o tema» (texto libre,
  con las unidades que ya usó como sugerencia), «Archivo o imagen» (varios a la vez) y «Agregar vínculo».
  Cada fila dice «Subido el dd mmm · lo abrieron N de M» y tiene un botón para quitarla.
- **Alumno**: la misma lista, sin conteos, con un botón para abrir o descargar.
- Agrupado por unidad en el orden en que se cargó cada una; «Sin unidad» al final.
- Archivos: se presuben por `/activities/upload-attachment` y `/activities/upload-image` (las dos exigen
  gestionar la materia y validan formato y tamaño). `POST /material/curso/:id` solo acepta URLs de la carpeta
  de esa escuela y esa materia (`esUrlDeAdjunto` + prefijo) o vínculos `http(s)://`.
- Abrir pasa por `GET /material/:id/abrir`: si es alumno, registra la apertura (`MaterialView`, una por alumno
  y material) y redirige; vuelve a validar la URL antes del redirect.
- Quitar borra el material y sus aperturas; el archivo se borra del disco solo si nada más lo usa.
- Modelos `Material` y `MaterialView`. Auditoría: `material.create`, `material.delete`.

## E4-B · Cuentas sin activar (Flavia Rivero: «que todos tengan desde el día uno la activación de usuario»)

- Preceptoría, nueva solapa **«Cuentas sin activar»** (`/preceptor/cuentas`), dentro del alcance del preceptor.
  SOLO LECTURA.
- Estados (`services/cuentasSinActivar.js`): «Nunca entró» (sin `lastSeen` y sin huellas), «Cuenta
  deshabilitada», «No entra desde antes de julio» (sin `lastSeen` pero con entregas o aperturas:
  `lastSeen` existe recién desde el 30/06/2026), «No entra hace N días» (más de 14). Las que entran no se
  listan.
- Tabla: alumno (con su correo, enlace a la ficha), curso, cuenta creada, estado. Al costado: **por curso**
  («N sin activar» / «N sin entrar» / «Todos activos»). Filtro por curso.
- **«Copiar mensaje para las familias»**: un texto con la dirección y las instrucciones para pegar en el grupo
  de WhatsApp, **sin datos de ningún alumno**. La plataforma no guarda el contacto de las familias: no envía nada.
- **«Imprimir datos de ingreso»** (`/preceptor/cuentas/imprimir`): una tirita por alumno (nombre, curso,
  dirección, usuario = correo). **Nunca contraseñas** (no se guardan en claro): dice que la pida en
  preceptoría o use «Olvidé mi contraseña». Queda en la auditoría (`preceptor.cuentas_imprimir`).

## Pruebas

- CU-01..03 (estados, resumen y orden, mensaje sin datos). MA-01..02 (validación y agrupado).
- Capturas reales antes/después del docente, el alumno y el preceptor, en PC y en celular.
