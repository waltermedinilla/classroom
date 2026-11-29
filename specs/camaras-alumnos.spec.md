# Cámaras de los alumnos, tipo Meet

> **Estado:** APROBADA la fase 1 "Solo yo las veo" (Walter, 2026-11-29: "arranca por la fase 1").
> Implementada en v1.0.148. La fase 2 "Todos se ven" sigue en BORRADOR.
> Flujo SDD: arquitecto → **spec aprobada** → tester → implementador → revisor.
> Base: `origin/main` v1.0.147. Usa: el cupo automático (transmision-cupo-automatico), la
> capacidad medida (195 Mbit/s de subida → tope de video 137 Mbit/s), los permisos por escuela
> (videollamadas-permisos: `alumnos.grilla`, hoy forzado en false) y la palabra del alumno
> (sala-palabra-alumno).

## Problema

En la sala en vivo el docente transmite y los alumnos lo miran, pero **el docente no ve a nadie**:
no sabe quién está prestando atención, quién está, ni puede "ver la clase" como en Meet. Los
alumnos tampoco se ven entre sí.

Una grilla tipo Meet es lo más caro que puede hacer el servidor: cada alumno sube su cámara y el
servidor se la reenvía a los demás. Sin límites, una clase de 30 que se ven todos con todos
gastaría ~90 Mbit/s: dos clases así y se traba todo. Por eso esta spec es tanto de **cámaras**
como de **control**.

## Las cuentas (por qué los límites)

| Qué | Gasto de salida del servidor |
|---|---|
| Un alumno mirando al docente, calidad media | 0,43 Mbit/s |
| Una miniatura de alumno (240x135, 15 cuadros, ~110 kbps) | 0,11 Mbit/s por cada uno que la ve |
| Clase de 30, **solo el docente ve** las 30 cámaras | 13 + **3,3** = ~16 Mbit/s |
| Clase de 30, **todos ven 6 compañeros** | 13 + **19,8** = ~33 Mbit/s |
| Clase de 30, todos ven a todos (sin límite) | 13 + 96 = ~109 Mbit/s ✗ |

Con el tope de 137 Mbit/s entran a la vez unas **8 clases con "solo el docente ve"** o unas **4
clases con "todos se ven"** (más las que transmiten sin cámaras de alumnos). Lo que entra en cada
momento lo decide el cupo con lo que mide de verdad, no esta tabla.

## Decisiones de diseño

### D1 — Tres modos, los elige el docente en cada clase

Un botón nuevo en la barra de la transmisión, **"Cámaras de los alumnos"**:

- **Apagadas** (como hoy; es el modo al empezar).
- **Solo yo las veo**: el docente ve un mosaico con las cámaras prendidas; los alumnos siguen
  viendo solo al docente. Es el modo barato y el más útil: "ver la clase".
- **Todos se ven**: además, cada alumno ve **hasta 6 compañeros** en una tira debajo del video del
  docente.

"Todos se ven" solo aparece si la escuela lo permite (D6) y si el cupo tiene lugar (D5).

### D2 — La cámara la prende el alumno (nunca se la prenden)

Cuando el docente activa las cámaras, al alumno le aparece: *"Tu profe activó las cámaras. ¿Prendés
la tuya?"* con **"Prender mi cámara"** y **"Ahora no"**. Después la puede prender o apagar cuando
quiera con su botón.

- Son menores: **nadie puede prenderle la cámara a un alumno**. El docente sí puede **apagársela**
  a uno (por ejemplo, si muestra algo que no corresponde) y el alumno ve "Tu profe apagó tu cámara".
- Nada se graba: las cámaras no se guardan en ningún lado.
- El micrófono no cambia: sigue siendo con la palabra o con "Todos pueden hablar".

### D3 — Qué ve el docente

- En **Solo yo las veo** y en **Todos se ven**: un **mosaico** con las cámaras prendidas (hasta 30,
  en páginas de 12), con el nombre debajo de cada una. Se puede achicar a una tira para dar la
  clase y agrandar para "mirar la clase".
- La miniatura del que **está hablando** (con la palabra o con "Todos pueden hablar") se marca con
  un borde y pasa primera.
- Arriba del mosaico: cuántos tienen la cámara prendida de cuántos conectados.

### D4 — Qué ve el alumno en "Todos se ven"

- El video del docente, igual que hoy, y debajo una **tira de hasta 6 compañeros**.
- Quiénes son esos 6 lo elige el servidor: **primero el que habla**, después los que hablaron hace
  poco y después el resto, rotando. Las cámaras que no se muestran **no se mandan** (se pausan en el
  servidor): por eso el gasto queda fijo en 6 por alumno.
- En el **celular la tira empieza oculta** ("Ver compañeros"), para cuidar los datos: con la tira
  son ~1,1 Mbit/s, unos 500 MB por hora de clase. En la computadora empieza visible.
- La propia cámara del alumno se ve chica en una esquina ("así te ven").

### D5 — El cupo cuenta las cámaras

- Una clase con cámaras suma su gasto real: `mirando × (calidad + 6 × 0,11)` en "todos se ven",
  `cámaras × 0,11` en "solo yo las veo".
- Al pasar a **Todos se ven**, el cupo decide como con una transmisión nueva: si no hay lugar, el
  docente ve *"Ahora no hay lugar para que se vean todos. Podés usar 'Solo yo las veo'."*
