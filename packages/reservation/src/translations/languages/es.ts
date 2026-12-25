import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The plugin's admin panel strings in Spanish, key for key with `en.ts`. */
export const esTranslations: PluginDefaultTranslationsObject = {
  reservation: {
    collectionCustomer: 'Miembro',
    collectionCustomers: 'Miembros',
    fieldCustomer: 'Miembro',
    fieldCustomerSearch: 'Buscar miembros...',
    fieldCustomerNoResults: 'No se encontraron miembros',
    fieldCustomerCreateNew: 'Crear un miembro nuevo',
    calendarUnknownCustomer: 'Miembro desconocido',
    tooltipCustomer: 'Miembro:',
    detailCustomer: 'Miembro',
    fieldAllowGuestBookingDesc:
      'Permitir reservas sin cuenta de miembro. “Heredar” usa el valor predeterminado del plugin.',
    fieldGuestDesc:
      'Datos de contacto de una reserva hecha sin cuenta de miembro. Déjelo vacío cuando haya un miembro.',
    errorGuestOrCustomerRequired:
      'Una reserva necesita un miembro o los datos de contacto de un invitado.',
    errorGuestAndCustomer:
      'Una reserva no puede tener a la vez un miembro y los datos de contacto de un invitado.',
    'attendance.anySessions': 'Cualquiera de sus sesiones',
    'attendance.oneSession': 'Una de sus sesiones',
    'attendance.wholeEvent': 'El evento completo',
    'checkIns.byDescription': 'El miembro del personal en recepción.',
    'checkIns.groupDescription':
      'Quién registró su llegada en recepción, por sesión. Solo lo escribe la recepción; el estado de arriba sigue a estas filas.',
    'checkIns.partyMemberDescription':
      'El id de la fila del grupo; vacío para el propio titular.',
    'checkIns.sessionDescription': 'El id de la sesión en el evento.',
    'eventField.description':
      'El evento al que se refiere, si lo hay: una crónica de él, o una noticia previa. Aparece en la página de ese evento.',
    'eventField.label': 'Evento',
    'events.askNames': 'Pedir el nombre de cada persona',
    'events.askNamesDescription':
      'Si no, una inscripción indica solo cuántos adultos y cuántos menores de edad vienen. Los nombres se piden siempre cuando el evento pide una exención o tiene alojamiento.',
    'events.countMinors': 'Contar a los menores de edad para el aforo',
    'events.countMinorsDescription':
      'Si está desactivado, un menor de edad no ocupa plaza; las inscripciones siguen mostrando cuántos menores vienen, para las comidas.',
    'events.partyLabel': 'Grupo',
    'events.attendanceDescription':
      'Elija cuántas sesiones cubre una inscripción: todas, tantas como quiera el invitado o solo una.',
    'events.cancelledDescription':
      'El evento se suspende. Su página sigue publicada y lo indica, se avisa a los calendarios suscritos y no se aceptan inscripciones nuevas.',
    'events.capacityNeeded':
      'Indique un aforo para la sesión «{{session}}»: el evento admite inscripciones.',
    'events.capacityHeld':
      'La sesión «{{session}}» conserva su aforo mientras haya inscripciones ({{count}}) que ocupen o esperen una plaza en ella.',
    'events.sessionHeld':
      'Hay inscripciones ({{count}}) que aún nombran la sesión «{{session}}», así que no se puede quitar: cámbialas o cancélalas primero.',
    'events.capacityDescription':
      'Personas, contando al solicitante y su grupo; también a los menores de edad, salvo que el evento indique no contarlos. Necesario mientras el evento admite inscripciones.',
    'events.collectionDescription':
      'Algo a lo que la gente se inscribe. Una fila por evento, una sesión por cada día o franja en que se celebra, cada una con su propio aforo.',
    'events.deleteRefused':
      'Este evento tiene inscripciones ({{count}}), que no pueden conservarse sin él. Cancélelo en su lugar, lo que las cancela y avisa a cada persona, o elimine antes sus inscripciones.',
    'events.locationDeleteRefused':
      'Hay eventos ({{count}}) que se celebran en esta ubicación, así que no se puede eliminar: muévelos a otra ubicación o elimínalos primero.',
    'events.locationDescription':
      'Qué sede lo organiza, cuya hora siguen sus sesiones. Se celebra allí salvo que un lugar más abajo diga dónde.',
    'events.venueDescription':
      'Dónde se celebra, con palabras, como lo dicen su página y sus mensajes: una sala, una dirección. Con una sede arriba, se celebra aquí y la sede figura como organizadora; sin ella, esto solo dice dónde.',
    'events.heroImageDescription':
      'Se muestra en la parte superior de la página del evento.',
    'events.linksDescription':
      'Enlaces que llevan la entrada y la confirmación: normas de la casa, cómo llegar, un programa.',
    'events.lodgingDescription':
      'Una cama en la sede del evento para los invitados que la necesiten. Una inscripción confirmada que pide alojamiento obtiene una reserva de estancia, pendiente hasta que un coordinador asigne una habitación; una inscripción en lista de espera obtiene su estancia cuando se confirma.',
    'events.lodgingPricingDescription':
      'Lo que cuesta la cama con este evento, en lugar del precio propio del tipo de estancia; elija heredar para cobrar el del tipo de estancia.',
    'events.nightsDescription':
      'Elija si los invitados pueden cambiar las fechas de su estancia. Las noches del evento van desde el día de la primera sesión del invitado hasta el día de salida que se indica abajo. Una estancia cambiada no puede terminar antes de la primera sesión del invitado ni empezar después de la última.',
    'events.lastNight': 'Salida',
    'events.lastNightDescription':
      'Elija cuándo termina la estancia de un invitado. Un invitado que asiste un solo día siempre se queda una noche. Un cambio aquí se aplica solo a las inscripciones nuevas. Si mueve una sesión a otro día, revise usted las estancias ya reservadas.',
    'events.pricingDescription':
      'Lo que cuesta una inscripción. Los importes son números enteros en la unidad más pequeña de la moneda: 2500 es 25.00. Por persona cuenta al solicitante y a su grupo.',
    'events.registrationOpensAt': 'Apertura de inscripciones',
    'events.registrationClosesAt': 'Cierre de inscripciones',
    'events.allDay': 'Todo el día',
    'events.allDayDescription':
      'Una sesión de uno o más días completos, sin horas.',
    'events.firstDay': 'Primer día',
    'events.lastDay': 'Último día',
    'events.lastDayDescription': 'Déjelo vacío si es un solo día.',
    'events.lastDayTooEarly': 'El último día no puede ser anterior al primero.',
    'events.registrationClosesTooEarly':
      'Las inscripciones deben cerrarse después de abrirse.',
    'events.registrationWindowDescription':
      'Úselas para abrir o cerrar la inscripción a una hora fijada. Deje una vacía para no poner límite por ese lado. La casilla de arriba también debe estar marcada.',
    'events.registrationOpenDescription':
      'Márquela para admitir inscripciones. Cuando no está marcada, la página sigue publicada y no se aceptan inscripciones nuevas; las existentes se mantienen.',
    'events.checkInStaffLabel': 'Personal de recepción',
    'events.checkInStaffDescription':
      'Quién registra la llegada de las personas a este evento, por nombre, entre quienes tienen el rol de recepción en su sede. Vacío: todos ellos. Los coordinadores de eventos de la sede y el personal que gestiona las reservas registran llegadas diga lo que diga esta lista.',
    'events.largestPartyDescription':
      'El máximo de personas que puede llevar una inscripción, incluido el titular. Vacío: el límite propio del sitio, si lo fija. A un miembro se le rechaza por encima de él; la recepción puede superarlo indicando un motivo, que queda registrado.',
    'events.waiverDescription':
      'La exención que aceptan sus invitados, donde el evento pide una; vacía, la de su ubicación. Su texto queda fijado la primera vez que alguien la acepta y no se puede cambiar después; unas condiciones nuevas son un evento nuevo.',
    'events.waiverNeeded':
      'Este evento pide una exención: nombre una aquí o en su ubicación.',
    'events.waiverRuleDescription':
      'Si se pide a sus invitados que acepten una exención: Pedir una exención, o No pedir ninguna. Vacío, sigue a su ubicación, y pide una donde se nombra una exención aquí o allí.',
    'events.checkInOpensMinutesBefore':
      'Apertura del registro de llegada (minutos antes)',
    'events.checkInOpensMinutesBeforeDescription':
      'Cuánto antes de cada sesión puede la recepción empezar a registrar llegadas. Vacío: el margen propio del sitio, una hora salvo que fije otro.',
    'events.reminderHoursBeforeDescription':
      'Cuántas horas antes de la primera sesión se envía el recordatorio de una inscripción: 24 para un día antes, 168 para una semana antes. Déjelo vacío para usar el ajuste del sitio.',
    'events.selfServiceDeadlineHoursDescription':
      'Sustituye el plazo de autogestión para editar o cancelar las inscripciones a este evento. Déjelo vacío para heredar el de la sede, o el valor predeterminado de la instalación si ninguno está definido.',
    'events.sessionPlaceDescription':
      'Dónde tiene lugar esta sesión cuando no es donde está el resto del evento: una sala, una habitación, otra dirección. Se muestra con la sesión en la página del evento, en sus mensajes y en los calendarios; vacío significa la sede del evento.',
    'events.sessionLabelDescription':
      'Se muestra a los miembros al elegir sesiones: “Viernes por la tarde”, “Sábado, todo el día”.',
    'events.sessionsDescription':
      'Una fila por cada día o franja en que se celebra el evento. Un evento de un solo día tiene una. Cada una tiene su propio aforo, contado en personas. Las horas son las del reloj de la sede: la hora de una fila nueva conserva su hora de reloj en la zona de la sede, y una zona elegida en una fila guardada lee la hora en esa zona.',
    'events.stayTypesDescription':
      'Los tipos de estancia que un invitado puede reservar con este evento. Déjelo vacío para ofrecer el primer tipo de estancia activo.',
    'events.tabEvent': 'Evento',
    'events.tabLodging': 'Alojamiento',
    'events.tabPricing': 'Precios',
    'events.tabSessions': 'Sesiones',
    'events.tabTerms': 'Condiciones',
    group: 'Eventos',
    'hostedGuest.addressDescription':
      'Dirección de contacto, tal como la dio el invitado. Se introduce aquí y no se consulta en ningún otro sitio.',
    'hostedGuest.bookedByDescription':
      'Se registra al hacer la reserva; nunca se edita.',
    'hostedGuest.emailDescription':
      'Sin dirección de correo electrónico, este huésped no recibe ningún correo: ni entrada, ni recordatorio, ni recordatorio de pago.',
    'hostedGuest.groupDescription':
      'Un invitado que aloja el personal, sin cuenta: indique este o el miembro, nunca ambos. El invitado recibe una confirmación con los detalles y un archivo de calendario, sin enlace; el personal gestiona cualquier cambio.',
    'hostedGuest.honorificDescription':
      'Cómo dirigirse al invitado: Dr., Rvdo., Prof.',
    'hostedGuest.localeDescription':
      'El idioma del sitio en el que se envía la confirmación del invitado; vacío para el idioma predeterminado del sitio.',
    'hostedGuest.notesDescription':
      'Notas del personal sobre el alojamiento de este invitado.',
    'lodgingNights.extendable': 'El invitado puede cambiar las fechas',
    'lodgingNights.fixed': 'Solo las noches del evento',
    'lodgingLastNight.after': 'El día siguiente a la última sesión',
    'lodgingLastNight.before': 'El día de la última sesión',
    'lodgingOffers.none': 'Sin alojamiento',
    'lodgingOffers.optional': 'Opcional: un invitado puede pedir una cama',
    'lodgingOffers.required': 'Obligatorio: todos los invitados se alojan',
    'panel.addGuest': 'Añadir un invitado',
    'panel.adult': 'Adulto',
    'panel.approveOverCapacity': 'Aprobar por encima del aforo',
    'panel.attendedWhole':
      'Se asiste al evento completo; se incluyen todas las sesiones.',
    'panel.bed': 'cama',
    'panel.changeDescription':
      'Se comprueba el aforo y se recalcula el precio; un cambio que lo supere necesita un motivo, que se registra en la inscripción. Para dar más de una sesión de un evento de una sola sesión, marque «Dar más de una sesión» y escriba el motivo.',
    'panel.changeHeading': 'Cambiar esta inscripción',
    'panel.couldNotLoad': 'No se pudo cargar la inscripción.',
    'panel.couldNotReach':
      'No se pudo conectar con el servidor. Inténtelo de nuevo.',
    'panel.failed': 'Error ({{status}}).',
    'panel.minor': 'Menor',
    'panel.party': 'Grupo ({{count}} incluido el titular)',
    'panel.reason': 'Motivo',
    'panel.reasonPlaceholder':
      'Necesario para superar los límites del evento de aforo, grupo o sesiones',
    'panel.reportTitle': 'Crónica: {{title}}',
    'panel.saved':
      'Guardado: la inscripción ahora está {{status}}. Vuelva a cargar esta página para ver el registro.',
    'panel.sessions': 'Sesiones',
    'panel.severalSessions': 'Dar más de una sesión',
    'panel.writeReport': 'Escribir la crónica',
    'party.accountDescription':
      'La cuenta propia del invitado, cuando el miembro eligió a una persona relacionada con él. El invitado ve entonces esta reserva entre sus propias reservas. Asígnela o quítela para corregir un vínculo.',
    'party.accountLabel': 'Cuenta vinculada',
    'party.adultFrom': 'Adulto ({{age}}+)',
    'party.ageGroupLabel': 'Grupo de edad',
    'party.description':
      'Todas las personas que acompañan al solicitante en esta reserva; el propio solicitante se registra aparte y no debe repetirse aquí.',
    'party.genderLabel': 'Género',
    'party.minorUnder': 'Menor (de menos de {{age}})',
    'party.nameLabel': 'Nombre completo',
    'party.requesterGenderDescription':
      'El género de la persona para quien es la reserva; solo se pide cuando incluye alojamiento, para asignar las habitaciones.',
    'party.requesterGenderLabel': 'Género de la persona que reserva',
    'payment.amountAgreedDescription':
      'Lo que el invitado acordó pagar, al reservar o según lo cambió el personal.',
    'payment.amountPaidDescription':
      'Lo que se ha pagado: la suma de los pagos de abajo, calculada en cada guardado.',
    'payment.declaredMethodDescription':
      'Pago a la llegada: cómo dijo el invitado que pagará, si lo dijo. Determina qué instrucciones de pago se le muestran e indica al personal qué esperar; no registra ningún pago.',
    'payment.discountReasonDescription':
      'Por qué el importe acordado difiere del precio: la constancia de un descuento del personal.',
    'payment.donationDescription':
      'Una donación que el invitado añadió junto al precio, en la unidad más pequeña de la moneda: nunca forma parte del importe acordado. Se cobra con el primer pago en línea y se registra con su propio recibo.',
    'payment.donationPaidDescription':
      'Se establece cuando la donación se pagó y se pasó al registro de donaciones; no se vuelve a cobrar.',
    'payment.entriesDescription':
      'Una fila por pago: el procesador de pagos escribe las suyas, la recepción y la bandeja de entrada de pagos añaden las suyas, y el personal puede añadir una a mano. El importe pagado es su suma.',
    'payment.groupDescription':
      'El dinero de la reserva. Los importes son números enteros en la unidad más pequeña de la moneda. Un descuento es un cambio en el importe acordado, con su motivo.',
    'payment.reminderSentAtDescription':
      'Cuándo se envió el recordatorio de pago, para que se envíe una sola vez.',
    'payment.settlementDescription':
      'Copiado del precio cuando se hizo la reserva.',
    'payment.statusDescription': 'Se calcula en cada guardado.',
    'payment.reportDescription':
      'El pago que el miembro dice haber enviado por Zelle o con cheque, mientras espera al banco: el estado indica Informado y no se envía ningún recordatorio. Se liquida cuando se asigna la fila del banco o se registra el cheque como recibido.',
    'payment.statuses.due': 'Pendiente',
    'payment.statuses.none': 'Nada que pagar',
    'payment.statuses.paid': 'Pagado',
    'payment.statuses.processing': 'En proceso',
    'payment.statuses.reported': 'Informado',
    'payment.processingPaymentIdDescription':
      'El id que el procesador da a un pago por una forma de pago que se liquida más tarde (un débito bancario), mientras está en curso: el estado indica En proceso, y nada vuelve a pedir el dinero hasta que el procesador indique que se cobró o se devolvió.',
    'payment.processorLabel': 'Procesador',
    'payment.processorStripe': 'Stripe',
    'pricing.amountDescription':
      'El importe fijo, o el sugerido cuando el invitado elige.',
    'pricing.currencyDescription':
      'ISO 4217, en minúsculas, como la escribe Stripe.',
    'pricing.maximumDescription':
      'Lo máximo que un invitado puede elegir en la escala.',
    'pricing.minimumDescription':
      'Lo mínimo que un invitado puede elegir; vacío permite cero.',
    'pricing.modes.fixed': 'Importe fijo',
    'pricing.modes.free': 'Gratuito',
    'pricing.modes.inherit': 'Heredar el precio del tipo de estancia',
    'pricing.modes.sliding':
      'Escala variable: el invitado elige entre un mínimo y un máximo',
    'pricing.modes.suggested':
      'Importe sugerido: el invitado elige; se permite cero salvo que se fije un mínimo',
    'pricing.invitesDonationDescription':
      'Pago inmediato: el invitado puede añadir una donación junto al precio, cobrada en la misma página de Stripe y registrada para la sede, con su propio recibo. El precio en sí sigue siendo de la reserva.',
    'pricing.paymentReminderDaysDescription':
      'Pago a la llegada: cuántos días antes del inicio se recuerda una reserva con importe pendiente, indicando cómo pagar. Vacío no envía ningún recordatorio. Nunca se cancela nada por falta de pago.',
    'pricing.requiresStaffConfirmationDescription':
      'Pago a la llegada: una inscripción con importe pendiente espera, sin ocupar plaza, hasta que un miembro del personal la confirme o llegue su pago. Para un evento con plazas escasas. Desactivado, una inscripción que cabe se confirma de inmediato.',
    'pricing.onlineNotConfigured':
      'El pago en línea no está configurado en este sitio; elija a la llegada.',
    'pricing.settlementDescription':
      'Cuándo se mueve el dinero. Ahora requiere Stripe configurado en la instalación.',
    'pricing.settlements.now':
      'Ahora: se paga en una página alojada por Stripe al reservar',
    'pricing.settlements.onArrival':
      'A la llegada: lo liquida el personal en recepción',
    'pricing.units.perParty': 'Por grupo',
    'pricing.units.perPartyPerNight': 'Por grupo y noche',
    'pricing.units.perPartyPerSession': 'Por grupo y sesión',
    'pricing.units.perPerson': 'Por persona',
    'pricing.units.perPersonPerNight': 'Por persona y noche',
    'pricing.units.perPersonPerSession': 'Por persona y sesión',
    'purposes.eventAttendance': 'Asistencia a un evento',
    'purposes.familyVisit': 'Visita familiar',
    'purposes.other': 'Otro',
    'purposes.personalRetreat': 'Retiro personal',
    'purposes.volunteerWork': 'Voluntariado / visita de trabajo',
    'registrations.approveCancelled':
      'Esta inscripción está cancelada; el invitado vuelve a inscribirse en su lugar.',
    'registrations.approveConfirmed': 'Esta inscripción ya está confirmada.',
    'registrations.changedSinceOpened':
      'Esta inscripción cambió desde que la abrió. Vuelva a cargarla e inténtelo de nuevo.',
    'registrations.chosenAmountDescription':
      'El importe por unidad que elige el invitado para la cama con escala variable, en la unidad más pequeña; vacío para un precio fijo o gratuito.',
    'registrations.collectionDescription':
      'La inscripción de un miembro a un evento. Sus sesiones y su grupo cambian con la acción de cambio de abajo, que comprueba el aforo y el precio y registra un motivo cuando el personal lo supera; confirme una por encima del aforo con la acción de aprobar que está allí. Un estado puesto a mano en confirmado se rechaza cuando el grupo no cabe, y no registra nada; un grupo o unas sesiones editados a mano se rechazan, y también un cambio de evento. Cancele una inscripción en lugar de eliminarla: eliminarla no avisa a nadie ni deja pasar a nadie de la lista de espera.',
    'registrations.confirmOverCapacity':
      'Esta inscripción no cabe: una sesión que pide no tiene sitio para su grupo. Mantenga su estado, o apruébela por encima del aforo con un motivo.',
    'registrations.createOverCapacity':
      'Esta inscripción no cabe: una sesión que pide no tiene sitio para su grupo. Guárdela en lista de espera y luego apruébela por encima del aforo con un motivo.',
    'registrations.customerDescription':
      'El miembro que se inscribe; vacío para un invitado alojado por el personal.',
    'registrations.customerLabel': 'Miembro',
    'registrations.checkInCodeLabel': 'Código de mostrador',
    'registrations.checkInCodeDescription':
      'Seis caracteres que la recepción escribe cuando no se puede escanear el QR; único dentro del evento.',
    'bookings.deleteRefused':
      'Esta reserva tiene un pago registrado, por lo que no se puede eliminar. Cancélela y reembólsela cuando se deba devolver dinero.',
    'registrations.eventFixed':
      'Una inscripción se queda en su evento. Cancélela y luego inscriba al invitado en el otro evento.',
    'registrations.endTimeDescription':
      'La última sesión a la que se asiste; derivado.',
    'registrations.guestCountDescription':
      'Derivado de la lista del grupo de arriba: este solicitante y todas las personas indicadas. No se edita a mano.',
    'registrations.lodgingDescription':
      'La cama solicitada, cuando el evento la ofrece. Las noches son las del evento salvo que permita al invitado cambiar las fechas. La estancia vinculada se crea cuando se confirma la inscripción, bajo la exención del evento.',
    'registrations.needsBedDescription':
      'Si este invitado se aloja en el evento. Solo se tiene en cuenta cuando el evento ofrece alojamiento y la inscripción lo pide.',
    'registrations.overrideDescription':
      'Quién registró el motivo, cuándo, y qué ocupación tenía en ese momento cada sesión solicitada: las plazas ya ocupadas de su aforo. Vacío cuando la promovió la lista de espera.',
    'registrations.overrideReasonDescription':
      'Se establece cuando el personal dejó que esta inscripción superara el límite del evento de aforo, grupo o sesiones, o cuando la lista de espera la promovió; vacío para una inscripción normal.',
    'registrations.publicIdDescription':
      'La mitad visible del código de la entrada, derivada del id una vez que existe la fila. No se garantiza que sea única; la etiqueta del código la desambigua.',
    'registrations.reminderSentAtDescription':
      'Cuándo se envió el recordatorio previo al evento.',
    'registrations.reservationDescription':
      'La estancia que reservó esta inscripción, cuando pidió una cama y se confirmó. Su estado es el de la cama; el de esta inscripción es el de la plaza.',
    'registrations.sessionDescription': 'El id de la sesión en el evento.',
    'registrations.sessionsDescription':
      'A qué sesiones del evento asiste esta inscripción. Los horarios se copian del evento cuando se hace la inscripción.',
    'registrations.startTimeDescription':
      'La primera sesión a la que se asiste; derivado.',
    'registrations.ticketCodeDescription':
      'El código de la entrada, calculado a partir del id en cada lectura; lo que codifica el QR.',
    'registrations.vouchDescription':
      'Se establece cuando se confirmó una inscripción que esperaba la confirmación del personal: por la palabra de una persona o por el pago que la liquidó.',
    'statuses.attended': 'Asistió',
    'statuses.cancelled': 'Cancelada',
    'statuses.confirmed': 'Confirmada',
    'statuses.pending': 'Pendiente',
    'statuses.waitlisted': 'En lista de espera',
    'stays.accountDeleteRefused':
      'Esta cuenta tiene estancias ({{count}}) que aún ocupan una habitación para noches futuras. Cancélelas antes, para liberar las habitaciones y avisar a sus huéspedes.',
    'stays.changedSinceOpened':
      'Esta reserva cambió desde que la abrió. Vuelva a cargarla e inténtelo de nuevo.',
    'stays.coordinatorDescription':
      'Miembro del personal que se ocupa de esta reserva una vez aprobada. Lo asigna el personal y no concede nada: confirma una estancia aquí quien tiene el rol de coordinador de estancias en esta sede.',
    'stays.guestCountDescription':
      'Derivado de la lista del grupo de abajo: este solicitante y todas las personas indicadas. No se edita a mano.',
    'stays.guestDescription':
      'Un huésped que aloja el personal, sin cuenta: indique este o el miembro, nunca ambos. El huésped recibe una confirmación con los detalles y un archivo de calendario, sin enlace; el personal gestiona cualquier cambio.',
    'stays.locationSelfServiceDeadlineHoursDescription':
      'Sustituye el plazo de autogestión de la instalación para editar y cancelar reservas e inscripciones en esta sede. Déjelo vacío para usar el de la instalación. El valor propio de un evento tiene prioridad sobre este cuando ambos están definidos.',
    'stays.purposeDescription': 'Por qué se aloja el huésped.',
    'stays.purposeOtherDescription':
      'Texto libre; solo se tiene en cuenta cuando el motivo es Otro.',
    'stays.referenceDescription':
      'Alguien a quien se puede contactar para verificar al huésped: nombre y forma de contacto (teléfono o correo electrónico), en un solo campo.',
    'stays.referenceLabel': 'Persona de referencia',
    'stays.reservation': 'Reserva',
    'stays.reservations': 'Reservas',
    'stays.room': 'Habitación',
    'stays.roomLocationDescription':
      'A qué sede pertenece esta habitación. Determina quién puede confirmar una reserva aquí.',
    'stays.rooms': 'Habitaciones',
    'stays.registrationDescription':
      'La inscripción al evento con la que se reservó esta estancia, si la hubo. Su plazo de autogestión es entonces el del evento; cancelar la inscripción cancela esta estancia, y cancelar solo esta estancia deja la inscripción como asistencia sin cama.',
    'stays.stayLocationDescription':
      'La sede de la habitación asignada, guardada en la estancia para que su huésped pueda ver dónde está. Sigue a la habitación.',
    'stays.staySchedule': 'Calendario de estancias',
    'stays.staySchedules': 'Calendarios de estancias',
    'stays.stayType': 'Tipo de estancia',
    'stays.stayTypePricingDescription':
      'El importe que se pide para ayudar a cubrir los gastos de una estancia de este tipo. No es una donación; todo lo que un huésped pague además es una donación, con su propio recibo. Los importes son números enteros en la unidad más pequeña de la moneda. Por noche multiplica por las noches reservadas; por persona cuenta al solicitante y a su grupo.',
    'stays.nightValueDescription':
      'La estimación de buena fe de lo que vale una noche de esta estancia, contada como el precio (por persona o por grupo), en la unidad más pequeña de la moneda del precio: 5000 es 50.00. Solo para el personal. Una donación pagada con una estancia indica en su recibo lo que se estima que vale la estancia. Consulte a su asesor fiscal cómo fijarlo.',
    'stays.stayTypeWaiverDescription':
      'La exención que acepta un huésped para una estancia de este tipo, donde se pide una; vacía, la de su ubicación. Su texto queda fijado en cada estancia cuando se solicita.',
    'stays.stayTypeWaiverRuleDescription':
      'Si una estancia de este tipo pide una exención: Pedir una exención, o No pedir ninguna. El ajuste propio de una ubicación prevalece; vacío, una estancia pide una donde se nombra una exención aquí o en su ubicación.',
    'stays.locationWaiverDescription':
      'La exención que piden sus eventos y tipos de estancia donde no nombran una propia.',
    'stays.locationWaiverRuleDescription':
      'Si lo que se reserva aquí pide una exención: Pedir una exención, o No pedir ninguna. Prevalece sobre el ajuste de un tipo de estancia, y el propio de un evento prevalece sobre él; vacío, se pide una exención donde se nombra una.',
    'stays.stayTypes': 'Tipos de estancia',
    'stays.travelNotesDescription':
      'Notas de viaje libres (datos del vuelo, hora de llegada, etc.).',
    'stays.waiverAcceptedAtDescription':
      'Se registra cuando se acepta la exención.',
    'stays.guestContactDescription':
      'A quién se indica a los huéspedes de aquí que pregunten: una persona o un buzón compartido. Se da en la confirmación de cada estancia, salvo que la estancia indique su propio coordinador, cuyo nombre, correo electrónico y teléfono se dan en su lugar. Nunca se muestra en las páginas del sitio.',
    'stays.freeStayDescription':
      'Esta estancia no cuesta nada: su huésped se aloja sin cargo (el rol “Se aloja sin cargo”), con todo su grupo. Se establece cuando se solicita la estancia.',
    'stays.stayTypeDurationDescription':
      'La estancia más corta de este tipo, en minutos: 1440 es una noche. Una estancia termina cuando lo indica su huésped, hasta la estancia más larga que permite el sitio.',
    'stays.checkedInAtDescription':
      'Cuándo llegó el huésped, según lo registró la recepción de la casa.',
    'stays.checkedInByDescription':
      'Quién registró la llegada del huésped en la recepción de la casa.',
    'stays.checkedOutAtDescription':
      'Cuándo se fue el huésped: lo registra la recepción de la casa, o cuando la estancia se marca como completada.',
    'stays.checkedOutByDescription':
      'Quién registró la salida del huésped, o marcó la estancia como completada.',
    'stays.waiverAcceptedByDescription':
      'Quién activó la exención: el propio huésped o, en una estancia alojada por el personal, el miembro del personal que acepta las normas de estancia en su nombre.',
    'stays.waiverAcceptedDescription':
      'Obligatorio antes de que se pueda confirmar una reserva que pide una exención. Una solicitud pendiente existe antes del paso de la exención, por lo que no es obligatorio a nivel de campo.',
    'waiver.acceptedByDescription':
      'El invitado o, en una reserva alojada por el personal, el miembro del personal que acepta las condiciones en su nombre.',
    'waiver.groupDescription':
      'La aceptación por el invitado de la exención del evento. Obligatoria para inscribirse donde el evento pide una; los registros indican qué se aceptó, cuándo y quién lo hizo.',
    'waiver.ruleAsk': 'Pedir una exención',
    'waiver.ruleNone': 'No pedir ninguna',
    'waiver.hashDescription':
      'El hash de la exención fijada del evento en el momento de la aceptación.',
    'waiver.localeDescription':
      'El idioma del sitio en el que se leyó la exención.',
    'waiver.snapshotDescription':
      'La exención tal como quedó fijada cuando se hizo esta reserva: lo que aceptó el invitado.',
    'waiver.wordingDescription':
      'El texto fijado sobre el que se calcula el hash.',
    'waiverSnapshots.collectionDescription':
      'El texto de una exención tal como quedó fijado en la primera reserva que la usó. Lo que aceptaron los inscritos; nunca se edita.',
    'waiverSnapshots.contentDescription':
      'El título y el cuerpo por idioma, tal como quedaron fijados.',
    'waiverSnapshots.documentDescription':
      'El documento legal del que se fijó. Siempre se establece al fijarlo; se borra si ese documento llega a eliminarse, ya que el texto de aquí es el registro y lo sobrevive.',
    'waiverSnapshots.eventDescription':
      'El evento para el que se fijó este texto, si fue para uno.',
    'waiverSnapshots.hashDescription':
      'SHA-256 sobre el contenido fijado; cada aceptación lo registra.',
  },
}

/** Spanish as one of Payload's languages, for the map in `../index.ts`. */
export const es: PluginLanguage = {
  dateFNSKey: 'es',
  translations: esTranslations,
}
