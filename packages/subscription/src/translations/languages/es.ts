import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The plugin's admin panel strings in Spanish, key for key with `en.ts`. */
export const esTranslations: PluginDefaultTranslationsObject = {
  subscription: {
    group: 'Boletín',
    'issues.collectionDescription':
      'Qué se envió, a quién y cuándo. Se crea cuando un documento se publica por primera vez, cuando el personal lo vuelve a enviar, con un resumen o con un recordatorio; nunca a mano.',
    'issues.contentDescription':
      'El mensaje por idioma, tal como se envió. Se toma cuando empieza la tarea; los cambios posteriores en el original no modifican nada aquí.',
    'issues.createdByDescription': 'Quién lo publicó o lo envió.',
    'issues.exceptDescription':
      'Las cuentas y las direcciones de correo electrónico que este envío deja fuera.',
    'issues.failedCountDescription':
      'Destinatarios que el proveedor rechazó directamente.',
    'issues.itemsDescription': 'Los documentos que reunió un resumen.',
    'issues.kindDigest': 'Resumen',
    'issues.kindPublish': 'Primera publicación',
    'issues.kindReminder': 'Recordatorio',
    'issues.kindResend': 'Reenvío',
    'issues.lastErrorDescription':
      'Por qué se detuvo el último intento. Se conserva tras una reanudación correcta.',
    'issues.lastRecipientIdDescription':
      'El id del último destinatario intentado. Borrarlo reinicia la edición desde el principio y vuelve a enviar el correo a todos.',
    'issues.noPostalAddress':
      'La organización no tiene una dirección postal, así que este correo no muestra ninguna. Las leyes contra el correo no deseado piden que cada envío muestre una.',
    'issues.reasonDescription':
      'Por qué se volvió a enviar, según lo indicó el miembro del personal.',
    'issues.recipientCountDescription':
      'Contados al empezar el envío: quienes estaban suscritos cuando se creó la edición, menos aquellos a quienes no puede escribir.',
    'issues.sendAtDescription':
      'Cuándo puede empezar la tarea. Hasta entonces, la edición se puede cancelar desde el documento.',
    'issues.sentAtDescription': 'Cuándo terminó el envío.',
    'issues.sentCountDescription': 'Destinatarios intentados hasta ahora.',
    'issues.sourceDescription':
      'El documento del que esta edición es una copia.',
    'issues.statusDescription':
      'Lo establece la tarea de envío. Una edición atascada en `sending` significa que la tarea se detuvo; la siguiente ejecución la reanuda desde el cursor.',
    'issues.statusFailed': 'Fallida',
    'issues.statusScheduled': 'Programada',
    'issues.statusSending': 'Enviando',
    'issues.statusSent': 'Enviada',
    'issues.tagsDescription':
      'A qué suscriptores llegó: personas con una suscripción confirmada a cualquiera de estas etiquetas, menos las excluidas.',
    'issues.titleDescription':
      'El asunto en el idioma predeterminado del sitio, cuando se creó la edición.',
    'status.cancelled': 'Cancelado. No se enviará nada.',
    'status.counting': 'Enviando: contando a quién va…',
    'status.couldNotCancel': 'No se pudo cancelar.',
    'status.couldNotLookUp': 'No se pudieron consultar los destinatarios.',
    'status.couldNotResume': 'No se pudo reanudar.',
    'status.couldNotSendAgain': 'No se pudo volver a enviar.',
    'status.failedAfter': 'Falló tras {{sent}} de {{recipients}}',
    'status.heading': 'Boletín',
    'status.keepAsIs': 'Dejarlo como está',
    'status.loading': 'Cargando…',
    'status.mailsAt': 'Se envía el {{when}}{{again}}.',
    'status.mailsNever': 'Publicarlo no envía correo a nadie.',
    'status.mailsOnce':
      'Se envía una vez, a los suscriptores de sus etiquetas, cuando se publica por primera vez.',
    'status.nobodySubscribed':
      'Ahora mismo nadie está suscrito a sus etiquetas.',
    'status.nothingSent': 'No se ha enviado nada.',
    'status.reasonPlaceholder': 'Por qué se vuelve a enviar (queda registrado)',
    'status.resume': 'Reanudar',
    'status.resumed': 'Reanudado. Sigue con quienes aún no lo habían recibido.',
    'status.scheduled':
      'Programado. Se envía el {{when}} salvo que se cancele antes.',
    'status.sendAgain': 'Volver a enviar',
    'status.sendAgainAsk': 'Volver a enviar…',
    'status.sendAgainTo':
      '¿Volver a enviar a {{count}} suscriptores? Se envía cuando termina el plazo para cancelar.',
    'status.sendAgainToUpTo':
      '¿Volver a enviar a un máximo de {{count}} suscriptores? Se envía cuando termina el plazo para cancelar.',
    'status.sendAgainToOne':
      '¿Volver a enviar a 1 suscriptor? Se envía cuando termina el plazo para cancelar.',
    'status.sending': 'Enviando: {{sent}} de {{recipients}}',
    'status.sent': 'Enviado el {{when}} a {{sent}} de {{recipients}}',
    'status.sentAgain': ' (reenvío)',
    'status.sentAgainReason': ', reenviado: {{reason}}',
    'status.closePreview': 'Cerrar la vista previa',
    'status.couldNotTest': 'No se pudo preparar el correo de prueba.',
    'status.previewMail': 'Ver la vista previa del correo',
    'status.sendTest': 'Enviarme una prueba',
    'status.testSent': 'Prueba enviada a su dirección de correo.',
    'sources.firstPublishedAtDescription':
      'Cuándo se publicó por primera vez. El envío se hace una sola vez, en ese momento.',
    'sources.sendOnPublish':
      'Enviar a los suscriptores en la primera publicación',
    'sources.sendOnPublishDescription':
      'Se envía una vez, a los suscriptores de las etiquetas de este documento, cuando se publica por primera vez. Los cambios posteriores modifican la página y nada en ningún buzón.',
    'sources.visibilityBoth': 'En el sitio y por correo electrónico',
    'sources.visibilityDescription':
      'Solo por correo electrónico lo convierte en un anuncio: se envía al publicarse y no tiene página en el sitio.',
    'sources.visibilityEmail': 'Solo por correo electrónico',
    'sources.visibilityWeb': 'Solo en el sitio',
    'suppressions.collectionDescription':
      'Lista de exclusión de envíos. Sobrevive a propósito a la eliminación de la cuenta. Eliminar una fila aquí vuelve a permitir los envíos.',
    'suppressions.emailDescription':
      'El código que la escribe la pasa a minúsculas, para que una dirección no se pueda excluir dos veces por las mayúsculas y una búsqueda no pase por alto una exclusión existente.',
    'suppressions.noteDescription':
      'Contexto opcional para el personal. Sea objetivo: son datos personales y se revelan en una solicitud de acceso del interesado.',
    'suppressions.reasonBounced': 'Rebote permanente',
    'suppressions.reasonComplained': 'Queja por spam',
    'suppressions.reasonDescription':
      'Determina el comportamiento: solo `unsubscribed` se puede anular si la persona vuelve a suscribirse. Los demás bloquean el envío por completo.',
    'suppressions.reasonErased': 'Suprimido a petición',
    'suppressions.reasonManual': 'Añadido por el personal',
    'suppressions.reasonUnsubscribed': 'Dado de baja',
    'tags.description':
      'Se muestra junto a la casilla del formulario de suscripción. Indique qué acepta recibir la persona y con qué frecuencia aproximada. No se traduce automáticamente: es aquello a lo que una persona da su consentimiento.',
    'tags.frequencyDaily': 'Resumen diario',
    'tags.frequencyDescription':
      'Un resumen reúne en un solo mensaje lo publicado bajo la etiqueta desde la última edición.',
    'tags.frequencyImmediate': 'Al momento, cuando se publica cada documento',
    'tags.frequencyWeekly': 'Resumen semanal',
    'tags.groupDescription':
      'Las personas se suscriben a etiquetas. Un documento bajo una etiqueta con suscripción envía un correo a sus suscriptores cuando se publica por primera vez.',
    'tags.subscribableDescription':
      'Se ofrece en el formulario de suscripción y en el centro de preferencias. Desmárquelo para retirar el envío: los registros de consentimiento existentes se conservan intactos y no se envía nada más.',
    'subscribers.accountDescription':
      'La cuenta cuyo miembro gestiona esta fila desde la página de la cuenta. Opcional: la mayoría de los suscriptores no tiene. Una cuenta conmemorativa o restringida, vinculada o en la misma dirección, detiene sus envíos.',
    'subscribers.collectionDescription':
      'A quién se envía correo, una fila por dirección. Suscribirse crea una fila aquí, nunca una cuenta; una fila se vincula a una cuenta cuando su miembro gestiona sus envíos desde la página de la cuenta.',
    'subscribers.emailDescription':
      'Adónde van los envíos. Se guarda en minúsculas, así que una dirección es una sola fila.',
    'subscribers.localeDescription':
      'El idioma de la página donde la persona pidió esta suscripción.',
    'subscribers.noticeVersionDescription':
      'La versión de la política de privacidad que se mostró a la persona cuando pidió esta suscripción. Vacío si no había ninguna publicada.',
    'subscribers.preferredLocaleDescription':
      'El idioma de los envíos: aquel en que la persona se suscribió o confirmó. Si está vacío, el de la cuenta vinculada.',
    'subscribers.sourceDescription':
      'De dónde vino la solicitud: formulario del pie de página, página de la cuenta, importación del personal. Forma parte del registro de consentimiento.',
    'subscribers.statusDescription':
      'Solo se puede enviar correo a `subscribed`. `pending` no ha confirmado y no recibe nada salvo la solicitud de confirmación.',
    'subscribers.statusPending': 'Pendiente de confirmación',
    'subscribers.statusSubscribed': 'Suscrito',
    'subscribers.statusUnsubscribed': 'Dado de baja',
    'subscribers.subscription': 'Suscripción',
    'subscribers.subscriptions': 'Suscripciones',
    'subscribers.subscriptionsDescription':
      'Listas de correo que esta persona ha pedido. El consentimiento es por etiqueta y lleva sus propias marcas de tiempo.',
  },
}

/** Spanish as one of Payload's languages, for the map in `../index.ts`. */
export const es: PluginLanguage = {
  dateFNSKey: 'es',
  translations: esTranslations,
}
