# Una persona, varios roles: entrar y cambiar de rol

> **Estado:** APROBADA por Walter el 2026-11-29 ("nada [que cambiar]"), con entrada directa al último rol.
> Flujo SDD: arquitecto → **spec aprobada** → tester → implementador → revisor.
> Base: `origin/main` v1.0.146. Es la puesta en marcha de las fases 1 y 2 (y la parte de la 3
> que hace falta) de `specs/identidad-multiescuela.spec.md`, con su D2 contestada: **un rol
> activo por vez, con cambiador** (pedido del 2026-11-29).

## Problema

Hay personas con varios roles en la escuela: docente y directivo, docente y secretaria,
administrador y docente. Hoy el sistema admite **un solo rol por cuenta** (`User.role`), así que
la única salida es tener dos cuentas, con dos contraseñas, entrar y salir. Y aun con una sola
cuenta, **cuesta saber en qué rol se está parado**: el rol aparece como una etiqueta chica al
lado del avatar.

Lo pedido (2026-11-29): que la persona elija con qué rol trabaja; **como directivo ve la
pantalla de directivo, como docente ve sus tarjetas de cursos**, y así con cada rol; que el rol
activo se vea siempre, y que funcione sin errores.

## Decisiones de diseño

### D1 — Los roles se guardan en la persona, y el activo es `User.role`

> **Cambio de implementación (2026-11-29), respecto del borrador:** en lugar de una colección
> `Membership` y del rol dentro del token, se eligió lo que menos toca: **`User.role` sigue siendo
> el rol con el que la persona trabaja ahora**, y se agrega **`User.roles`**, la lista de roles que
> tiene en su escuela. Cambiar de rol es pasar `User.role` a otro de esa lista.

- Los ~180 lugares del código que preguntan `user.role` —incluidos los que lo leen directo de la
  base— siguen funcionando sin tocarse, y cada rol ve exactamente lo que ve hoy.
- **Sin migración:** quien tiene un solo rol no tiene `roles` (o lo tiene vacío) y para todo el
  sistema es igual que antes.
- "Entrar con el último rol usado" sale solo: es el que quedó guardado en `role`.
- El rol activo es **de la persona, no del dispositivo**: si cambia de rol en la computadora, en el
  celular también queda cambiado.
- Los **cursos a cargo** (preceptor y secretaria) siguen siendo uno solo por persona: si alguien es
  preceptor y secretaria, comparte el mismo alcance en los dos roles.
- Las listas "los docentes de la escuela" (y el filtro por rol de los listados) cuentan también a
  quien es docente pero está parado en otro rol (`services/roles.js`, `conRol`).
- Varias escuelas con una cuenta queda para más adelante (D7).

### D2 — Un rol activo por vez, también entre los dos procesos del servidor

- El token de sesión lleva el rol con el que se firmó. Si el proceso que atiende tiene en su
  memoria (caché de 45 s) otro rol, relee a la persona de la base. Así, después de cambiar de rol,
  el otro proceso de PM2 no muestra el rol viejo ni un segundo.
- Si un admin le cambia los roles a alguien que está conectado, el próximo pedido toma lo de la
  base y se le vuelve a firmar el token: no puede seguir usando un rol que ya no tiene.
- Cambiar de rol (`POST /cambiar-rol`) solo acepta un rol propio, se lee de la base (no del
  caché), queda en la auditoría y no se puede mientras el superadmin ve como otra persona.

### D3 — El rol se ve siempre

- En el encabezado, en lugar de la etiqueta chica: un **botón con el color y el ícono del rol**,
  el nombre del rol y la escuela ("Docente · Escuela 4118 San José ▾").
- Debajo del encabezado, una **franja de 4 px del color del rol**: se nota de un vistazo en qué
  rol se está, en cualquier pantalla.
- Colores: Docente azul · Directivo violeta · Secretaria verde azulado · Preceptor naranja ·
  Administrador gris oscuro · Jefe de Taller marrón · SOE rosa · Jefe de sección índigo.
- En el celular, el botón muestra el ícono y el rol (sin la escuela) y se oculta el nombre de la
  plataforma del centro para que entre.
- Para quien tiene **un solo rol**, el botón se ve igual pero no abre nada: no hay nada que
  cambiar.

### D4 — Cambiar de rol

Al tocar el botón se abre un menú con sus roles: ícono, nombre, qué se ve con ese rol, y una
tilde en el activo. Al elegir otro:

1. Se firma el token nuevo y se va a la **pantalla de inicio de ese rol** (la de siempre:
   docente → sus materias, directivo → Panel Directivo, secretaria → Docentes del día,
   preceptor → sus cursos, admin → Administración, jefe de taller → Taller…).
2. Arriba aparece una vez: *"Cambiaste a Directivo. Para volver a tus clases, tocá tu rol arriba a
   la derecha."*
3. Queda en la auditoría: quién, de qué rol a qué rol.

### D5 — Al entrar

- **Un solo rol** (casi todos): entra directo, como hoy. Nadie nota el cambio.
- **Varios roles:** entra **directo con el último rol que usó** (decisión de Walter del
  2026-11-29), y se le muestra una vez: *"Entraste como Docente. Para cambiar de rol, tocá acá
  arriba."* La primera vez, sin un "último", entra con el de más alcance (directivo antes que
  docente, etc.). El último rol se guarda en la persona (`User.ultimaMembresia`).

