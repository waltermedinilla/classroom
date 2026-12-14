# Control de personal: reloj ZKTeco conectado a la plataforma

> **Estado:** APROBADA por Walter el 2026-12-09 (pantallas por rol vistas y aprobadas). **R1 programada.**
> D4 y D5 con las propuestas: se registra todo el personal; las fichadas se guardan el ciclo lectivo + 2 años.
> Sigue abierta D1–D3 (modelo, DNI en el reloj y, si hace falta, PC o Raspberry): no frenan R1.
> Flujo SDD: arquitecto → **spec aprobada** → tester → implementador → revisor.
> Es la **fase F2 de `presentismo.spec.md`** (aprobada el 2026-12-04): el reloj pasa a ser la fuente
> presencial principal de la línea del día. Base: `origin/main` v1.0.180.

## Qué cambió respecto del borrador del 2026-12-04

1. **No hace falta saber el modelo para programarlo.** La plataforma acepta las fichadas por **las
   dos vías** (el reloj las manda solo, o las manda un programa chico de la escuela) y las dos
   terminan en el mismo lugar. El modelo solo decide **cuál se configura** el día de la instalación.
2. **No se duplica el presentismo.** El borrador anterior traía su propio "registro del día",
   puntualidad, alertas y reportes. Todo eso **ya existe** en el presentismo (línea del día,
   tablero de Secretaria y Directivo, puntualidad, "Olvidé fichar"). El reloj solo **alimenta**
   `PresenciaDia` con `fuente: 'reloj'`, que ya está previsto en el modelo.
3. **La plataforma nunca le manda órdenes al reloj** (solo lee). No crea ni borra usuarios, no toca
   huellas ni rostros, no cambia la hora.
4. Se suma el control de **hora corrida** del reloj y el **vínculo automático por DNI**.

## Cómo llegan las fichadas

La regla de siempre: **nada de afuera entra al reloj**. Los datos **salen** de la escuela hacia
la plataforma; no se abren puertos del router.

