# Transmisión fantasma: 2 minutos para reconectarse

> **Estado:** APROBADA por Walter el 2026-11-28 ("si, dale vamos adelante").
> Flujo SDD: arquitecto → **spec aprobada** → tester → implementador → revisor.
> Base de código revisada: `origin/main` v1.0.142. Resuelve el hallazgo H2 de
> `specs/sala-modelos-revision.spec.md`.

## Problema

Cuando el docente **pierde la conexión, cierra la pestaña o se le apaga el equipo** sin tocar
"Terminar", pasan cuatro cosas, todas malas:

1. **La transmisión queda "al aire" para siempre en la base** (`transmision.activa: true`). Caso
   real: la de PEÑALOZA, Dibujo Técnico 2° 3°, empezó el 27/11 a las 11:03 y a las 22:30 del 28
   seguía "en curso" (35 horas). El registro `Transmision` no tiene fin.
2. **La sala no se cierra sola nunca.** El autocierre de 30 minutos salta las salas que
   transmiten (`shouldAutoClose`), así que la tarjeta del Directivo la sigue mostrando "en vivo".
3. **Si el docente vuelve** (recarga la página o la abre de nuevo), ve el botón "Terminar", pero
   no está emitiendo y no tiene cómo retomar: los alumnos ven la pantalla negra.
4. **Si se corta el WiFi un instante**, el navegador del docente reintenta 5 veces (~30 s) y se
   rinde. Un corte de 40 s en la red de la escuela termina la transmisión de hecho, pero no en
   la base.

## Decisiones de diseño

### D1 — Dos minutos de gracia

Cuando el proceso de video pierde al que transmite **sin** que haya tocado "Terminar", la
transmisión entra en **reconexión** durante **2 minutos** (`TX_GRACIA_MS`, por defecto 120000).

- Los alumnos **no** se desconectan. Ven: *"Se cortó la conexión del profe. Esperando que
  vuelva…"*. Cuando vuelve, el aviso se va solo y el video sigue.
- El **lugar en el cupo se guarda** durante la gracia: nadie de la lista de espera lo toma.

### D2 — El navegador del docente insiste 2 minutos

Hoy se rinde a los ~30 s. Pasa a reintentar cada 10 s **hasta completar 2 minutos**, con el
aviso *"Se cortó tu conexión. Reconectando…"*. Si lo logra, sigue transmitiendo con lo mismo
que tenía (micrófono, pantalla, cámara). Si no, *"No se pudo reconectar. La transmisión se
cortó."*

### D3 — Retomar al volver

Si el docente **recarga o vuelve a abrir la sala** mientras su transmisión sigue activa, en
lugar de "Terminar" solo ve **"Retomar la transmisión"** (y "Terminar" al lado). Retomar:

- vuelve a emitir con el mismo modo (micrófono, pantalla, cámara) sin pedir cupo de nuevo;
- solo lo ve **el docente que la abrió** (RN-2). Otro gestor de la materia sigue viendo
  "Terminar", como hoy.

El botón aparece mientras la transmisión siga activa: dentro de los 2 minutos retoma sin corte
para los alumnos; pasado ese tiempo ya se habrá cerrado (D4) y verá "Transmitir" como siempre.

### D4 — Pasados los 2 minutos, se cierra sola

Un barrido cada 30 s en la app (un solo proceso del cluster) compara las salas que la base cree
al aire con lo que dice el proceso de video:

- Si el video **no tiene a nadie emitiendo** en esa sala, se anota en la base
  `transmision.sinEmisorDesde` (solo la primera vez).
- Si vuelve a haber emisor, se borra.
- Si pasaron **2 minutos** desde `sinEmisorDesde`, se cierra la transmisión: el registro queda
  con fin, el lugar del cupo se libera, el chat dice *"Se cortó la transmisión: el docente
  perdió la conexión."* y la sala vuelve a cerrarse sola por inactividad como cualquier otra.

El motivo de cierre (`cerradaPor`) suma un valor, **`desconexion`**. Se usa `caida` (que ya
existe y nadie usaba) cuando el que se reinició fue el proceso de video —un deploy— y nadie
volvió a transmitir en 2 minutos.

En el Monitor y en "Clases anteriores" se lee: *"se cortó: el docente perdió la conexión"* /
*"se cortó: se reinició el servidor de video"*.

### D5 — Las transmisiones fantasma de hoy