### D6 — Quién asigna los roles

- **El admin de la escuela**, en la pantalla de usuario que **ya existe** (`/admin/users/:id`,
  donde hoy está el desplegable "Rol"): el desplegable pasa a ser una lista **"Roles en esta escuela"** para
  marcar varios. Para preceptor y secretaria, debajo, sus cursos a cargo (como hoy).
- **El superadmin**, en sus pantallas de usuarios que ya existen (el desplegable de rol del
  listado y la ficha), igual, para cualquier escuela.
- **El alumno no se combina** con otros roles: es menor, y su cuenta no puede abrir pantallas de
  personal. Marcar "Alumno" desmarca lo demás y al revés.
- El admin **solo ve y toca los roles de su escuela** (D3 de identidad-multiescuela): no ve ni
  insinúa que esa persona trabaja en otra escuela.
- Las altas por Excel **siguen igual** (un rol por fila). Que la importación le sume el rol a una
  persona que ya existe queda para más adelante (D7).

### D7 — Lo que NO entra en esta spec

- **La importación por Excel sumando roles** a una persona que ya existe: por ahora, a quien
  tenga varios roles se le marcan en su ficha.

- **Fusionar las cuentas duplicadas que ya existen** (la misma persona con dos cuentas). Después
  de esto, el admin le suma los roles a la cuenta que usa y la otra se da de baja; la fusión
  automática de datos sigue siendo `fusion-de-cuentas.spec.md` (fases 2 a 4).
- **Varias escuelas con una cuenta:** queda para cuando haga falta (specs/identidad-multiescuela.spec.md).
- El superadmin sigue siendo una cuenta aparte, sin escuela, como hoy.

### D8 — ¿Lleva novedad guiada?

**Sí**, solo para quien tiene más de un rol: ilumina el botón del rol — *"Acá ves con qué rol
estás. Tocalo para cambiar a Directivo o Secretaria sin volver a entrar."*

## Reglas

- **RN-1.** Todo permiso se decide con el rol activo. Un docente parado como docente no entra al
  Panel Directivo aunque también sea directivo: tiene que cambiar de rol.
- **RN-2.** Solo se puede pasar a un rol propio, con la cuenta activa.
- **RN-3.** La baja de un rol la hace el admin de esa escuela; la baja de la persona, solo el
  superadmin.
- **RN-4.** Con un solo rol, todo se comporta exactamente como hoy (pantallas, URLs, tiempos).
- **RN-5.** Suplantar (superadmin): se ve a la persona en el rol que tiene activo; el botón del
  rol se muestra pero **no deja cambiar** (cambiaría el rol real de esa persona).
- **RN-6.** Volver atrás sin backup ni deploy: con `ROLES_MULTIPLES=0` en el `.env`, cada persona
  vuelve a tener solo su `role`, sin menú ni cambio de rol.

## Plan de prueba (lo que se verifica antes de entregar)

1. **Base de prueba local, con una copia de producción** (decisión de Walter: más realista), que
   se saca con `bajar-copia.ps1` (mongodump, solo lectura) y se restaura en una MongoDB aparte en
   el espacio de trabajo, sin conexión con la de producción. Se borra al terminar. Sobre esa
   copia se agrega una escuela de prueba y **usuarios de prueba
   con estas combinaciones**: docente solo · alumno solo · docente+directivo ·
   docente+secretaria · docente+preceptor (con cursos a cargo) · admin+docente ·
   directivo+jefe de taller · docente+directivo+secretaria · un rol dado de baja · un usuario
   sin membresías.
2. **Navegación automática con cada uno, en cada rol:** entrar, elegir rol, recorrer las
   pantallas del menú de ese rol, cambiar de rol y repetir. En cada página: sin errores 500, sin
   errores de JavaScript, y que **solo** aparezcan las opciones de ese rol.
3. **Intentos prohibidos:** activar una membresía ajena, una dada de baja, una de otra escuela;
   abrir el Panel Directivo parado como docente; un alumno con un token armado a mano.
4. **La migración** sobre una copia de la base: mismo número de membresías que de usuarios,
   y que cada usuario entre al mismo lugar que antes.
5. **Toda la suite de tests** y el chequeo del árbol, sin fallas nuevas.
6. **Capturas** de cada rol, en computadora y celular.

## Criterios de aceptación

- **RM-01.** La migración crea una membresía por usuario y no cambia ninguna pantalla (RN-4).
- **RM-02.** Con varios roles: entra con el último usado, botón con color y franja, menú y cambio sin
  volver a entrar; cada rol cae en su pantalla.
- **RM-03.** Los permisos siguen al rol activo (RN-1) y no se puede activar lo que no es propio
  (RN-2), ni editando el token.
- **RM-04.** El admin asigna varios roles solo en su escuela; el alumno no se combina.
- **RM-05.** Sacar un rol mientras se usa lo saca en el próximo pedido.
- **RM-06.** Auditoría del cambio de rol; suplantación con rol.
- **RM-07.** `ROLES_MULTIPLES=0` vuelve al comportamiento de hoy.
- **RM-08.** El plan de prueba completo pasa, con capturas de cada rol.