### Vía A — el reloj manda solo ("ADMS" / "Cloud Server" / "Push")
- La mayoría de los ZKTeco con pantalla color traen en **Menú → Comunicación → ADMS** (o "Cloud
  Server Setting") un lugar para poner la dirección de un servidor. Con eso el reloj manda cada
  fichada al momento, sin ninguna PC.
- La plataforma implementa la parte del servidor de ese protocolo, que es HTTP:
  - `GET /iclock/cdata?SN=…` — el saludo: el reloj se presenta con su número de serie y la
    plataforma le contesta la configuración (pedir solo fichadas, cada cuánto).
  - `POST /iclock/cdata?SN=…&table=ATTLOG` — las fichadas, una por renglón:
    `PIN  AAAA-MM-DD HH:MM:SS  estado  verificación …` (separadas por tabulación).
  - `GET /iclock/getrequest?SN=…` — el pulso cada pocos segundos. La plataforma **siempre**
    contesta `OK` (sin órdenes): así nunca le pide nada al reloj.
  - Cualquier otra tabla (usuarios, huellas, fotos de rostro, registro de operaciones) se
    **descarta sin guardar**.
- En el reloj se pone: servidor `sanjose.escuela.site`, puerto 443 con HTTPS si el modelo lo
  permite (si no, 80), y "Habilitar nombre de dominio".

### Vía B — un programa chico en la escuela (si el modelo no tiene ADMS)
- Un script en Python (librería `pyzk`, que habla el protocolo de la red interna, puerto 4370) en
  una PC que quede prendida o en una **Raspberry Pi**:
  cada 2 minutos lee las fichadas nuevas del reloj y las manda **por HTTPS** a
  `POST /reloj/fichadas` con la **clave del reloj** (se genera en la plataforma).
- Si se corta internet, las guarda en un archivo y las manda después. Nunca borra las fichadas
  del reloj.
- Se instala con **un solo comando** (Windows: tarea programada que arranca sola; Raspberry:
  servicio de systemd) y escribe un registro en UTF-8.

**Recomendación:** Vía A si el modelo la trae (menos piezas). Si no, Vía B con una Raspberry Pi
(bajo consumo, siempre prendida, ~US$ 60).

## Seguridad

- **Solo relojes registrados.** Un número de serie que la plataforma no conoce no guarda nada
  (queda anotado como "reloj desconocido intentó conectarse", para el superadmin).
- **Vía A no lleva clave** (el protocolo no la tiene), así que se suman dos controles:
  - la plataforma anota desde qué **dirección de internet** se conecta el reloj; si cambia, avisa
    (no bloquea: el proveedor de la escuela puede cambiarla);
  - fichadas con fecha en el **futuro** o **anteriores al año en curso** se rechazan (como mínimo se
    aceptan los últimos 60 días, para que en enero entre diciembre). Cambiado el 14/12/2026 a pedido de
    Walter: antes era «más de 60 días atrás».
  - Al reloj se le confirma **todo** lo que mandó (`OK: <cantidad de renglones>`), también lo repetido
    y lo rechazado: si no, cree que falló y reenvía la misma tanda sin parar.
- **Vía B lleva clave** propia por reloj (como las de la API de los proveedores de IA: se ve una
  sola vez al crearla, se guarda cifrada y se puede regenerar).
- Si el modelo solo manda por HTTP sin cifrar, viaja el número de legajo y la hora (no el nombre
  ni la huella). Se informa en la pantalla del reloj para que la escuela decida.
- Límite de pedidos por reloj (un reloj normal manda decenas por día, no miles).
- Nunca se publica el puerto 4370 del reloj a internet (CVE conocidos en la interfaz de
  administración de estos equipos).

## Qué hace la plataforma con cada fichada

1. **La guarda tal cual** en `FichadaReloj` (`{ reloj, pin, fechaHora, estado, verificacion,
   recibida, via }`), sin duplicados: el reloj a veces reenvía, y la misma fichada (reloj + PIN +
   fecha y hora) cuenta una sola vez.
2. **La vincula a una persona:**
   - si el PIN del reloj es el **DNI** de alguien de la escuela, se vincula solo;
   - si no, queda en **"Fichadas sin dueño"** y la Secretaria elige una vez a quién corresponde ese
     número; de ahí en adelante se vincula solo (también las fichadas viejas de ese número).
3. **Actualiza la línea del día** (`PresenciaDia`, de `presentismo.spec.md`):
   - entrada = la primera fichada del día; salida = la última, si hay más de una y están separadas
     por más de 10 minutos (dos fichadas seguidas son un doble toque, no una salida);
   - `fuente: 'reloj'`;
   - **lo que marcó la Secretaria a mano manda**: si ya cargó una entrada o salida manual, el reloj
     no la pisa (queda a la vista la del reloj al lado, por si quiere corregir).
4. A partir de ahí todo lo demás ya existe: puntualidad, "Todavía no registramos tu entrada",
   "Olvidé fichar", tablero de Secretaria y Directivo, licencias.

## Hora corrida y estado del reloj

- Cada fichada que llega **en el momento** (Vía A) se compara con la hora del servidor: si el reloj
  está corrido más de **5 minutos**, la pantalla del reloj lo avisa ("El reloj atrasa 7 minutos").
  No se corrige solo: la plataforma no le cambia la hora al reloj.
- **Estado del reloj:** último contacto, última fichada, fichadas de hoy, vía, dirección de
  internet. Si un día de clases pasa **1 hora sin contacto** en horario escolar, aviso a la
  Secretaria y al superadmin.

## Pantallas

| Dónde | Qué |
|---|---|
| **Secretaria → Presentismo → Reloj** (nueva solapa) | Estado del reloj, **Fichadas sin dueño** (vincular), fichadas de hoy. |
| **Línea del día** (ya existe) | La hora de entrada y salida muestra un ícono de reloj cuando vino de la fichada. |
| **Directivo / admin → Presentismo → Reloj** | Lo mismo + **registrar el reloj** (nombre, número de serie, vía) y generar la clave de la Vía B. |
| **Superadmin → Escuelas** | Estado de los relojes de todas las escuelas y los "desconocidos". |

Lleva **novedad guiada** para Secretaria y Directivo cuando el reloj quede conectado
("Ahora las entradas vienen del reloj").

## Habilitación

Es una **opción del módulo `presentismo`** (`config/modulos.js → opciones: reloj`), que prende el
superadmin. Apagada: las rutas `/iclock/*` y `/reloj/*` contestan 404 y nada cambia.

## Privacidad

- Llegan solo **número, fecha y hora, estado y tipo de verificación**. Las huellas y los rostros
  **nunca salen del reloj**; si el reloj los manda igual, se descartan sin guardar.
- Las fichadas se guardan el ciclo lectivo más lo que pida la normativa (D4). Entran en el backup.

## Fases

| Fase | Qué | Necesita el reloj |
|---|---|---|
| **R1** | Recepción por las dos vías, `FichadaReloj`, vínculo por DNI y manual, actualización de la línea del día, pantalla del reloj, hora corrida. Probado con **relojes simulados**. | **No** |
| **R2** | Instalación en la escuela: configurar la vía que corresponda, probar con fichadas reales, ajustar. | Sí (una visita) |
| **R3** | El script de la Vía B (solo si el modelo no tiene ADMS). | Sí |

R1 se puede programar ya: el día de la visita solo se configura.

## Pruebas (tester)

- **Reloj simulado Vía A:** un programa que habla el protocolo (saludo, pulso, ATTLOG) contra el
  servidor local. Número de serie no registrado → no guarda. Tabla de usuarios o fotos → se
  descarta. `getrequest` → siempre `OK`.
- **Reloj simulado Vía B:** sin clave o con clave vieja → 401; reenvío de las mismas fichadas → no
  duplica; corte de internet → reenvía después sin duplicar.
- Línea del día: 07:52 y 07:53 → entrada 07:52 sin salida; 07:52 y 13:10 → entrada y salida; marca
  manual previa → el reloj no la pisa.
- Vínculo: PIN = DNI → solo; PIN desconocido → "sin dueño" → se vincula y se reprocesan las viejas.
- Hora corrida: fichada con 7 min de diferencia → aviso.
- Fechas inválidas (futuro, año anterior salvo los últimos 60 días) → rechazadas, pero confirmadas al reloj.
- Permisos: docente ve solo lo suyo; Secretaria vincula; solo directivo/admin registra relojes.

## Decisiones abiertas

- **D1** ¿Qué **modelo** es? (etiqueta atrás o Menú → Información del sistema) y ¿tiene **ADMS /
  Cloud Server** en Comunicación? → decide Vía A o B (no frena R1).
- **D2** ¿El número de cada persona en el reloj es su **DNI**? Si no, ¿se renumera o se vincula a
  mano una vez?
- **D3** Solo si es Vía B: ¿PC siempre prendida o Raspberry Pi?
- **D4** ¿Cuánto tiempo se guardan las fichadas? (propuesta: ciclo lectivo + 2 años)
- **D5** ¿Solo docentes o todo el personal? (propuesta: todos los que estén en el reloj y en la
  plataforma, como ya hace el presentismo con celadores y administrativos)
