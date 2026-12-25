import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The plugin's admin panel strings in Spanish, key for key with `en.ts`. */
export const esTranslations: PluginDefaultTranslationsObject = {
  profile: {
    birthdateDescription:
      'Opcional; una vez indicada, la fecha completa: año, mes y día. Un registro antiguo puede tener solo una parte, que el personal puede corregir o borrar aquí. Se guarda cifrada: aquí no se puede buscar, ordenar ni filtrar, y una copia de seguridad de la base de datos no la expone. Un administrador aún puede leerla.',
    'contact.addressOnePrimary': 'Solo una dirección puede ser la principal',
    'contact.addressPrimary': 'Principal',
    'contact.addressPrimaryDescription':
      'Se usa para los envíos postales y las cartas fiscales.',
    'contact.labelTaken': 'La etiqueta debe ser única',
    'contact.phoneOnePrimary': 'Solo un número puede ser el principal',
    'contact.phonePrimary': 'Principal',
    'contact.phonePrimaryDescription':
      'El que se usa cuando solo se puede mostrar un número.',
    'contact.phonePrimaryNeedsVerified':
      'Solo un número verificado puede ser el principal',
    'contact.smsConsent': 'Consentimiento para mensajes de texto',
    'contact.smsConsentAgreed': 'Aceptado',
    'contact.smsConsentAgreedAt': 'Aceptado el',
    'contact.smsConsentDescription':
      'Solo el miembro puede dar o retirar este consentimiento. Registra la hora y el texto del consentimiento en el idioma del miembro. Si el número cambia, el consentimiento se borra.',
    'contact.smsConsentLanguage': 'Idioma',
    'contact.smsConsentWords': 'Texto mostrado',
    'contact.verificationRequestedAtDescription':
      'Cuándo se pidió un código por última vez: el tiempo de espera entre solicitudes se basa en esto.',
    'contact.verifiedDescription':
      'Comprobado con un código de un solo uso enviado a este número. Lo establece el sistema; el personal puede marcarlo a mano para un número verificado por otra vía.',
    deathDateDescription:
      'La fecha en que falleció la persona, si se conoce, según la comunique el personal o la familia. Distinta de memorializedAt (cuando el personal ejecutó la acción de cuenta conmemorativa, arriba), que puede ser días o semanas después.',
    deletionRequestedAtDescription:
      'Se establece cuando el titular de la cuenta solicita cerrarla por sí mismo, y se borra al cancelar o al confirmar. Es solo un indicador visible para el personal: la capacidad real está en deletionTokenHash.',
    documentCategoryDescription:
      '“Recibo fiscal” lo establece automáticamente la tarea de la carta anual, o el personal al incorporar una carta histórica escaneada. Todo lo demás queda como “General”.',
    documentCategoryGeneral: 'General',
    documentCategoryTaxReceipt: 'Recibo fiscal',
    documentContextDescription:
      'Contexto opcional que se muestra junto al enlace de descarga.',
    documentDescription:
      'Archivos para que UN miembro concreto los descargue desde su cuenta: un recibo fiscal, un acuerdo firmado. No para nada que deba ser público; para eso, use Media.',
    documentOwnerDescription:
      'El miembro que puede ver y descargar este archivo.',
    documentTitleDescription:
      'Se muestra al miembro como nombre de la descarga: “Recibo de donaciones 2025”, no el nombre de archivo original.',
    documentUploadedByDescription:
      'Se toma automáticamente del miembro del personal con la sesión iniciada.',
    emailAddressDescription:
      'Una dirección que tiene el perfil, única en todos los perfiles. Los miembros cambian sus direcciones en la página de su cuenta.',
    emailOnePrimary: 'Solo una dirección de correo puede ser la principal.',
    emailIsPrimaryDescription:
      'Refleja el correo de inicio de sesión de este perfil. Exactamente una fila es verdadera.',
    emailIsPrivateRelay: 'Privada con Apple',
    emailLinkedAccountIdDescription:
      'La fila `account` de Better Auth (su propio id, no el accountId del proveedor) que verificó por última vez esta dirección: qué correo pertenece a qué cuenta conectada cuando varias comparten un proveedor. Se borra junto con `provider` al desconectar.',
    emailProviderApple: 'Apple',
    emailProviderDescription:
      'Qué proveedor OAuth verificó por última vez esta dirección, si alguno; determina la insignia “Conectada a X”. Solo la establece el sistema.',
    emailProviderGoogle: 'Google',
    emailsDescription:
      'Todas las direcciones verificadas de este perfil. Exactamente una es la principal y refleja el correo de inicio de sesión de arriba. Las gestiona el sistema: los miembros las cambian desde la página de su cuenta, nunca aquí.',
    emailVerifiedDescription:
      'La establece Better Auth cuando se confirma la dirección, o el proveedor en el inicio de sesión social.',
    erasedAtDescription:
      'Lo establece POST /api/users/:id/erase. Su presencia significa que los campos personales de esta fila se han borrado y que la fila queda solo como marcador.',
    gender: 'Género',
    genderDescription:
      'Como esta persona lo indica. Opcional; se usa cuando una reserva incluye alojamiento.',
    group: 'Personas',
    imageDescription:
      'URL del avatar facilitada por el proveedor social. No es un archivo subido a Payload.',
    imageRefused:
      'Un avatar debe ser una foto de perfil de Google o un archivo de imagen.',
    journalCreatedByDescription:
      'Quién lo hizo: la cuenta con la sesión iniciada cuando se registró. Vacío para un cambio hecho desde una consola o un webhook, o mediante un enlace enviado por correo electrónico.',
    journalDescription:
      'Solo se pueden añadir entradas. Nadie puede editarlas ni eliminarlas: corrija un error con una segunda entrada.',
    journalDetailDescription:
      'Qué pasó y por qué: cómo llegó la solicitud, cómo se comprobó la identidad, quién la autorizó. Son datos personales, que se revelan en una solicitud de acceso del interesado, y se borran con la supresión mientras la entrada en sí se conserva.',
    journalDetailErasedDescription:
      'Se establece cuando se suprimieron los datos del interesado y se borró el texto libre de esta entrada. El evento y su fecha se conservan a propósito.',
    journalEventAgeRefused:
      'Fecha de nacimiento rechazada por ser menor que la edad mínima',
    journalEventAgeRestricted: 'Marcado por debajo del umbral de edad',
    journalEventAgeRestrictionLifted: 'Restricción por edad levantada',
    journalEventClosed: 'Cuenta cerrada',
    journalEventClosureRequested: 'Cierre solicitado',
    journalEventDescription:
      'Un vocabulario fijo en lugar de texto libre, para que el historial se pueda filtrar y un evento signifique lo mismo en toda la instalación. El personal solo puede añadir «Otro»; el sistema escribe todos los demás eventos.',
    journalEventEmailAdded: 'Dirección de correo electrónico añadida',
    journalEventEmailChanged: 'Dirección de correo electrónico cambiada',
    journalEventErased: 'Datos suprimidos',
    journalEventErasureRequested: 'Supresión solicitada (art. 17)',
    journalEventErasureWarned: 'Aviso de supresión enviado',
    journalEventTwoFactorReset: 'Verificación en dos pasos restablecida',
    twoFactorResetAtDescription:
      'Cuándo se inició el restablecimiento de una aplicación de autenticación perdida. Se elimina 7 días después, salvo que el miembro inicie sesión con ella o lo cancele. Vacía este campo para cancelar el restablecimiento.',
    journalEventMemorialized: 'Convertida en cuenta conmemorativa',
    journalEventOther: 'Otro',
    journalEventPhoneChanged: 'Número de teléfono principal cambiado',
    journalEventPhoneVerified: 'Número de teléfono verificado',
    journalEventRecordsReassigned: 'Registros reasignados a otro perfil',
    journalEventRelationshipChanged: 'Relación añadida o eliminada',
    journalEventRestored: 'Cuenta restaurada',
    journalEventRolesChanged: 'Roles cambiados',
    journalEventSarAnswered: 'Solicitud de acceso del interesado respondida',
    journalEventSmsConsentEnded:
      'Consentimiento finalizado para mensajes de texto',
    journalEventSmsConsentGiven:
      'Consentimiento otorgado para mensajes de texto',
    journalEventTermsAccepted: 'Condiciones aceptadas',
    journalEventTiersChanged: 'Niveles cambiados',
    journalUserDescription: 'La cuenta a la que se refiere esta entrada.',
    localeResetFromDescription:
      'Se establece automáticamente cuando un inicio de sesión encuentra que el idioma preferido de esta cuenta ya no está disponible; registra el idioma ANTERIOR, para el aviso único en la página de la cuenta. Se borra cuando se descarta ese aviso.',
    memorializedAtDescription:
      'Se establece mediante POST /api/users/:id/memorialize. Bloquea el inicio de sesión y detiene los envíos, conservando intactos la cuenta y su historial. Registre quién gestiona ahora sus asuntos como una relación “Gestiona los asuntos de” en la cuenta de ESA persona; nunca con credenciales compartidas.',
    mergeDescription:
      'El registro de un intento de fusionar dos cuentas: la cuenta que se conserva, la cuenta que se absorbe y el estado del intento.',
    mergeLoserConfirmedAtDescription:
      'Cuándo se pulsó el enlace de la cuenta absorbida.',
    mergeLoserDescription:
      'La cuenta que se absorbe y luego se elimina definitivamente. Se vacía automáticamente cuando se produce esa eliminación.',
    mergeLoserEmailSnapshotDescription:
      'La dirección principal de la cuenta absorbida en el momento de la solicitud.',
    mergeMemberStartedDescription:
      'Iniciada por el miembro desde su cuenta, que se conserva. Se ejecuta cuando el miembro confirma la fusión desde las dos cuentas, sin un paso del personal.',
    mergeNoteDescription:
      'Contexto opcional del personal registrado al hacer la solicitud (cómo se detectó el duplicado, etc.). Texto libre: se revela en una solicitud de acceso del interesado.',
    mergeRequestedByDescription:
      'El miembro del personal que inició esta solicitud de fusión.',
    mergeStatusCancelled: 'Cancelada',
    mergeStatusCompleted: 'Completada',
    mergeStatusConfirmed: 'Confirmada, lista para ejecutar',
    mergeStatusExpired: 'Caducada',
    mergeStatusPending: 'Pendiente de confirmación',
    mergeSurvivorConfirmedAtDescription:
      'Cuándo se pulsó el enlace de la cuenta que se conserva.',
    mergeSurvivorDescription: 'La cuenta que permanece tras la fusión.',
    mergeSurvivorEmailSnapshotDescription:
      'La dirección principal de la cuenta que se conserva, en el momento de la solicitud. Se guarda incluso después de rellenar `survivor`, para que el registro siga siendo legible si esa cuenta se elimina más tarde o cambia de dirección.',
    minorRestrictedAtDescription:
      'Se establece automáticamente cuando una fecha de nacimiento sitúa a esta persona por debajo del umbral de edad de la instalación: se retira el consentimiento de marketing y se marca la cuenta. NO bloquea el inicio de sesión. Se borra una vez al día cuando la persona alcanza el umbral de edad, con una entrada en el historial.',
    nameDescription:
      'El nombre que se muestra para esta persona. Se compone de las partes del nombre hasta que la persona define el suyo en la página de su cuenta. Better Auth exige este campo y lo escribe directamente en el registro social, por eso se guarda en lugar de ser virtual.',
    noteAuthorDescription:
      'Se toma automáticamente del miembro del personal con la sesión iniciada.',
    noteBodyDescription:
      'Escríbala como si la persona fuera a leerla: por defecto puede hacerlo, e incluso oculta se revela en una solicitud de acceso del interesado. Objetiva y concreta; sin juicios sobre el carácter.',
    noteDescription:
      'Observaciones del personal. Por defecto, la persona puede verlas: escríbalas como si fuera a leerlas, porque puede.',
    noteUserDescription: 'La persona a la que se refiere esta nota.',
    noteVisibleToSubjectDescription:
      'Activado por defecto, a propósito. Desmárquelo SOLO para un registro que deba conservarse y no deba mostrarse; la protección de personas vulnerables es el caso claro. Ocultarlo no lo exime de una solicitud de acceso del interesado.',
    pendingLinkAddressDescription: 'La dirección pendiente de verificación.',
    pendingLinkOwnerDescription: 'El perfil que pidió añadir esta dirección.',
    pendingLinkTokenDescription:
      'De un solo uso: la fila se elimina al canjearlo.',
    phoneNumberDescription:
      'Derivado: el número principal verificado de la lista de teléfonos de abajo. Es adonde llegan los códigos por SMS.',
    phoneNumberVerifiedDescription: 'Derivado junto con phoneNumber.',
    'pronounOptions.he-him': 'él',
    'pronounOptions.she-her': 'ella',
    'pronounOptions.they-them': 'elle',
    pronouns: 'Pronombres',
    pronounsDescription: 'Como esta persona se describe a sí misma.',
    relationship: 'Relación',
    relationshipInvitation: 'Invitación de relación',
    relationshipInvitations: 'Invitaciones de relación',
    relationshipInvitationsDescription:
      'Invitaciones que esta persona envió para registrar una relación, a la espera de ser aceptadas. La dirección es a la que se envió la invitación; se elimina cuando la invitación se acepta, se rechaza o caduca.',
    relationshipNoteDescription:
      'Contexto opcional. Son datos personales de ambas personas, que se revelan a cualquiera de ellas en una solicitud de acceso del interesado: sea objetivo.',
    relationships: 'Relaciones',
    relationshipsDescription:
      'Cada persona ve sus propias filas de cónyuge, padre o madre, hijo o hija, hermano o hermana y otro familiar, y puede terminar una; nunca la nota ni los demás tipos. NO conceden nada: ni vista compartida, ni inicio de sesión, y sobre todo ninguna herencia de roles.',
    relationshipTypeAffairsHandledBy: 'Asuntos gestionados por',
    relationshipTypeChildren: 'Hijo o hija',
    relationshipTypeColleague: 'Colega',
    relationshipTypeHandlesAffairs: 'Gestiona los asuntos de',
    relationshipTypeKnows: 'Amistad / conocido',
    relationshipTypeParent: 'Padre o madre',
    relationshipTypeRelatedTo: 'Otro familiar',
    relationshipTypeSibling: 'Hermano o hermana',
    relationshipTypeSpouse: 'Cónyuge o pareja',
    tiers: 'Niveles',
    tiersDescription:
      'La posición de la persona en la organización, visible para ella en su página de cuenta y para el personal, nunca para el público. Un nivel incluye los niveles superiores; para quitar uno de ellos, quite primero el nivel inferior.',
    termsAcceptedAtDescription:
      'Cuándo las aceptó. Se establece automáticamente.',
    termsAcceptedLocaleDescription:
      'El idioma de la página en la que se aceptaron las condiciones. Se establece automáticamente.',
    termsAcceptedMinimumAgeDescription:
      'La edad mínima que la persona declaró tener al aceptar. Se establece automáticamente.',
    termsAcceptedVersionDescription:
      'Versión del documento de Condiciones que aceptó este usuario. Se establece al registrarse; no se edita a mano.',
    termsAcceptedVersionIdDescription:
      'El id de la versión publicada del texto de las Condiciones que se aceptó. Se establece automáticamente.',
    twoFactorOtpChannelDescription:
      'Adónde se envían los códigos de un solo uso del segundo factor. El SMS es más débil que una aplicación de autenticación (duplicado de SIM); se ofrece para que un miembro sin aplicación de autenticación tenga igualmente un segundo factor.',
    twoFactorOtpChannelSms: 'Mensaje de texto (SMS) al teléfono principal',
    'users.deviceTimezoneDescription':
      'La zona horaria que su dispositivo indicó por última vez, que usan los correos mientras la suya no esté definida (detección automática). La escribe el sitio, no se edita a mano.',
    'users.joinUnfinished': 'Registro sin terminar',
    'users.preferences': 'Preferencias',
    'users.publicIdDescription':
      'Referencia externa derivada por el sistema. No se garantiza que sea única. Nunca es editable.',
    'users.timezoneDescription':
      'Identificador de zona horaria IANA, p. ej., “Asia/Tokyo”. Sin definir, se detecta automáticamente desde el navegador. Se usa para mostrar fechas y horas.',
    'panel.merge.cancel': 'Cancelar esta solicitud',
    'panel.merge.cancelled':
      'Cancelada. Vuelva a cargar esta página para ver el nuevo estado.',
    'panel.merge.cancelling': 'Cancelando…',
    'panel.merge.couldNotCancel':
      'No se pudo cancelar esta solicitud. Inténtelo de nuevo.',
    'panel.merge.couldNotStart': 'No se pudo iniciar la fusión.',
    'panel.merge.discarded': 'Descartado: {{items}}.',
    'panel.merge.emailsSent':
      'Correos de confirmación enviados a ambas direcciones. No se fusiona nada hasta que el miembro confirme la fusión desde las dos cuentas; vea la nueva fila en User Merge Requests.',
    'panel.merge.emailsFailed':
      'Se creó la solicitud de fusión, pero el correo de confirmación no se pudo enviar a: {{sides}}. Revise los registros de correo antes de esperar un clic.',
    'panel.merge.execute': 'Ejecutar la fusión',
    'panel.merge.executeDescription':
      'El miembro confirmó la fusión desde las dos cuentas por correo electrónico. Esto es irreversible: la cuenta absorbida se elimina definitivamente al ejecutarse. Escriba la dirección de correo ACTUAL de cada cuenta (no necesariamente la que tenía cuando se creó esta solicitud) para confirmar que se refiere a estas dos cuentas, ahora mismo.',
    'panel.merge.executeHeading': 'Ejecutar esta fusión',
    'panel.merge.failed': 'La fusión falló. Inténtelo de nuevo.',
    'panel.merge.inProgress':
      'Una de estas cuentas ya tiene una solicitud de fusión en curso.',
    'panel.merge.loserEmailPlaceholder': 'Correo actual de la cuenta absorbida',
    'panel.merge.loserLabel': 'Correo de la cuenta duplicada',
    'panel.merge.loserPlaceholder': 'duplicate-account@example.com',
    'panel.merge.merged': 'Fusionadas. La cuenta absorbida ya no existe.',
    'panel.merge.merging': 'Fusionando…',
    'panel.merge.noteLabel': 'Nota (opcional)',
    'panel.merge.notePlaceholder':
      'Nota opcional: cómo se detectó el duplicado, etc.',
    'panel.merge.reload':
      'Vuelva a cargar esta página: la solicitud ya está completada.',
    'panel.merge.repointed': 'Reasignado: {{items}}.',
    'panel.merge.start': 'Iniciar la fusión',
    'panel.merge.startDescription':
      'Esta cuenta se conserva. Introduzca el correo de la OTRA cuenta (la duplicada): no se fusiona nada hasta que el miembro confirme la fusión desde las dos cuentas por correo electrónico y un miembro del personal la ejecute después.',
    'panel.merge.startHeading': 'Fusionar una cuenta duplicada con esta',
    'panel.merge.starting': 'Iniciando…',
    'panel.merge.survivorEmailPlaceholder':
      'Correo actual de la cuenta que se conserva',
    'panel.verification.alreadyVerified':
      'Esta dirección se acaba de verificar; no se ha enviado nada.',
    'panel.verification.couldNotSend': 'No se pudo enviar. Inténtelo de nuevo.',
    'panel.verification.resend': 'Reenviar el correo de verificación',
    'panel.verification.sending': 'Enviando…',
    'panel.verification.sent': 'Enviado',
    'panel.verification.sentNote':
      'Enviado. Puede tardar unos minutos en llegar.',
  },
}

/** Spanish as one of Payload's languages, for the map in `../index.ts`. */
export const es: PluginLanguage = {
  dateFNSKey: 'es',
  translations: esTranslations,
}