- **Cuando el servidor se ajusta** (cerca del tope o con pérdida), **primero se sacrifican las
  cámaras de los alumnos**: los 6 compañeros bajan a 4, después a 2, después solo el que habla,
  después "solo el docente ve". **Recién después** se toca la calidad del video del docente, con la
  regla de siempre. La clase del docente es lo que importa.

### D6 — Permisos

- **Escuela** (solapa Videollamadas → Alumnos): "Cámaras de todos a la vez, tipo Meet", que hoy se
  ve apagado y bloqueado, pasa a poder prenderse. Apagado: el docente solo tiene **Solo yo las
  veo** (que depende del permiso "cámara con la palabra" de la escuela). Así la escuela decide si
  los alumnos se pueden ver entre ellos.
- **Alumnos bloqueados** en la escuela: no prenden la cámara.
- Solo el docente de la materia (el que transmite) cambia el modo.

### D7 — Monitor

En la solapa **Videollamadas**: en cada clase al aire, el modo de cámaras y cuántas hay prendidas;
en "Ahora", cuánto del tope se va en cámaras de alumnos; en el registro, cuándo el servidor las
achicó.

### D8 — ¿Lleva novedad guiada?

**Sí**, para los docentes que pueden transmitir: ilumina el botón **"Cámaras de los alumnos"** la
primera vez que transmiten después de esto.

## Reglas

- **RN-1.** La cámara de un alumno se prende solo por su propia acción.
- **RN-2.** Cada alumno recibe como mucho 6 cámaras de compañeros a la vez; las demás no se le
  mandan.
- **RN-3.** Las cámaras de los alumnos se achican antes que el video del docente.
- **RN-4.** Al cerrar la transmisión o la sala, todas las cámaras de alumnos se apagan.
- **RN-5.** Sin el permiso de la escuela, "Todos se ven" no existe para esa escuela.

## Fases

- **F1 — Solo yo las veo.** La cámara del alumno, el consentimiento, el mosaico del docente, el
  cupo y el monitor. Es lo más útil y lo más barato: va primero.
- **F2 — Todos se ven.** La tira de 6, la elección del servidor (el que habla primero), la pausa de
  lo que no se ve, el celular con la tira oculta, y el achique escalonado.

## Plan de prueba

1. Servidor de video real y la plataforma local con una copia de producción, como en roles
   múltiples (la copia se borra al terminar).
2. **Un docente y 12 alumnos simulados** en Chrome con cámara de prueba: medir la salida real del
   servidor en cada modo y compararla con las cuentas de arriba.
3. Que en "Todos se ven" cada alumno reciba **6 y no más** (contando consumidores activos en el
   servidor), y que el que habla entre primero.
4. El consentimiento: nada se prende sin el clic del alumno; el docente apaga una cámara; el
   bloqueado no puede.
5. El achique: forzar el tope bajo y ver que primero bajan las cámaras de alumnos.
6. La suite completa y los verificadores de roles y de flujos, sin fallas nuevas; capturas de
   computadora y celular.

## Criterios de aceptación

- **CA-01.** Los tres modos; solo el docente que transmite los cambia; "Todos se ven" respeta el
  permiso de la escuela.
- **CA-02.** La cámara del alumno es por su propio clic; el docente puede apagarla; el bloqueado no.
- **CA-03.** El mosaico del docente muestra nombres y marca al que habla.
- **CA-04.** En "Todos se ven", 6 por alumno como máximo, medidos en el servidor.
- **CA-05.** El cupo cuenta las cámaras y las achica antes que al docente.
- **CA-06.** Al cerrar, se apagan todas.
- **CA-07.** Monitor con modo y consumo de las cámaras.

## Verificación de la fase 1 (2026-11-29)

Prueba real local: proceso de medios + Chrome con cámaras falsas, 1 docente y 12 alumnos.

- 12 cámaras prendidas: el docente ve 12 cuadros con imagen (240×135); un alumno ve 0.
- Cada alumno manda ~61 kbit/s (tope 110); el docente recibe 0,77 Mbit/s por las 12.
- Ataque: un alumno con su propio WebSocket pide la cámara de un compañero → "no se puede
  consumir ese flujo"; su bienvenida no lista ninguna cámara de alumno.
- El docente apaga la de un alumno: quedan 11, y el alumno ve "Tu profe apagó tu cámara".
- Modo "Apagadas": 0 cámaras en el servidor y 0 pistas vivas en los navegadores.
- Unitarias: tests/unit/camarasAlumnos.test.js (CA-01..CA-07, incluye el proceso de medios real).

### Agregado de Walter (2026-11-29): la cuadrícula en el cuadro

Al lado de "Compartir pantalla", el botón **Ver a mis alumnos** cambia el cuadro del docente: en
vez de su cámara muestra la cuadrícula de hasta 12 alumnos (1, 2, 3 o 4 columnas según cuántos
haya). El mismo botón pasa a decir **Ver mi cámara** y vuelve. Mientras está en el cuadro, el
mosaico de abajo no se muestra. Si se pone a dibujar sobre la pantalla compartida, vuelve solo a
la pantalla. Probado: 12 cuadros con imagen en el cuadro, ida y vuelta sin perder imagen.
