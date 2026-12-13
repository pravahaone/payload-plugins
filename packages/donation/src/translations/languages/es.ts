import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The plugin's admin panel strings in Spanish, key for key with `en.ts`. */
export const esTranslations: PluginDefaultTranslationsObject = {
  donation: {
    group: 'Donaciones',
    donor: 'Donante',
    'currencies.cad': 'CAD',
    'currencies.eur': 'EUR',
    'currencies.gbp': 'GBP',
    'currencies.usd': 'USD',
    'donations.amountDescription':
      'En la unidad más pequeña de la moneda: céntimos para EUR, así que €25.00 es 2500. Es la convención del procesador de pagos, de modo que la fila de una donación con tarjeta copia su importe y ningún total se suma en euros.',
    'donations.changedSinceOpened':
      'Esta donación cambió desde que la abrió. Vuelva a cargarla e inténtelo de nuevo.',
    'donations.collectionDescription':
      'Una fila por donación, nunca un total acumulado. Una donación con tarjeta llega del procesador de pagos; cualquier otra (un cheque, efectivo, una transferencia) la introduce aquí el personal, una a una.',
    'donations.coveredFeeDescription':
      'Parte del importe que el donante añadió para cubrir la comisión del procesador de pagos, en la misma unidad. Forma parte de la donación y de su recibo; se separa solo para los informes.',
    'donations.coveredFeeNotBelowAmount':
      'La comisión cubierta debe ser menor que el importe.',
    'donations.currencyDescription':
      'ISO 4217, en minúsculas, como la escribe el procesador de pagos.',
    'donations.deleteRefused':
      'Esta donación se pagó o se envió un recibo, por lo que no se puede eliminar. Corríjala o registre un reembolso.',
    'donations.donatedAtDescription':
      'La fecha en que se hizo la donación, no la fecha en que se introdujo. La carta anual cuenta por esta fecha.',
    'donations.donorDescription':
      'La cuenta a la que está vinculada la donación, si el donante tiene una. Un invitado dona sin cuenta; el correo y el nombre son el registro en ambos casos.',
    'donations.emailDescription':
      'Adonde se envían los recibos del donante. Se toma de la cuenta cuando se elige una y esto se deja vacío.',
    'donations.enteredByDescription':
      'Se toma del miembro del personal con la sesión iniciada. Vacío para una donación que registró el procesador de pagos.',
    'donations.externalReferenceDescription':
      'Lo que se tenga a mano: el id del pago en el procesador, un número de cheque, la confirmación de una transferencia.',
    'donations.methodDescription':
      'De la lista única de formas de pago de la plataforma, para que una donación leída de una exportación bancaria coincida con una escrita a mano. La forma de pago es el instrumento, nunca el procesador: una donación que cobró el procesador se registra según lo que la pagó (una tarjeta o una billetera digital sobre ella, un débito bancario, PayPal u otro) y su referencia es el id del procesador. Cualquier otra donación la registra aquí una persona.',
    'donations.processorMethodDescription':
      'Cómo nombra el procesador de pagos el instrumento (link, us_bank_account, cashapp), para una donación que cobró el procesador; su propio registro se encuentra por la referencia.',
    'donations.processorReferenceDescription':
      'El id que el procesador da al cobro que registra esta donación, fijado cuando lo cobró el procesador. Una donación por cobro, así que un aviso que el procesador entrega dos veces no registra nada dos veces.',
    'donations.givenWithDescription':
      'Con qué vino la donación, cuando llegó en otro pago: una inscripción o una estancia, cuyo precio no forma parte de ella.',
    'donations.givenWithValueDescription':
      'Lo que se estima que vale, según lo valora el módulo del que vino (el valor de una noche de un tipo de estancia), en la unidad más pequeña de la moneda. El recibo lo indica.',
    'donations.noteDescription':
      'Solo para el personal; nunca se muestra al donante.',
    'donations.nameDescription':
      'El nombre del donante, tal como lo saludan sus recibos. Se toma de la cuenta cuando se elige una y esto se deja vacío.',
    'donations.preferredLocaleDescription':
      'El idioma en que donó el donante, en el que se le escribe cuando su cuenta no indica ninguno.',
    'donations.publicIdDescription':
      'La referencia con la que se conoce una donación fuera del sistema, derivada una vez que existe la fila. No es única por sí sola y nunca se edita.',
    'donations.receiptSentDescription':
      'Si ya se envió un recibo por correo electrónico para esta donación. Se marca en una donación que registró el procesador de pagos; una donación introducida a mano queda sin enviar hasta que el personal envíe uno, así que introducir años de historial no envía ningún recibo a nadie.',
    'donations.refundedAmountDescription':
      'Parte del importe que se devolvió al donante, en la misma unidad. El procesador de pagos la fija cuando se reembolsa el pago entero, o una parte de un pago que pagó solo esta donación; introdúzcala en cualquier otro caso, como un cheque devuelto en parte. El recibo y la carta anual cuentan el importe menos esta parte.',
    'donations.statusCompleted': 'Completada',
    'donations.statusDescription':
      'Una donación introducida a mano está completada por definición; el procesador de pagos informa de un reembolso, de una disputa o de un fallo. Una donación en disputa es la que el banco del donante ha retirado: no tiene recibo y no figura en ninguna carta.',
    'donations.statusDisputed': 'En disputa',
    'donations.statusFailed': 'Fallida',
    'donations.statusRefunded': 'Reembolsada',
    'donations.timeZoneDescription':
      'Dónde se hizo la donación, como zona horaria (Europe/Madrid): el recibo y la carta anual la fechan por el día de allí. La del donante cuando donó en línea; la de la sede para una recibida en persona o introducida aquí, si se deja vacía.',
    'giving.linkHttps': 'Un enlace empieza por https://',
    'giving.platformNeedsLink':
      'Una plataforma de donaciones necesita su enlace.',
    'giving.contactDescription':
      'A quién preguntar: una dirección de correo electrónico o un teléfono.',
    'giving.introductionDescription':
      'Unas palabras propias de la organización al principio de la página de donaciones, por idioma. El único texto libre de la página: todo lo demás lo redacta el sitio.',
    'giving.kindBequest': 'Una donación en un testamento',
    'giving.kindEmployerMatching': 'Donación igualada por el empleador',
    'giving.kindGivingPlatform':
      'Una plataforma de donaciones (PayPal Giving Fund)',
    'giving.kindSecurities': 'Acciones y valores',
    'giving.linkLocationDescription':
      'La sede cuyas donaciones van a este enlace.',
    'giving.nameDescription':
      'El nombre de la plataforma: dónde figura la organización para las donaciones igualadas (Benevity), o la plataforma de donaciones (si se deja vacío, PayPal Giving Fund).',
    'giving.noteDescription': 'Un breve comentario propio, por idioma.',
    'giving.paypalByLocationDescription':
      'Cuando una sede tiene su propio botón de PayPal, una donación para esa sede se envía a él; cualquier otra donación, a la fila de PayPal de arriba.',
    'giving.paypalLink': 'Enlace de PayPal',
    'giving.processingFee':
      'Comisión de procesamiento que un donante puede cubrir',
    'giving.processingFeeDescription':
      'La página de donaciones ofrece a quien dona con tarjeta o cuenta bancaria una casilla, sin marcar, para añadir la comisión del procesador de pagos y que su donación llegue íntegra. Lo que añade forma parte de su donación y de su recibo. Introduzca sus tarifas de tarjeta tal como las muestra el panel del procesador de pagos: una tarifa para organizaciones sin ánimo de lucro una vez concedida.',
    'giving.processingFeeFixed': 'Importe fijo por cargo',
    'giving.processingFeeFixedDescription':
      'En la unidad más pequeña de la moneda: 30 para £0.30.',
    'giving.processingFeeOffered': 'Ofrecer a los donantes cubrir la comisión',
    'giving.processingFeePercent': 'Porcentaje de cada cargo',
    'giving.processingFeePercentDescription': '2.9 para 2.9 %.',
    'giving.processingFeeRecurringPercent':
      'Porcentaje adicional en una donación mensual',
    'giving.processingFeeRecurringPercentDescription':
      'Lo que el procesador de pagos cobra además en un cargo periódico: el 0.7 % de Stripe Billing.',
    'giving.paypalLinks': 'Enlaces de PayPal por sede',
    'giving.way': 'Forma de donar',
    'giving.ways': 'Otras formas de donar',
    'giving.waysDescription':
      'Formas de donar que no son formas de pago. Se muestran en la página de donaciones después de las formas de pago de arriba que se ofrecen para donaciones.',
    'location.description':
      'La sede a la que va esta donación: sus ingresos son de esa sede y su recibo lleva la entidad jurídica de esa sede. Si se deja vacía, la sede principal.',
    'receipt.byDonorAdvisedFund': 'Un fondo asesorado por donantes',
    'receipt.byGivingPlatform':
      'Una plataforma de donaciones (PayPal Giving Fund)',
    'receipt.byOrganization': 'La organización',
    'receipt.entityDescription':
      'Cuál de nuestras entidades jurídicas emite el recibo de esta donación. Si se deja vacío, la entidad jurídica de la sede de la donación. Introduzca lo que dice el libro contable: un cheque a nombre de una entidad y destinado a la labor de otra sede puede recibirlo cualquiera de las dos, según lo registre la contabilidad.',
    'receipt.nameDescription':
      'El nombre de la plataforma o del fondo, tal como lo conoce el donante. El donante lo lee junto a la donación.',
    'receipt.receiptedByDescription':
      'Quién entrega al donante el recibo fiscal. Una donación que nos llegó a través de una plataforma de donaciones o de un fondo asesorado por donantes la recibe esa entidad: aquí se agradece al donante, no recibe recibo nuestro y no figura en nuestra carta anual.',
    'recurringDonations.amountDescription':
      'Por cargo, en la unidad más pequeña de la moneda, como el importe de una donación.',
    'recurringDonations.changedSinceOpened':
      'Esta donación periódica cambió desde que la abrió. Vuelva a cargarla e inténtelo de nuevo.',
    'recurringDonations.collectionDescription':
      'Lo que el procesador de pagos sabe de una donación periódica: su estado y sus ids, escritos solo por el procesador. Cada cargo es una fila de donaciones.',
    'recurringDonations.coveredFeeDescription':
      'Parte del importe por cargo que el donante añadió para cubrir la comisión del procesador de pagos.',
    'recurringDonations.donorDescription':
      'La cuenta que dona de forma periódica, si el donante tiene una.',
    'recurringDonations.intervalMonthly': 'Mensual',
    'recurringDonations.intervalYearly': 'Anual',
    'recurringDonations.processorDescription':
      'Qué procesador de pagos gestiona la suscripción. Es un campo, para que un segundo procesador sea una opción más.',
    'recurringDonations.processorStripe': 'Stripe',
    'recurringDonations.statusActive': 'Activa',
    'recurringDonations.statusCanceled': 'Cancelada',
    'recurringDonations.statusDescription':
      'Tal como lo informa el procesador de pagos, con sus propias palabras.',
    'recurringDonations.statusIncomplete': 'Incompleta',
    'recurringDonations.statusIncompleteExpired': 'Incompleta (caducada)',
    'recurringDonations.statusPastDue': 'Pago atrasado',
    'recurringDonations.statusPaused': 'En pausa',
    'recurringDonations.statusTrialing': 'En prueba',
    'recurringDonations.statusUnpaid': 'Impagada',
    'recurringDonations.processorReferenceDescription':
      'El id de la suscripción en el propio procesador de pagos.',
    'recurringDonations.timeZoneDescription':
      'La zona horaria desde la que donó el donante, en la que se fecha el recibo de cada cargo.',
  },
}

/** Spanish as one of Payload's languages, for the map in `../index.ts`. */
export const es: PluginLanguage = {
  dateFNSKey: 'es',
  translations: esTranslations,
}
