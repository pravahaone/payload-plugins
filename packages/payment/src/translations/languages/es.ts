import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The plugin's admin panel strings in Spanish, key for key with `en.ts`. */
export const esTranslations: PluginDefaultTranslationsObject = {
  payment: {
    group: 'Pagos',
    'bankFeed.account': '{{institution}} ••{{last4}}',
    'bankFeed.cancelled': 'No se vinculó nada.',
    'bankFeed.fetchFailed':
      '{{account}}: Stripe no pudo obtenerla del banco en su último intento, {{when}}. La bandeja de entrada muestra lo que Stripe tenía antes.',
    'bankFeed.fetchedAt': 'Última lectura del banco: {{when}}.',
    'bankFeed.intro':
      'Las cuentas propias de la organización, leídas en la bandeja de entrada a través de Stripe cada hora, incluidos los pagos pendientes. El acceso al banco se introduce en la ventana de Stripe, en la página del banco; el sitio nunca lo ve.',
    'bankFeed.link': 'Vincular una cuenta bancaria',
    'bankFeed.linked': 'Vinculada. Sus pagos llegan en unos minutos.',
    'bankFeed.linking': 'Abriendo Stripe…',
    'bankFeed.loadFailed': 'No se pudo leer la conexión bancaria.',
    'bankFeed.menu': 'Conexión bancaria',
    'bankFeed.mayNotLink':
      'Vincular una cuenta corresponde a quien decide adónde va el dinero de la organización.',
    'bankFeed.none':
      'No hay ninguna cuenta vinculada: los pagos solo llegan cuando se lee una exportación bancaria.',
    'bankFeed.noneNotice':
      'La conexión bancaria no lee ninguna cuenta. Vincule la cuenta de la organización desde el menú de la lista, Conexión bancaria; mientras tanto, lea la exportación del banco.',
    'bankFeed.notRead':
      '{{account}} ya no se lee: el consentimiento del banco caducó o se cortó el vínculo. Vincúlela de nuevo desde el menú de la lista, Conexión bancaria.',
    'bankFeed.read': 'Leerla ahora',
    'bankFeed.readQueued':
      'Hay una lectura en camino; la lista se completa en un minuto.',
    'bankFeed.reading': 'Solicitando…',
    'bankFeed.statusActive': 'Leída',
    'bankFeed.statusDisconnected': 'Desconectada',
    'bankFeed.statusInactive': 'No leída',
    'incomingPayments.allocationAttached': 'Asociada',
    'incomingPayments.allocationCreated': 'Creada',
    'incomingPayments.allocationSettled': 'Liquidada',
    'incomingPayments.allocationsDescription':
      'Para qué confirmó una persona que era este pago.',
    'incomingPayments.amountDescription':
      'En la unidad más pequeña de la moneda.',
    'incomingPayments.collectionDescription':
      'Pagos leídos de una exportación bancaria o del informe de un procesador de pagos, cada uno asignado por una persona a la donación, la inscripción o el pedido al que correspondía; y reembolsos hechos por el procesador que una persona debe revisar, cada uno apartado una vez resuelto.',
    'incomingPayments.feeDescription':
      'Lo que retuvo el origen, cuando lo indica.',
    'incomingPayments.identityDescription':
      'El pagador escrito de una sola forma, tal como lo conoce el origen; aquello por lo que se recuerda una asociación confirmada.',
    'incomingPayments.ignoredReasonDescription':
      'Por qué no se asigna nada: una transferencia entre cuentas propias de la organización, una subvención sin donante que nombrar; para un reembolso, qué se hizo al respecto.',
    'incomingPayments.kindDescription':
      'Un pago que entró, o un reembolso que salió a través del procesador de pagos.',
    'incomingPayments.kindPayment': 'Pago recibido',
    'incomingPayments.kindRefund': 'Reembolso emitido',
    'incomingPayments.memoDescription':
      'Lo que escribió el pagador, cuando el origen lo incluye.',
    'incomingPayments.plural': 'Pagos recibidos',
    'incomingPayments.rawDescription': 'La fila tal como la dio el origen.',
    'incomingPayments.referenceDescription':
      'La referencia del pago, cuando el origen la da.',
    'incomingPayments.reversesDescription':
      'Los registros que pagó el pago reembolsado, y qué parte de él tiene cada uno.',
    'incomingPayments.singular': 'Pago recibido',
    'incomingPayments.sourceKeyDescription':
      'Lo que identifica este pago como el mismo cuando se vuelve a leer el origen.',
    'incomingPayments.statusAllocated': 'Asignado',
    'incomingPayments.statusIgnored': 'Ignorado',
    'incomingPayments.statusSuggested': 'Sugerido',
    'incomingPayments.statusUnmatched': 'Sin coincidencia',
    'incomingPayments.ruleDescription':
      'Asignado sin intervención de una persona: la regla que lo hizo. El miembro informó del número de este pago y nada más lo reclamó.',
    'incomingPayments.ruleReportedReference':
      'El número informado por el miembro',
    'inbox.allocate': 'Confirmar la asignación',
    'inbox.allocated': 'Asignado.',
    'inbox.allocating': 'Confirmando…',
    'inbox.allocateHeading': 'Para qué era este pago',
    'inbox.amount': 'Importe',
    'inbox.backToPayer':
      'Volver al pagador tal como lo leyó la bandeja de entrada',
    'inbox.candidateAttach': 'Ya introducido',
    'inbox.candidateReference': 'El miembro informó de este número',
    'inbox.candidateReported': 'Un miembro informó de un pago como este',
    'inbox.chooseMember': 'Elegir el miembro',
    'inbox.chooseOtherMember': 'Elegir otro miembro',
    'inbox.chosenMember': 'Ofrecido para {{member}}, a quien usted eligió.',
    'inbox.exportFile': 'La exportación, tal como la da el banco (CSV)',
    'inbox.exportIntro':
      'Cada pago se registra una sola vez, por muchas veces que se lea una exportación; las demás filas del extracto se cuentan y se omiten.',
    'inbox.failed': 'No se pudo completar.',
    'inbox.ignoredBecause': 'Apartado: {{reason}}',
    'inbox.nothingOffered':
      'No se ofrece nada para este pago. Elija el miembro del que vino, o apártelo.',
    'inbox.owing': '{{amount}} pendiente',
    'inbox.partsAddUp': '{{allocated}} de {{total}} asignado',
    'inbox.restIsGift': 'el miembro pidió que el resto sea un donativo',
    'inbox.payerByEmail':
      'El correo electrónico del pagador es el de {{member}}.',
    'inbox.payerByPairing': 'El pagador se recuerda como {{member}}.',
    'inbox.payerIntermediary':
      'El pagador paga en nombre de otros: elija el miembro al que corresponde este pago.',
    'inbox.payerUnknown': 'La bandeja de entrada no sabe quién es el pagador.',
    'inbox.profile': 'Banco',
    'inbox.read': 'Leer la exportación',
    'inbox.readExport': 'Leer una exportación bancaria',
    'inbox.readFailed': 'No se pudo leer la exportación.',
    'inbox.readResult':
      '{{created}} nuevos, {{duplicates}} ya en la bandeja de entrada, {{unrecognized}} otras filas omitidas, {{unreadable}} filas no leídas.',
    'inbox.readApplied':
      '{{applied}} coincidieron con el número que informó un miembro y se asignaron.',
    'inbox.reading': 'Leyendo…',
    'inbox.refundAside':
      'Un reembolso no se asigna: apártelo e indique qué se hizo al respecto.',
    'inbox.remember':
      'Recordar a este pagador como {{member}}, para que su próximo pago se empareje automáticamente',
    'inbox.reopen': 'Retomarlo',
    'inbox.reopened': 'Retomado.',
    'inbox.setAside': 'Apartar',
    'inbox.setAsideDone': 'Apartado.',
    'inbox.setAsideHeading': 'No corresponde a nada de aquí',
    'inbox.setAsideReason':
      'Motivo: una transferencia entre cuentas propias de la organización, una subvención sin donante que nombrar',
    'inbox.use': 'Usar',
    'instructions.bankDetailsDescription':
      'Un número de ruta y de cuenta en una página pública es el punto de partida del fraude con cheques y débitos. Publíquelos solo si la organización lo ha decidido.',
    'instructions.bankDetailsOnRequest': 'Se facilitan a petición',
    'instructions.bankDetailsPublished': 'Publicados',
    'instructions.changedByDescription':
      'Quién cambió por última vez adónde se envía el dinero. Lo establece el sitio.',
    'instructions.contactDescription':
      'A quién pedir los datos: una dirección de correo electrónico o un teléfono.',
    'instructions.globalDescription':
      'Adónde envían dinero las personas sin pasar por el procesador de tarjetas. Una forma de pago sin fila no se ofrece.',
    'instructions.handleDescription':
      'La dirección de correo electrónico o el número de teléfono al que van los pagos por Zelle.',
    'instructions.linkDescription': 'Dónde paga una persona, o lee más.',
    'instructions.mailToDescription':
      'Adónde se envía un cheque por correo, una línea de la dirección por renglón. Si se deja vacío, la dirección postal de esa entidad jurídica.',
    'instructions.linkHttps': 'Un enlace empieza por https://',
    'instructions.nameRequired': 'Indique cómo se llama esta forma de pago.',
    'instructions.oneRowEach':
      'Cada forma de pago tiene una sola fila; solo «Otro» puede repetirse.',
    'instructions.paypalNeedsLink': 'Una fila de PayPal necesita su enlace.',
    'instructions.nameDescription':
      'Cómo se llama esta forma de pago, tal como la lee una persona.',
    'instructions.noteDescription':
      'Un breve comentario propio, por idioma (“Así no nos llega ninguna comisión”, “Cuente cinco días”). Todo lo demás lo redacta el sitio, en todos los idiomas.',
    'instructions.offeredForDescription':
      'Para qué se ofrece esta forma de pago. Si se deja vacío, para todo: un botón de donación de PayPal es para donaciones, no para una estancia.',
    'instructions.payeeDescription':
      'A nombre de quién se extiende un cheque. Si se deja vacío, el nombre legal de la entidad jurídica de la sede principal.',
    'instructions.purposeBookings': 'Inscripciones y estancias',
    'instructions.purposeDonations': 'Donaciones',
    'instructions.purposeOrders': 'Pedidos de la tienda',
    'instructions.qrDescription':
      'Un código para escanear, tal como lo da la aplicación del banco o de PayPal.',
    'instructions.recipientNameDescription':
      'El nombre que mostrará el banco del pagador para esa dirección, para que sepa que es la correcta.',
    'instructions.way': 'Forma de pago',
    'instructions.ways': 'Formas de pago',
    'instructions.whereDescription':
      'Dónde se recibe el efectivo, como una frase (“En la oficina, de martes a domingo”). Si se deja vacío, “Pague en efectivo cuando venga.”',
    'paymentReports.amountDescription':
      'Lo que el miembro dice que envió, en la unidad más pequeña de la moneda.',
    'paymentReports.checkDescription':
      'El cheque tal como lo describe quien lo extendió: el número de ruta del banco, los últimos cuatro dígitos de la cuenta, el número y la fecha que lleva. Nunca el número de cuenta completo.',
    'paymentReports.checkAccountLast4': 'Cuenta, últimos cuatro dígitos',
    'paymentReports.checkBank': 'Banco',
    'paymentReports.checkNumber': 'Número de cheque',
    'paymentReports.checkRouting': 'Número de ruta',
    'paymentReports.checkWrittenOn': 'Fecha del cheque',
    'paymentReports.close': 'Cerrarlo',
    'paymentReports.closeHeading': 'No recibido',
    'paymentReports.closeReason':
      'Motivo: no llegó nada, el número pertenece a otro pago',
    'paymentReports.closed': 'Cerrado.',
    'paymentReports.closedReasonDescription': 'Por qué lo cerró una persona.',
    'paymentReports.collectionDescription':
      'Pagos que los miembros dicen haber enviado por Zelle o con cheque. Un aviso es una declaración, nunca dinero: se liquida cuando se asigna la fila del banco con su número, o cuando una persona registra el cheque como recibido, y se cierra cuando no llega nada.',
    'paymentReports.detailsDescription':
      'Lo que el módulo guardó para cuando se registre el dinero: a qué se destina un donativo.',
    'paymentReports.docDescription':
      'El registro al que corresponde; ninguno para un donativo.',
    'paymentReports.entryDescription':
      'La entrada de pago o la donación en que se convirtió.',
    'paymentReports.failed': 'No se pudo completar.',
    'paymentReports.incomingPaymentDescription':
      'La fila del banco con la que se emparejó, si la hubo.',
    'paymentReports.labelDescription':
      'Para qué es, tal como lo redacta el módulo.',
    'paymentReports.methodCheck': 'Cheque',
    'paymentReports.notFoundAtDescription':
      'Cuando la conexión bancaria no había mostrado nada con este número en los días hábiles que permite la instalación tras el aviso (tres, salvo que indique otra cosa). El registro vuelve a tener un importe pendiente y se pidió al miembro que revisara el número; una fila que aparezca después lo sigue liquidando.',
    'paymentReports.payerNameDescription':
      'El nombre de la cuenta desde la que se envió el Zelle, tal como lo dio el miembro.',
    'paymentReports.plural': 'Pagos informados',
    'paymentReports.receive': 'Registrarlo como recibido',
    'paymentReports.receiveAmount': 'Importe recibido',
    'paymentReports.receiveHeading': 'Recibido',
    'paymentReports.receiveIntro':
      'Registra el pago en aquello a lo que corresponde, introducido por usted, como si lo hubiera escrito allí. La fila del banco se asocia a él cuando se lee la exportación.',
    'paymentReports.received': 'Registrado.',
    'paymentReports.referenceDescription':
      'El número de transacción de Zelle, o el número del cheque, tal como lo escribió el miembro.',
    'paymentReports.reportedAtDescription':
      'Cuándo hizo el miembro este aviso o lo corrigió por última vez: desde aquí se cuentan los días hábiles antes de que se marque.',
    'paymentReports.restIsGiftDescription':
      'El miembro pidió que lo que se envíe por encima de lo que debe el registro se tome como donativo. Separarlo como donativo sigue siendo algo que usted confirma en la bandeja de entrada.',
    'paymentReports.resolvedAtDescription':
      'Cuándo se liquidó, se retiró o se cerró.',
    'paymentReports.resolvedByDescription':
      'Quién lo liquidó o lo cerró; nadie si lo hizo una regla.',
    'paymentReports.resolvedRuleDescription':
      'La regla que lo liquidó, cuando no lo hizo una persona.',
    'paymentReports.singular': 'Pago informado',
    'paymentReports.statusClosed': 'Cerrado',
    'paymentReports.statusOpen': 'Abierto',
    'paymentReports.statusSettled': 'Liquidado',
    'paymentReports.statusWithdrawn': 'Retirado',
    'paymentReports.targetDescription':
      'El nombre que da el módulo a aquello a lo que corresponde.',
    'paymentReports.working': 'Guardando…',
    'payerPairings.collectionDescription':
      'Pagadores que conoce la bandeja de entrada: el miembro que se confirmó que es un pagador, o que un pagador es un intermediario cuyos pagos siempre asigna una persona.',
    'payerPairings.identityDescription':
      'El pagador escrito de una sola forma, tal como lo conoce el origen, p. ej. “zelle:jane q public”.',
    'payerPairings.intermediaryDescription':
      'Un patrocinador de fondos, una plataforma de donaciones, un programa de donaciones igualadas: sus pagos nunca se emparejan solos con un miembro.',
    'payerPairings.intermediaryUnpaired':
      'Un intermediario paga por muchas personas y no se empareja con ninguna.',
    'payerPairings.memberOrIntermediary':
      'Indique el miembro, o marque al pagador como intermediario.',
    'payerPairings.labelDescription':
      'El pagador tal como lo escribió el origen.',
    'payerPairings.plural': 'Asociaciones de pagadores',
    'payerPairings.singular': 'Asociación de pagador',
    wholeAmount:
      'El importe debe ser un número entero en la unidad más pequeña de la moneda, como los céntimos.',
    wholeCharge:
      'Stripe cobra {{currency}} solo en unidades enteras, así que el importe debe ser un múltiplo de {{step}} en su unidad más pequeña.',
    stripeCustomerDescription:
      'El id de Customer de Stripe para esta cuenta, creado cuando un módulo lo necesita por primera vez. No son datos de tarjeta; nunca se edita a mano.',
    'entries.amountDescription': 'En la unidad más pequeña de la moneda.',
    'entries.checkNeedsNumber': 'Un cheque necesita su número.',
    'entries.description':
      'Una fila por pago, sin importar quién lo registró. El importe pagado es su suma.',
    'methods.bank-transfer': 'Transferencia bancaria (ACH, wire)',
    'methods.card': 'Tarjeta',
    'methods.cash': 'Efectivo',
    'methods.check': 'Cheque',
    'methods.other': 'Otro',
    'methods.paypal': 'PayPal',
    'methods.zelle': 'Zelle',
    'entries.payment': 'Pago',
    'entries.payments': 'Pagos',
    'entries.processorMethodDescription':
      'Cómo nombra el procesador el medio de pago (link, us_bank_account); el registro propio del procesador se encuentra por la referencia.',
    'entries.receivedAtDescription':
      'Cuándo se recibió el dinero; ahora, si se deja vacío.',
    'entries.referenceDescription':
      'El número de un cheque (obligatorio), un comprobante que el pagador pueda mostrar, el id del procesador.',
    'entries.sources.inbox': 'Asignado desde la bandeja de entrada',
    'entries.sources.processor': 'Registrado por el procesador',
    'entries.sources.staff': 'Registrado por el personal',
  },
}

/** Spanish as one of Payload's languages, for the map in `../index.ts`. */
export const es: PluginLanguage = {
  dateFNSKey: 'es',
  translations: esTranslations,
}
