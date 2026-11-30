# ¿Olvidaste tu contraseña?

> **Estado:** APROBADA (Walter, 2026-11-30: "Vamos adelante con las spec"). Implementada en v1.0.150.
> El enlace del login queda oculto hasta que el servidor tenga por dónde mandar correos (D4).

## Qué pidió Walter

En el inicio de sesión, para el personal de la escuela, un enlace "¿Olvidaste tu contraseña?":

1. Pide el DNI.
2. Muestra el correo cargado. La persona puede dejarlo o escribir uno nuevo.
3. Si escribe uno nuevo, se le pregunta si quiere cambiarlo; si dice que sí, queda como su correo.
4. Le llega al correo un enlace para escribir la contraseña nueva dos veces.

## Pantallas (maquetas en el chat, 2026-11-30)

| # | Pantalla | Qué hace |
|---|----------|----------|
| 1 | Login | Enlace "¿Olvidaste tu contraseña?" debajo de la contraseña. |
| 2 | Paso 1: DNI | Solo números. Nota para alumnos: lo resuelve el preceptor. |
| 3 | Paso 2: tu correo | Muestra el correo **tapado** (`na*****la@gmail.com`). "Sí, mandame el enlace" o "Ya no uso ese correo". |
| 4 | Correo nuevo | Dos veces, tienen que coincidir. |
| 5 | ¿Cambiamos tu correo? | Antes (tapado) → ahora. "Sí, cambiar" / "No, dejar el que tenía". |
| 6 | Revisá tu correo | Enlace de 1 hora, un solo uso. Reenviar con espera de 60 s. |
| 7 | El correo | Botón "Crear mi contraseña nueva". |
| 8 | Contraseña nueva | Dos veces; mínimo 8; avisa que se cierran las otras sesiones. |
| 9 | Listo | Entrá con tu correo y la contraseña nueva. |
| 10 | Enlace vencido/usado | Pedir otro. |
| 11 | (Si se elige D1-A) Pedido a la escuela | El cambio de correo espera la aprobación de la administración. |

## Reglas propuestas

- **R1 · Para todos.** Cualquier usuario activo con DNI (personal y alumnos) puede usarlo
  (Walter, D-3). La pantalla 2 no lleva la nota "¿Sos alumno?".
- **R2 · Correo tapado.** Nunca se muestra el correo completo a alguien que solo sabe un DNI.
- **R3 · El correo nuevo se guarda al abrir el enlace,** no al tocar "Sí, cambiar": así queda
  probado que el correo es de la persona y un error de tipeo no la deja afuera. Pasa por el
  camino de verificación existente (`emailVerifiedAt`, regla de verificacionRegla.test.js).
- **R4 · Enlace:** token aleatorio, se guarda solo su hash, vence en 1 h, un solo uso. Pedir uno
  nuevo invalida el anterior.
- **R5 · Al guardar la contraseña** se cierran todas las sesiones abiertas de esa persona.
- **R6 · Aviso al correo anterior** cuando cambia el correo o la contraseña ("¿No fuiste vos?").
- **R7 · Límites por DNI** (no por IP: la escuela sale por una sola IP): 5 pedidos por hora,
  60 s entre envíos. Usa el tope diario de config/verificacion.js.
- **R8 · Auditoría:** `auth.reset_pedido`, `auth.reset_correo_cambiado`, `auth.reset_hecho`.
- **R9 · Envío:** por services/canales (el mismo SMTP de la verificación de contacto). Si el
  proveedor de correo está en `off`, el enlace "¿Olvidaste…?" no se muestra.

## Decisiones de Walter (2026-11-30)

- **D1 · Opción C: el cambio de correo es inmediato.** Walter fue avisado de que cualquiera que
  sepa un DNI puede cambiar el correo de esa cuenta y entrar, y eligió aceptar ese riesgo. Se
  mantienen R2 (tapado), R4–R8 y sobre todo R6 (aviso al correo anterior), que es la única alarma
  que le queda a la persona afectada.
- **D2 · Se muestra el nombre** ("Hola, Natalia").
- **D3 · "Regístrate" también tapa el correo** (GET /register/lookup devuelve el correo tapado).
- **D4 · Envío de correos:** hoy no hay proveedor en producción. Hay que darlo de alta (Walter
  crea la cuenta y pega la clave él mismo; Claude no escribe claves) y cargar SMTP_HOST,
  SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM y VERIF_EMAIL_PROVEEDOR=smtp en el servidor.
  El código ya existe (services/canales/smtp.js, nodemailer).

## Verificación (2026-11-30)

- Unitarias: tests/unit/olvideContrasena.test.js (OL-01..OL-10, contra Mongo real).
- Recorrido real en Chrome contra un servidor local (correos al archivo de registro): DNI →
  correo tapado → cambio de correo → aviso al anterior → enlace → contraseña nueva → entra con
  el correo nuevo; el enlace reusado dice "ya no sirve"; una sesión abierta antes quedó afuera;
  "Regístrate" muestra el correo tapado.

## Implementación

- models/PasswordReset.js · services/olvideContrasena.js · routes/olvide.js (montado en /olvide)
- views/olvide.ejs, views/olvide-nueva.ejs, partials/olvide-estilos.ejs, partials/auth-logo.ejs
- User.sesionesDesde + corte en middleware/auth.js (checkUser)
- Auditoría: auth.reset_pedido, auth.reset_hecho, auth.reset_correo_cambiado
- passwordresets excluida del backup (efímera).