Al desplegar, el primer barrido encuentra la de PEÑALOZA (y cualquier otra colgada) y, a los 2
minutos, la cierra con `desconexion`. No hace falta script.

### D6 — Dónde se ve la reconexión

- **Monitor › Transmisiones:** la clase en gracia aparece con la etiqueta *"reconectando"*.
- **Tarjeta del Directivo:** sigue diciendo "Transmitiendo" durante la gracia (son 2 minutos;
  no vale la pena otra señal).

### D7 — ¿Lleva novedad guiada?

**No.** El docente no tiene que aprender nada: el aviso y el botón "Retomar" se explican solos
en el momento en que aparecen.

## Reglas

- **RN-1.** "Terminar" (o "Dejar de hablar") cierra en el acto, sin gracia, como hoy.
- **RN-2.** Solo el docente que abrió la transmisión puede retomarla.
- **RN-3.** Durante la gracia el cupo no se vuelve a decidir: el lugar es suyo (RN-2 del cupo:
  a quien está, no se lo saca).
- **RN-4.** El cierre por desconexión es condicional (`terminadaAt: null`): si dos procesos lo
  intentan, escribe uno solo. Escribe en la base solo cuando algo cambia, no en cada barrido.
- **RN-5.** Si el proceso de video no contesta, el barrido **no cierra nada**: no se puede
  distinguir "no hay emisor" de "no sé".
- **RN-6.** Vale igual para Transmitir y para Hablar.
- **RN-7.** Cerrar la sala sigue cortando la transmisión en el acto (RN-1 de
  transmision-en-vivo).

## Lugares a tocar

| Archivo | Qué |
|---|---|
| `config/transmision.js` | `GRACIA_MS` (env `TX_GRACIA_MS`) y `BARRIDO_MS` (30 s) |
| `media/servidor.js` | al caerse el emisor: avisar `emisorPausa` a los alumnos, guardar el lugar del cupo; al volver, `emisorVolvio`; `/estado` informa `emisor`, `sinEmisorDesdeMs` y el arranque del proceso |
| `media/sfu.js` | no cerrar la sala sin emisor mientras haya alumnos ni dentro de la gracia |
| `models/RoomSession.js` | `transmision.sinEmisorDesde` |
| `models/Transmision.js` | `cerradaPor` suma `desconexion` |
| `services/transmisionFantasma.js` (nuevo) | regla pura `decidir(sesion, estadoVideo, ahora)` → `nada` / `marcar` / `desmarcar` / `cerrar` + el barrido |
| `server.js` | arrancar el barrido en un solo proceso del cluster |
| `services/transmision.js` | `comoTermino` con los textos nuevos |
| `public/js/transmision.js` | reintentos hasta 2 min para el que emite; eventos `emisorPausa` / `emisorVolvio` |
| `views/partials/live-room.ejs` | aviso al alumno, aviso al docente, botón "Retomar la transmisión" |
| `routes/rooms.js` | `POST /transmision/retomar` (solo el dueño, sin cupo) |
| `views/superadmin/monitor.ejs` | etiqueta "reconectando" |

## Criterios de aceptación

- **RC-01.** `decidir`: sin emisor por primera vez → `marcar`; con emisor y marcada →
  `desmarcar`; marcada hace ≥ 2 min → `cerrar`; marcada hace < 2 min → `nada`.
- **RC-02.** `decidir` con el proceso de video sin contestar → `nada` (RN-5).
- **RC-03.** Motivo: si el proceso de video arrancó después de que empezó la transmisión →
  `caida`; si no → `desconexion`.
- **RC-04.** El cierre usa `tx.cerrar` (condicional) y deja `transmision.activa: false`; la
  sala vuelve a poder cerrarse sola.
- **RC-05.** En el proceso de video, la caída del emisor no libera el cupo durante la gracia, y
  sí lo libera el cierre.
- **RC-06.** `/retomar` responde 403 a quien no es el docente de la transmisión y 409 si no hay
  transmisión activa.
- **RC-07.** El navegador del docente sigue reintentando hasta completar 2 minutos.
- **RC-08.** "Terminar" sigue cerrando en el acto (RN-1).

## Plan de migración

Ninguno: los campos nuevos tienen valor por defecto. El primer barrido después del deploy
cierra las transmisiones colgadas (D5). Se despliega fuera del horario de clases (el deploy
reinicia el proceso de video).
