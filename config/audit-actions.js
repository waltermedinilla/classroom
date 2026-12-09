// Catálogo canónico de acciones auditables. Cada entrada define:
//   label:    verbo en español, se usa para armar la frase del evento en la UI
//   icon:     material symbol del panel
//   color:    color del ícono (para lectura rápida por categoría)
//   category: agrupador para el dropdown de filtros
//
// Agregar una acción nueva = agregar una línea acá + una llamada logAudit(...)
// donde ocurra. El helper middleware/audit.js valida contra este catálogo en dev
// (loguea un warning si la acción no está registrada) pero igual la guarda en prod,
// así un typo no rompe operaciones reales.

const ACTIONS = {
  // ── Actividades ───────────────────────────────────────────────────────────
  'activity.create':      { label: 'creó una actividad',       icon: 'assignment_add',       color: '#1a73e8', category: 'activity' },
  'activity.edit':        { label: 'editó una actividad',      icon: 'edit_note',            color: '#1a73e8', category: 'activity' },
  'activity.delete':      { label: 'eliminó una actividad',    icon: 'delete',               color: '#ea4335', category: 'activity' },
  'activity.toggle_late': { label: 'cambió entregas tardías',  icon: 'update',               color: '#ea8600', category: 'activity' },

  // ── Entregas ──────────────────────────────────────────────────────────────
  'submission.create':    { label: 'entregó',                  icon: 'assignment_turned_in', color: '#137333', category: 'submission' },
  // "editó", no "reenvió": desde el 2026-09-04 el alumno agrega y saca archivos sueltos en
  // vez de reemplazar la entrega entera (specs/edicion-de-la-entrega.spec.md).
  'submission.update':    { label: 'editó su entrega',        icon: 'edit',                 color: '#137333', category: 'submission' },
  'submission.withdraw':  { label: 'retiró su entrega',       icon: 'undo',                 color: '#b06000', category: 'submission' },
  'submission.reopen':    { label: 'habilitó a rehacer',      icon: 'lock_open_right',      color: '#9334e6', category: 'submission' },
  'submission.grade':     { label: 'calificó una entrega',     icon: 'grade',                color: '#9334e6', category: 'submission' },
  // Devolver ≠ Guardar (specs/correccion-de-entregas.spec.md): una nota guardada puede
  // quedar en borrador, así que "se la calificó" y "se la devolvió" son dos hechos distintos
  // y cada uno deja su entrada. La de devolver va POR ALUMNO, no por lote.
  'submission.return':    { label: 'devolvió una corrección',  icon: 'assignment_return',    color: '#9334e6', category: 'submission' },
  'submission.comment':   { label: 'comentó una entrega',      icon: 'forum',                color: '#0d7377', category: 'submission' },
  // Cada emisión de un enlace firmado: durante 5 minutos ese archivo se baja sin cookie, y
  // el archivo es de un menor. La auditoría es una de las tres cosas que acotan eso.
  'submission.preview_link': { label: 'abrió una vista previa', icon: 'link',                color: '#5f6368', category: 'submission' },

  // ── Novedades ─────────────────────────────────────────────────────────────
  'announcement.create':  { label: 'publicó una novedad',      icon: 'campaign',             color: '#0d7377', category: 'announcement' },
  'announcement.comment': { label: 'comentó una novedad',      icon: 'chat_bubble',          color: '#0d7377', category: 'announcement' },
  'announcement.edit':    { label: 'editó una novedad',        icon: 'edit',                 color: '#0d7377', category: 'announcement' },
  'announcement.delete':  { label: 'eliminó una novedad',      icon: 'delete',               color: '#ea4335', category: 'announcement' },

  // ── Cursos (Course = Materia dictada en una división) ─────────────────────
  'course.create':         { label: 'creó un curso',            icon: 'add_circle',           color: '#1a73e8', category: 'course' },
  'course.edit':           { label: 'editó un curso',           icon: 'edit',                 color: '#1a73e8', category: 'course' },
  'course.delete':         { label: 'eliminó un curso',         icon: 'delete_forever',       color: '#ea4335', category: 'course' },
  'course.join':           { label: 'se unió a un curso',       icon: 'group_add',            color: '#137333', category: 'course' },
  'course.add_student':    { label: 'agregó un alumno',         icon: 'person_add',           color: '#137333', category: 'course' },
  'course.remove_student': { label: 'quitó un alumno',          icon: 'person_remove',        color: '#ea8600', category: 'course' },
  'course.assign_teacher': { label: 'asignó docente',           icon: 'assignment_ind',       color: '#1a73e8', category: 'course' },
  'course.add_coteacher':  { label: 'agregó un suplente',       icon: 'group_add',            color: '#1a73e8', category: 'course' },
  'course.remove_coteacher': { label: 'quitó un suplente',      icon: 'group_remove',         color: '#ea8600', category: 'course' },
  'course.merge':           { label: 'fusionó materias duplicadas', icon: 'merge_type',       color: '#9334e6', category: 'course' },

  // ── Sala en vivo (models/RoomSession.js) ──────────────────────────────────
  // 'room.observe' es el ingreso SILENCIOSO del equipo directivo: no deja rastro dentro de la
  // sala (no aparece su círculo ni hay aviso), así que este registro es el único lugar donde
  // queda constancia. Silencioso para la clase, visible para la institución.
  'room.open':           { label: 'abrió la sala en vivo',           icon: 'sensors',     color: '#137333', category: 'course' },
  'room.close':          { label: 'cerró la sala en vivo',           icon: 'sensors_off', color: '#ea8600', category: 'course' },
  'room.diseno':         { label: 'cambió el diseño de la sala en vivo', icon: 'dashboard', color: '#1a73e8', category: 'course' },
  'room.observe':        { label: 'observó una sala en vivo',        icon: 'visibility',  color: '#9334e6', category: 'course' },
  'room.join_staff':     { label: 'ingresó a una sala en vivo',      icon: 'login',       color: '#0d7377', category: 'course' },
  // Compartir un archivo se audita aunque solo lo pueda hacer quien da la clase: es la única
  // forma de contenido que la plataforma reparte a un curso entero y que no es texto, y el
  // registro (qué archivo, en qué clase) es lo que permite responder una consulta después.
  'room.share_file':     { label: 'compartió un archivo en la sala', icon: 'attach_file', color: '#1a73e8', category: 'course' },
  'room.delete_message': { label: 'borró un mensaje de la sala',     icon: 'delete',      color: '#ea4335', category: 'course' },
  'room.mute':           { label: 'silenció a un alumno en la sala', icon: 'volume_off',  color: '#ea8600', category: 'course' },

  // Transmisión en vivo (specs/transmision-en-vivo.spec.md).
  //
  // 'tx.grant_mic' se audita y 'mano levantada' no, y la diferencia es el criterio de siempre:
  // levantar la mano es del alumno y no le abre nada; DARLE la palabra le abre el micrófono a
  // un menor, y eso queda anotado con quién lo hizo y cuándo.
  //
  // 'tx.degraded' y 'tx.rejected' son de otra especie: no auditan a una persona, auditan al
  // SISTEMA. Son la prueba de que el techo de ancho de banda actuó, y lo que convierte un "el
  // video andaba mal el martes" en una línea con hora y número.
  'tx.start':       { label: 'empezó a transmitir la clase',        icon: 'cast',            color: '#137333', category: 'course' },
  'tx.stop':        { label: 'terminó la transmisión',              icon: 'cast_pause',      color: '#ea8600', category: 'course' },
  'tx.grant_mic':   { label: 'le dio la palabra a un alumno',       icon: 'mic',             color: '#1a73e8', category: 'course' },
  'tx.revoke_mic':  { label: 'le quitó la palabra a un alumno',     icon: 'mic_off',         color: '#ea8600', category: 'course' },
  'tx.kick':        { label: 'sacó a alguien de la transmisión',    icon: 'person_remove',   color: '#ea4335', category: 'course' },
  'tx.degraded':    { label: 'bajó la calidad por ancho de banda',  icon: 'network_check',   color: '#ea8600', category: 'course' },
  'tx.rejected':    { label: 'rechazó una transmisión por aforo',   icon: 'block',           color: '#ea4335', category: 'course' },
  'tx.espera':      { label: 'quedó en la lista de espera para transmitir', icon: 'hourglass_top', color: '#b45309', category: 'course' },
  'tx.camaras':       { label: 'cambió las cámaras de los alumnos', icon: 'groups',        color: '#1a73e8', category: 'course' },
  'tx.camara_apagada': { label: 'le apagó la cámara a un alumno',    icon: 'videocam_off',  color: '#b45309', category: 'course' },
  'tx.retomar':     { label: 'retomó la transmisión después de un corte', icon: 'replay',     color: '#1a73e8', category: 'course' },
  'voz.retomar':    { label: 'retomó "Hablar" después de un corte',  icon: 'replay',          color: '#1a73e8', category: 'course' },

  // Hablar (specs/sala-hablar.spec.md). Se audita abrir la voz a los alumnos —le abre el
  // micrófono a un curso de menores— y NO cada pulsación, que sería una línea por frase.
  'voz.start':         { label: 'empezó a hablar en la sala',              icon: 'mic',     color: '#137333', category: 'course' },
  'voz.stop':          { label: 'dejó de hablar en la sala',               icon: 'mic_off', color: '#ea8600', category: 'course' },
  'voz.abrir_alumnos': { label: 'habilitó a los alumnos a hablar',         icon: 'groups',  color: '#1a73e8', category: 'course' },
  'voz.cerrar_alumnos':{ label: 'volvió a "solo yo hablo" en la sala',     icon: 'voice_over_off', color: '#ea8600', category: 'course' },

  // Asistencia de preceptoría. Categoría 'division' y no 'course' porque la asistencia es
  // del CURSO (3°2°), no de una materia.
  // 'attendance.change' se registra SOLO cuando se pisa una marca que ya tenía estado: el
  // pase de lista normal son 30 marcas por curso y por día, y auditarlas todas dejaría la
  // pantalla de auditoría inservible. Quién marcó y cuándo ya vive en la marca misma.
  'attendance.open':   { label: 'abrió la toma de asistencia', icon: 'fact_check', color: '#137333', category: 'division' },
  'attendance.close':  { label: 'cerró la toma de asistencia', icon: 'task_alt',   color: '#ea8600', category: 'division' },
  'attendance.change': { label: 'corrigió una asistencia',     icon: 'edit_note',  color: '#9334e6', category: 'division' },
  'attendance.reopen': { label: 'reabrió la toma de asistencia', icon: 'lock_open', color: '#ea8600', category: 'division' },

  // ── Recursos y reservas (models/Recurso.js, models/Reserva.js) ────────────
  // Categoría propia: no es del curso ni de la división, es de la ESCUELA — quién usa la
  // sala de computación no depende de qué materia se dicta adentro.
  //
  // Los pedidos del docente NO se auditan uno por uno: en una escuela con dos recursos y
  // repetición semanal son cientos por cuatrimestre, y llenarían la pantalla de auditoría
  // tapando lo que sí importa. Quién pidió y cuándo ya vive en la propia Reserva
  // (`docente`, `pedidaEl`). Lo que se audita es lo que una PERSONA DECIDE sobre otra.
  'resource.create':        { label: 'creó un recurso',              icon: 'event_seat',   color: '#1a73e8', category: 'recurso' },
  'resource.edit':          { label: 'editó un recurso',             icon: 'edit',         color: '#1a73e8', category: 'recurso' },
  'resource.delete':        { label: 'eliminó un recurso',           icon: 'delete',       color: '#ea4335', category: 'recurso' },
  'resource.schedule_edit': { label: 'editó el horario escolar',     icon: 'schedule',     color: '#0d7377', category: 'recurso' },
  // Las tres decisiones del administrativo sobre un pedido. `booking.approve` guarda las DOS
  // cifras (pedida y otorgada): es la única forma de responder después "¿por qué me dieron 8
  // si pedí 15?".
  'booking.approve':        { label: 'aprobó una reserva',           icon: 'check_circle', color: '#137333', category: 'recurso' },
  'booking.reject':         { label: 'rechazó una reserva',          icon: 'cancel',       color: '#ea4335', category: 'recurso' },
  'booking.cancel':         { label: 'canceló una reserva',          icon: 'event_busy',   color: '#ea8600', category: 'recurso' },
  // El permiso que se otorga. Es lo que hace que el docente deje de pasar por la bandeja, así
  // que tiene que quedar quién se lo dio y cuándo.
  'booking.authorize':      { label: 'autorizó a un docente en un recurso', icon: 'key',   color: '#9334e6', category: 'recurso' },
  'booking.revoke':         { label: 'revocó la autorización de un docente', icon: 'key_off', color: '#ea8600', category: 'recurso' },

  // ── Divisiones (Division = "1°1°", "2°A", etc.) ───────────────────────────
  'division.create':      { label: 'creó una división',        icon: 'add_box',              color: '#1a73e8', category: 'division' },
  'division.edit':        { label: 'editó una división',       icon: 'edit',                 color: '#1a73e8', category: 'division' },
  'division.delete':      { label: 'eliminó una división',     icon: 'delete',               color: '#ea4335', category: 'division' },

  // ── Secciones (Section = recorte con nombre a cargo de un Jefe de Sección) ─
  // OJO: no son las "secciones" de config/sections.js (esas son las solapas del panel).
  'section.create':       { label: 'creó una sección',         icon: 'groups',               color: '#1a73e8', category: 'section' },
  'section.edit':         { label: 'editó una sección',        icon: 'edit',                 color: '#1a73e8', category: 'section' },
  'section.delete':       { label: 'eliminó una sección',      icon: 'delete',               color: '#ea4335', category: 'section' },

  // ── Verificación de contacto (specs/verificacion-de-contacto.spec.md) ─────
  // 'verificacion.staff' es la verificación ASISTIDA: alguien de la escuela confirma el correo
  // o el celular de otra persona porque lo chequeó en persona o por teléfono. Este registro es
  // lo que la hace honesta y no un botón de "poner verde todo" — queda firmado quién lo hizo.
  // Los reintentos de envío NO se auditan (sería el mismo ruido que las 30 marcas de un pase
  // de lista): se registra el pedido, no cada vez que se aprieta el botón.
  'verificacion.enviada':  { label: 'pidió verificar un contacto', icon: 'send',           color: '#1a73e8', category: 'user' },
  'verificacion.ok':       { label: 'verificó su contacto',        icon: 'verified',       color: '#137333', category: 'user' },
  'verificacion.staff':    { label: 'verificó el contacto de',     icon: 'how_to_reg',     color: '#137333', category: 'user' },
  // ── ¿Olvidaste tu contraseña? (specs/olvide-contrasena.spec.md) ─────────────
  // Sin sesión: el "actor" es quien escribió el DNI, que no está identificado. Por eso el
  // destinatario es la cuenta y el detalle dice si cambió el correo (y de cuál a cuál).
  'auth.reset_pedido':          { label: 'pidió restablecer la contraseña de',  icon: 'lock_reset',        color: '#1a73e8', category: 'user' },
  'auth.reset_hecho':           { label: 'restableció la contraseña de',        icon: 'lock_reset',        color: '#137333', category: 'user' },
  'auth.reset_correo_cambiado': { label: 'cambió el correo al restablecer la contraseña de', icon: 'alternate_email', color: '#ea8600', category: 'user' },
  'verificacion.revocada': { label: 'quitó la verificación de',    icon: 'gpp_maybe',      color: '#ea8600', category: 'user' },

  // ── Usuarios ──────────────────────────────────────────────────────────────
  'user.create':          { label: 'creó un usuario',          icon: 'person_add',           color: '#137333', category: 'user' },
  'user.edit':            { label: 'editó los datos de',       icon: 'edit',                 color: '#1a73e8', category: 'user' },
  'user.delete':          { label: 'eliminó un usuario',       icon: 'person_remove',        color: '#ea4335', category: 'user' },
  // Alcance del preceptor y de la secretaria: qué divisiones ve (ver models/User.js)
  'user.assign_divisions': { label: 'asignó cursos a',          icon: 'checklist',           color: '#1a73e8', category: 'user' },
  // Matrícula del docente en varias materias desde su perfil (POST /admin/users/:id/courses)
  'user.assign_courses':  { label: 'asignó materias a',         icon: 'library_add',          color: '#1a73e8', category: 'user' },
  'user.role_change':     { label: 'cambió el rol de',         icon: 'admin_panel_settings', color: '#9334e6', category: 'user' },
  // Roles múltiples (specs/roles-multiples.spec.md)
  'user.roles_change': { label: 'cambió los roles de',               icon: 'manage_accounts', color: '#1a73e8', category: 'user' },
  'user.role_switch':  { label: 'pasó a trabajar con otro rol',       icon: 'swap_horiz',      color: '#8430ce', category: 'user' },
  'user.toggle_active':   { label: 'cambió el estado de',      icon: 'toggle_on',            color: '#ea8600', category: 'user' },
  'user.reset_password':  { label: 'reseteó la contraseña de', icon: 'lock_reset',           color: '#ea8600', category: 'user' },
  'user.password_change': { label: 'cambió su contraseña',     icon: 'password',             color: '#5f6368', category: 'user' },
  'user.email_change':    { label: 'cambió su correo',         icon: 'alternate_email',      color: '#5f6368', category: 'user' },
  'user.contact_change':  { label: 'actualizó su contacto',    icon: 'contact_phone',        color: '#5f6368', category: 'user' },
  'user.impersonate':     { label: 'inició suplantación de',   icon: 'visibility',           color: '#9334e6', category: 'user' },
  'user.bulk_role':       { label: 'cambió el rol en masa',    icon: 'group',                color: '#9334e6', category: 'user' },
  'user.bulk_school':     { label: 'asignó escuela en masa',   icon: 'group',                color: '#1a73e8', category: 'user' },
  'user.school_change':   { label: 'cambió la escuela de',     icon: 'swap_horiz',           color: '#1a73e8', category: 'user' },
  // Fusión de dos cuentas de la misma persona desde /superadmin/otros (docentes con el
  // mismo DNI). El primer target es la cuenta que se conserva; los siguientes, las sobrantes.
  'user.merge':           { label: 'fusionó cuentas de',       icon: 'merge_type',           color: '#9334e6', category: 'user' },

  // ── Materias (Subject = catálogo institucional de materias) ───────────────
  'subject.create':       { label: 'creó una materia',         icon: 'menu_book',            color: '#1a73e8', category: 'subject' },
  'subject.edit':         { label: 'editó una materia',        icon: 'edit',                 color: '#1a73e8', category: 'subject' },
  'subject.delete':       { label: 'eliminó una materia',      icon: 'delete',               color: '#ea4335', category: 'subject' },

  // ── Escuelas (solo superadmin) ────────────────────────────────────────────
  'school.create':          { label: 'creó una escuela',         icon: 'domain_add',         color: '#1a73e8', category: 'school' },
  'school.edit':            { label: 'editó una escuela',        icon: 'edit',               color: '#1a73e8', category: 'school' },
  'school.delete':          { label: 'eliminó una escuela',      icon: 'domain_disabled',    color: '#ea4335', category: 'school' },
  'theme.activate':         { label: 'activó un tema en una escuela', icon: 'palette',      color: '#9334e6', category: 'school' },
  'school.invite_generate': { label: 'generó enlace de invitación', icon: 'link',            color: '#137333', category: 'school' },
  'school.invite_revoke':   { label: 'revocó enlace de invitación', icon: 'link_off',        color: '#ea8600', category: 'school' },
  // Ajustes de la escuela que edita el ADMIN desde /admin/tasks (a diferencia del resto
  // de school.*, que son del superadmin). El meta guarda qué ajuste cambió y a qué valor.
  'school.settings_update': { label: 'cambió un ajuste de la escuela', icon: 'tune',         color: '#1a73e8', category: 'school' },
  // Permisos de solapas por rol que el SUPERADMIN configura en /superadmin/roles. El meta
  // guarda qué rol, qué sección y si quedó habilitada (seccion:'todas' = se restablecieron
  // los valores por defecto de ese rol).
  'school.role_permissions_update': { label: 'cambió los permisos de un rol', icon: 'admin_panel_settings', color: '#9334e6', category: 'school' },

  // ── Sugerencias ───────────────────────────────────────────────────────────
  'suggestion.create':        { label: 'envió una sugerencia',     icon: 'lightbulb',        color: '#fbbc04', category: 'suggestion' },
  'suggestion.status_change': { label: 'marcó una sugerencia',     icon: 'check_circle',     color: '#137333', category: 'suggestion' },
  'suggestion.respond':       { label: 'respondió una sugerencia', icon: 'reply',            color: '#1a73e8', category: 'suggestion' },
  // El usuario contesta la respuesta del equipo y sigue el hilo (POST /suggestions/mine/:id/reply)
  'suggestion.reply':         { label: 'siguió el hilo de',        icon: 'forum',            color: '#fbbc04', category: 'suggestion' },
  'suggestion.delete':        { label: 'eliminó una sugerencia',   icon: 'delete',           color: '#ea4335', category: 'suggestion' },

  // ── Mensajes del superadministrador (models/Message.js) ──────────────────
  // 'message.send' es el único que puede tocar cientos de documentos de una: su meta guarda
  // la cantidad de destinatarios y la audiencia en español, que es lo que hace falta para
  // reconstruir "¿a quién le llegó esto?" sin abrir el panel.
  'message.send':           { label: 'envió un mensaje',                    icon: 'send',      color: '#1a73e8', category: 'message' },
  'message.reply':          { label: 'respondió un mensaje',                icon: 'reply',     color: '#137333', category: 'message' },
  'message.staff_reply':    { label: 'siguió el hilo de un mensaje',        icon: 'forum',     color: '#1a73e8', category: 'message' },
  'message.toggle_replies': { label: 'cambió las respuestas de un mensaje', icon: 'lock_open', color: '#ea8600', category: 'message' },
  'message.delete':         { label: 'eliminó un mensaje enviado',          icon: 'delete',    color: '#ea4335', category: 'message' },

  // ── Orientación Escolar (SOE) ────────────────────────────────────────────
  // El legajo psicopedagógico es el dato más sensible de la plataforma. Estas acciones no
  // están para vigilar al gabinete: están para que, si alguna vez hay que responder "¿quién
  // leyó esto?", la respuesta exista.
  //
  // 'soe.view_case' registra únicamente la lectura AJENA (directivo, admin, superadmin). La
  // del propio SOE no se audita: es su trabajo diario, y anotarla en cada apertura llenaría
  // la auditoría de ruido hasta volverla inservible para lo que importa.
  //
  // Ninguna anota el CONTENIDO en `meta` — solo el alumno, el tipo de evento y el nivel de
  // acceso. La auditoría no puede convertirse en una segunda copia del legajo sin las
  // guardas del legajo.
  'soe.case_open':       { label: 'abrió un legajo de orientación',    icon: 'folder_open',      color: '#0d7377', category: 'soe' },
  'soe.case_close':      { label: 'cerró un legajo de orientación',    icon: 'folder_off',       color: '#5f6368', category: 'soe' },
  'soe.entry_add':       { label: 'registró un seguimiento',           icon: 'edit_note',        color: '#0d7377', category: 'soe' },
  'soe.referral_add':    { label: 'derivó a un servicio externo',      icon: 'share',            color: '#9334e6', category: 'soe' },
  'soe.referral_update': { label: 'actualizó una derivación',          icon: 'update',           color: '#9334e6', category: 'soe' },
  'soe.view_case':       { label: 'consultó un legajo de orientación', icon: 'visibility',       color: '#ea8600', category: 'soe' },

  // ── Importación desde Excel ──────────────────────────────────────────────
  'import.execute':       { label: 'ejecutó una importación',   icon: 'upload_file',        color: '#9334e6', category: 'import' },

  // ── Sistema (backup / restore / mantenimiento — solo dueño del sistema) ──
  'system.backup_create':    { label: 'generó un backup',           icon: 'cloud_download', color: '#137333', category: 'system' },
  'system.restore':          { label: 'restauró un backup',         icon: 'restore',        color: '#ea4335', category: 'system' },
  // Backup empujado por FTP a otra máquina. Se registra aunque la transferencia después
  // falle: el hecho auditable es que una copia completa de la base SALIÓ del servidor
  // hacia un destino externo, y eso pasa desde el primer byte.
  'system.backup_ftp':        { label: 'envió un backup por FTP',     icon: 'cloud_upload',   color: '#1a73e8', category: 'system' },
  'system.backup_ftp_config': { label: 'cambió el destino FTP de backups', icon: 'settings_ethernet', color: '#ea8600', category: 'system' },
  'system.maintenance_on':   { label: 'activó modo mantenimiento',  icon: 'engineering',    color: '#ea8600', category: 'system' },
  'system.maintenance_off':  { label: 'desactivó modo mantenimiento', icon: 'engineering',  color: '#137333', category: 'system' },
  // Ventana de mantenimiento: se pide y el sistema espera a que la plataforma se vacíe.
  // Cuando finalmente se activa (sola o por vencimiento del tope) el evento que queda es
  // 'system.maintenance_on' con meta.automatico — así el filtro por "mantenimiento
  // activado" encuentra los tres orígenes (manual, restore y automático) juntos.
  'system.maintenance_scheduled': { label: 'programó un mantenimiento en espera', icon: 'schedule',    color: '#ea8600', category: 'system' },
  'system.maintenance_cancelled': { label: 'canceló el mantenimiento en espera',  icon: 'event_busy',  color: '#5f6368', category: 'system' },
  // Arreglos directos a la base desde /superadmin/otros (ver services/dbFixes.js)
  'system.db_fix':           { label: 'aplicó un arreglo a la base', icon: 'healing',       color: '#9334e6', category: 'system' },
  // Anotaciones de la secretaria sobre el día de un docente
  // (specs/secretaria-docentes-del-dia.spec.md, RN-12). El texto NO va en la meta: solo la
  // fecha y el largo. La auditoría la lee más gente que la nota.
  'secretaria.nota_guardar': { label: 'anotó sobre el día de',       icon: 'edit_note',     color: '#1a73e8', category: 'secretaria' },
  'secretaria.nota_borrar':  { label: 'borró la anotación del día de', icon: 'delete',      color: '#5f6368', category: 'secretaria' },
  // Horario de clases de una materia (specs/secretaria-puntualidad.spec.md).
  'course.horario_clases':   { label: 'cargó el horario de clases de', icon: 'calendar_view_week', color: '#1a73e8', category: 'secretaria' },
  // Horario oficial importado para comparar (specs/secretaria-horario-oficial.spec.md). Solo la
  // cantidad de cursos y renglones en la meta: los nombres de los docentes no van a la auditoría.
  // Jefe de Taller (specs/jefe-de-taller.spec.md).
  'taller.materias': { label: 'cambió las materias de taller', icon: 'construction', color: '#795548', category: 'taller' },
  'taller.nota_guardar':     { label: 'anotó sobre el día de un MEP',      icon: 'edit_note',  color: '#795548', category: 'taller' },
  'taller.nota_borrar':      { label: 'borró la nota del día de un MEP',   icon: 'edit_off',   color: '#795548', category: 'taller' },
  'taller.grupos':           { label: 'armó los grupos de taller',         icon: 'groups',     color: '#795548', category: 'taller' },
  'taller.rotacion_crear':   { label: 'creó una rotación de talleres',     icon: 'autorenew',  color: '#795548', category: 'taller' },
  'taller.rotacion_editar':  { label: 'cambió una rotación de talleres',   icon: 'autorenew',  color: '#795548', category: 'taller' },
  'taller.rotacion_borrar':  { label: 'borró una rotación de talleres',    icon: 'delete',     color: '#795548', category: 'taller' },
  'secretaria.oficial_importar': { label: 'importó el horario oficial', icon: 'fact_check', color: '#1a73e8', category: 'secretaria' },
  // Pasar el horario oficial a las materias (specs/libro-de-temas.spec.md, sección 7).
  'secretaria.horario_pasar':          { label: 'pasó el horario oficial a',          icon: 'move_down', color: '#1a73e8', category: 'secretaria' },
  'secretaria.horario_pasar_deshacer': { label: 'deshizo el pase de horario de',      icon: 'undo',      color: '#b45309', category: 'secretaria' },
  // Libro de temas (specs/libro-de-temas.spec.md).
  'libro.visar':     { label: 'visó el libro de temas de',      icon: 'verified',     color: '#137333', category: 'course' },
  'libro.reabrir':   { label: 'reabrió el libro de temas de',   icon: 'lock_open',    color: '#b45309', category: 'course' },
  // Presentismo (specs/presentismo.spec.md).
  'presentismo.marcar':     { label: 'marcó la presencia de',        icon: 'how_to_reg',   color: '#188038', category: 'secretaria' },
  'presentismo.ausente':    { label: 'confirmó ausente a',           icon: 'person_off',   color: '#b3261e', category: 'secretaria' },
  'presentismo.licencia':   { label: 'cargó una licencia de',        icon: 'event_busy',   color: '#8430ce', category: 'secretaria' },
  'presentismo.licencia_anular': { label: 'anuló una licencia de',   icon: 'event_available', color: '#b45309', category: 'secretaria' },
  'presentismo.suplencia':  { label: 'asignó una suplencia a',       icon: 'swap_horiz',   color: '#1a73e8', category: 'secretaria' },
  'presentismo.suplencia_cambiar': { label: 'cambió la suplencia de', icon: 'swap_horiz',  color: '#b45309', category: 'secretaria' },
  'presentismo.horario':    { label: 'cargó el horario laboral de',  icon: 'schedule',     color: '#1a73e8', category: 'secretaria' },
  'presentismo.virtual':    { label: 'asignó trabajo virtual a',     icon: 'laptop_chromebook', color: '#1a73e8', category: 'secretaria' },
  // Ideas con IA (specs/ideas-con-ia.spec.md).
  'ideas.topes':      { label: 'cambió los topes de Ideas con IA',        icon: 'tune',         color: '#1a73e8', category: 'system' },
  'ideas.procesar':   { label: 'mandó a leer los archivos ya subidos',    icon: 'description',  color: '#1a73e8', category: 'system' },
  'ideas.curricular': { label: 'subió un diseño curricular',              icon: 'menu_book',    color: '#1a73e8', category: 'system' },
  // Cuadernillos (specs/cuadernillo-ia.spec.md).
  'ideas.cuadernillo.importar': { label: 'importó un cuadernillo a la biblioteca', icon: 'auto_stories', color: '#1a73e8', category: 'system' },
  'ideas.cuadernillo.borrar':   { label: 'borró un cuadernillo de la biblioteca',  icon: 'delete',       color: '#c5221f', category: 'system' },
  'ideas.plan.sectores':        { label: 'eligió los sectores del plan de cuadernillos', icon: 'checklist', color: '#1a73e8', category: 'system' },
  // Armador IA (specs/armador-ia.spec.md).
  'armador.conexion':           { label: 'guardó una conexión del Armador IA',     icon: 'key',          color: '#1a73e8', category: 'system' },
  'armador.conexion.borrar':    { label: 'borró una conexión del Armador IA',      icon: 'key_off',      color: '#c5221f', category: 'system' },
  'armador.tarea':              { label: 'guardó una tarea del Armador IA',        icon: 'task_alt',     color: '#1a73e8', category: 'system' },
  'armador.fuentes':            { label: 'subió archivos de trabajo al Armador IA', icon: 'upload_file', color: '#1a73e8', category: 'system' },
  'armador.trabajo':            { label: 'lanzó un trabajo del Armador IA',        icon: 'play_circle',  color: '#1a73e8', category: 'system' },
  'armador.material':           { label: 'procesó el material de un profe como libro', icon: 'content_cut', color: '#1a73e8', category: 'system' },
  'armador.libroMateria':       { label: 'asignó un libro a una materia',           icon: 'menu_book',    color: '#1a73e8', category: 'system' },
  'armador.notaQuitada':        { label: 'quitó una nota de actualidad',            icon: 'newspaper',    color: '#1a73e8', category: 'system' },
  'armador.recomendados':       { label: 'aplicó los modelos recomendados de OpenCode Go', icon: 'auto_awesome', color: '#1a73e8', category: 'system' },
  'armador.sitio':              { label: 'cambió los sitios de confianza',          icon: 'public',       color: '#1a73e8', category: 'system' },
  'armador.piloto':             { label: 'cambió el piloto automático del Armador IA', icon: 'smart_toy', color: '#1a73e8', category: 'system' },
  'armador.temario':            { label: 'corrigió el temario del DCP de una materia', icon: 'checklist', color: '#1a73e8', category: 'system' },
  'armador.banco.comprimir':    { label: 'recomprimió el banco de imágenes',       icon: 'compress',     color: '#1a73e8', category: 'system' },
  'armador.temario.sacar':      { label: 'mandó a sacar temarios del DCP',          icon: 'checklist',    color: '#1a73e8', category: 'system' },
  'armador.cuadernillo.estado': { label: 'cambió el estado de un cuadernillo de la biblioteca', icon: 'library_add_check', color: '#1a73e8', category: 'system' },
  // Inglés con IA (specs/ingles-ia-voz.spec.md).
  'ingles.unidad':              { label: 'cambió una unidad de Inglés',            icon: 'translate',    color: '#1a73e8', category: 'content' },
  'ingles.ajustes':             { label: 'cambió los ajustes de Inglés de una materia', icon: 'tune',     color: '#1a73e8', category: 'content' },
  'ingles.materia':             { label: 'marcó si una materia es de Inglés',      icon: 'translate',    color: '#1a73e8', category: 'content' },
  // Reloj de control de personal (specs/control-personal-zkteco.spec.md).
  'reloj.registrar':            { label: 'registró un reloj de control de personal', icon: 'fingerprint', color: '#1a73e8', category: 'secretaria' },
  'reloj.clave':                { label: 'generó una clave nueva para el programa del reloj', icon: 'key',  color: '#1a73e8', category: 'secretaria' },
  'reloj.quitar':               { label: 'quitó un reloj de control de personal', icon: 'fingerprint',    color: '#c5221f', category: 'secretaria' },
  'reloj.vincular':             { label: 'vinculó un número del reloj con una persona', icon: 'link',      color: '#1a73e8', category: 'secretaria' },
  // Base de conocimiento (specs/base-conocimiento.spec.md).
  'base.ajustes':               { label: 'cambió los ajustes de la base de conocimiento', icon: 'tune',     color: '#1a73e8', category: 'system' },
  'base.libro':                 { label: 'sumó un libro a la base de una escuela', icon: 'menu_book',    color: '#1a73e8', category: 'system' },
  'base.procesar':              { label: 'mandó a indexar lo ya subido',           icon: 'sync',         color: '#1a73e8', category: 'system' },
  'base.cache.vaciar':          { label: 'vació las respuestas guardadas de la IA', icon: 'delete_sweep', color: '#c5221f', category: 'system' },
  'libro.calendario':{ label: 'cambió el calendario escolar',   icon: 'calendar_month', color: '#1a73e8', category: 'secretaria' },
};

const CATEGORIES = {
  activity:     'Actividades',
  submission:   'Entregas',
  announcement: 'Novedades',
  course:       'Cursos',
  division:     'Divisiones',
  section:      'Secciones',
  recurso:      'Recursos y reservas',
  user:         'Usuarios',
  subject:      'Materias',
  school:       'Escuelas',
  suggestion:   'Sugerencias',
  message:      'Mensajes',
  soe:          'Orientación Escolar',
  secretaria:   'Secretaría',
  taller:       'Taller',
  import:       'Importación',
  system:       'Sistema',
  auth:         'Sesiones',
};

module.exports = { ACTIONS, CATEGORIES };
