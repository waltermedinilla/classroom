# Tema Navidad: gorritos en los perfiles y guirnalda en el encabezado

> **Estado:** APROBADA y programada (2026-12-09, v1.0.185). Walter eligió **el gorrito de su foto** («así me gusta»)
> con la **guirnalda del modelo A** (pino con esferas), y pidió que **reemplace** al tema Navidad actual: salen los
> colores en el nombre y la tira de emojis; quedan los copos de nieve como opción. Sin selector de modelo (D1 resuelta).
> Flujo SDD: arquitecto → **spec aprobada** → tester → implementador → revisor.
> Amplía el tema **Navidad** que ya existe en Superadmin → Temas (`config/themes.js`). Base: `origin/main` v1.0.184.

## Qué pidió Walter (2026-12-09)

"Colocarle a cada círculo de cada perfil un gorrito navideño, al igual que una guirnalda, al medio donde dice
San José - Conecta… hacé 3 modelos para evaluar cuál es más lindo… y deberá entrar como una spec, en la parte
de superadministrador como un tema."

## Qué se ve

- **Gorrito navideño** sobre el círculo de cada perfil (`.avatar`, `.avatar-lg`, `.avatar-huge`): en el
  encabezado, la portada de la materia, Personas, comentarios, mensajes y listas. Con foto o con inicial.
- **Guirnalda** colgando del borde de abajo del encabezado, al medio, debajo de «San José - Conecta».
  - **PC:** 480 px de ancho, centrada bajo el nombre (no tapa el texto ni el reloj).
  - **Celular:** a todo el ancho (en el celular el nombre no se muestra).
- No tapa nada que se toque (no recibe clics) y no cambia el tamaño de nada.

## Los 3 modelos (imágenes `navidad-modelo-A/B/C.png`)

| Modelo | Gorrito | Guirnalda |
|---|---|---|
| **A · Clásico** | Rojo con borde y pompón blancos | Rama de pino con esferas de colores |
| **B · Luces** | Rojo, más fino y chico | Tira de luces de colores que brillan |
| **C · Festivo** | Rojo con borde de piel, pompón y hojas de acebo | Pino con moños rojos en las puntas y adornos colgando |

Todos son dibujos propios (SVG dentro del CSS: no se descarga nada y pesan menos de 3 KB cada uno).

## Dónde se configura (Superadmin → Temas → Navidad)

- Dos opciones nuevas del tema: **«Gorritos en los perfiles»** y **«Guirnalda en el encabezado»** (se pueden
  prender por separado), y el **modelo** (A, B o C) con vista previa (imagen `navidad-superadmin-temas.png`).
- Sigue el circuito actual de temas: el superadmin lo **ofrece** a la escuela, la escuela lo **acepta**, y se ve
  solo **entre las fechas** del tema (por defecto 18/12 → 06/01). Fuera de fecha, nada.
- Las opciones viejas del tema (copos de nieve, colores en el nav, luces) siguen igual.

## Técnica

- `config/themes.js → navidad.features`: `gorritos` y `guirnalda` (reemplazan a `navColors` y `lights`).
- `views/partials/header.ejs` (bloque de temas, como los demás): `.avatar::after` con el gorrito
  (`public/img/temas/navidad-gorro.webp`, 6 KB, la foto de Walter sin fondo) y `.header::after` con la guirnalda
  (`public/img/temas/navidad-guirnalda.svg`). El avatar pasa a `overflow: visible` solo con el tema activo.
- Celular: con un tema activo, el botón del tema se achica y el encabezado se ajusta para que entre el perfil.
- Impresión (`@media print`): sin gorritos ni guirnalda.

## Pruebas (tester)

- Con el tema aceptado y en fecha: el `<body>` tiene las clases y el CSS se carga; fuera de fecha o rechazado, no.
- Con una opción apagada, solo se ve la otra.
- El modelo elegido es el que se ve; un valor inválido cae al modelo A.
- Los avatares no cambian de tamaño ni de posición; la guirnalda no recibe clics.
- Capturas en PC y celular de los 3 roles (alumno, docente, directivo).

## Decisiones abiertas

- **D1** Resuelta: el gorrito de la foto de Walter con la guirnalda A.
- **D2** Resuelta: en todos los círculos.
