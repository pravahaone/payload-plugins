import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The plugin's admin panel strings in Spanish, key for key with `en.ts`. */
export const esTranslations: PluginDefaultTranslationsObject = {
  location: {
    activities: 'Actividades',
    activitiesDescription:
      'Lo que se repite en una sede sin fecha de fin: una clase diaria, una reunión semanal, un programa mensual. Algo puntual es un evento. Para los días en que la actividad no se celebra, use «Días sin actividad».',
    activity: 'Actividad',
    activityAttendance: 'Asistencia',
    activityDayOff: 'Día',
    activityDayOffNote: 'Nota (no se muestra en el sitio)',
    activityDaysOff: 'Días sin actividad',
    activityDaysOffDescription:
      'Añada los días en que la actividad no se celebra, como un festivo. El horario no los muestra.',
    activityDescription: 'Descripción',
    activityHowToJoin: 'Cómo participar',
    activityHowToJoinDescription:
      'Lo que debe saber alguien nuevo: llegar temprano, la puerta que debe usar, la llamada para unirse en línea.',
    activityLastDayTooEarly: 'El último día no puede ser anterior al primero.',
    activityLeaders: 'Dirigida por',
    activityLink: 'Enlace',
    activityLinkDescription:
      'Dónde unirse en línea, o una página con más información. Opcional.',
    activityLocation: 'Sede',
    activityRepeats: 'Se repite',
    activitySeasonBoth:
      'Indique los dos meses de la temporada, o ninguno para todos los meses.',
    activityTimeRequired: 'Indique la hora de inicio.',
    activityTimes: 'Horarios',
    activityTimesDescription:
      'Tal como las marca el reloj de la sede. Una fila puede valer solo en algunos meses, así que una hora que cambia con la temporada son dos filas: 18:00 de noviembre a abril, 19:00 de mayo a octubre.',
    attendanceBoth: 'Presencial y en línea',
    attendanceInPerson: 'Presencial',
    attendanceOnline: 'En línea',
    'phone.labelUnique': 'Otro número ya tiene esta etiqueta.',
    'phone.onePrimary': 'Solo un número puede marcarse como principal.',
    'phone.primary': 'Principal',
    'phone.primaryDescription':
      'El que se usa cuando solo se puede mostrar un número.',
    repeatsDay: 'Día de la semana',
    repeatsDays: 'Días',
    repeatsDaysRequired: 'Elija los días en que se celebra.',
    repeatsMonthly: 'Mensual',
    repeatsMonthlyRequired: 'Elija qué día de la semana del mes se celebra.',
    repeatsWeek: 'Cuál',
    repeatsWeekly: 'Semanal',
    seasonDayDescription:
      'Úselos cuando una fila empieza o termina en una fecha exacta, como una clase que termina el 14 de agosto. Cada fecha incluye su año: después del último día, el horario deja de mostrar la fila hasta que cambie la fecha.',
    seasonFirstDay: 'Primer día',
    seasonFrom: 'Desde',
    seasonLastDay: 'Último día',
    seasonUntil: 'Hasta',
    timeEnd: 'Termina',
    timeStart: 'Empieza',
    'weeks.first': 'Primero',
    'weeks.fourth': 'Cuarto',
    'weeks.last': 'Último',
    'weeks.second': 'Segundo',
    'weeks.third': 'Tercero',
    acknowledgmentDescription:
      'Lo que un recibo y una carta anual dicen de los bienes o servicios entregados a cambio. Si se deja vacío, la frase de la 501(c)(3) cuando ese es el estatus, y nada en otro caso.',
    activeDescription:
      'Una sede inactiva se conserva por su historial y no aparece en ninguna parte: ni en el pie de página, ni en ningún selector, y su página de presentación desaparece.',
    address: 'Dirección',
    addressDescription:
      'La dirección física de esta sede. Sus identificadores de lugar del mapa alimentan el enlace “Cómo llegar” de la página de presentación.',
    alternateNameDescription:
      'Cómo la llama la gente, cuando difiere del nombre: “el salón principal”, “la antigua biblioteca”.',
    containedInPlaceDescription:
      'El lugar más amplio en el que se encuentra oficialmente, cuando la ciudad postal no lo indica: un barrio, un campus, un municipio.',
    deleteRefused:
      'Esta ubicación no se puede eliminar mientras la nombren registros que la necesitan: {{dependents}}. Antes, páselos a otra ubicación o elimínelos.',
    descriptionDescription:
      'Se muestra en la página de presentación de esta sede. Breve y pensada para el público. No es el lugar para notas internas.',
    group: 'Sedes',
    heroImageDescription:
      'Se muestra en la parte superior de la página de presentación de esta sede.',
    hoursDescription:
      'Cuándo está abierta. Una fila indica los días que cubre y el horario; una nota dice para qué es la fila (“Salón principal”, “Tienda”, “Con cita previa”).',
    legalEntitiesDescription:
      'Quién recibe el dinero ante la ley: el nombre, el número de identificación fiscal, la dirección y el firmante que imprimen los recibos y las cartas anuales. Una sede indica la entidad legal a la que pertenece; una sede que no indica ninguna pertenece a la de la sede principal.',
    legalEntityDescription:
      'La entidad legal a la que pertenece esta sede: cuyo nombre y número de identificación fiscal imprime un recibo por el dinero recibido aquí. Si se deja vacía, la de la sede principal.',
    legalNameDescription:
      'El nombre legal tal como aparece en las declaraciones ante el IRS (p. ej., el Form 990) o en la carta de determinación. Puede diferir del nombre que muestra el sitio.',
    locationHeader: 'Cabecera de sede',
    locationHeaderLocationDescription:
      'La sede cuya dirección, teléfonos, horario y tarjeta de contacto se muestran.',
    locationHeaders: 'Cabeceras de sede',
    locationLabel: 'Sede',
    locationOptionalDescription:
      'La sede física con la que se asocia, si la hay. Se muestra en la página de presentación de esa sede.',
    locationRequiredDescription: 'La sede física a la que pertenece.',
    locationsDescription:
      'Los lugares desde los que opera la organización. Cada sede activa tiene su propia página de presentación y un enlace en el pie de página.',
    mailingAddressDescription: 'La dirección postal del membrete de una carta.',
    emailDescription:
      'Adónde se escribe a esta sede: la dirección a la que envía un formulario de contacto cuando se dirige aquí. La lee el personal; no se muestra en el sitio.',
    formRouteLocationDescription:
      'O una sede, a la que se escribe a su propia dirección, para que un cambio de dirección se haga una sola vez, en la sede.',
    mainDescription:
      'La sede principal: a la que pertenece una donación cuando nada indica lo contrario, cuya entidad legal es la de toda sede que no tenga una propia, y desde donde se gestiona la tienda. Exactamente una sede es la principal; marcar esta le quita la marca a la otra.',
    pagesDescription:
      'Las páginas sobre esta sede. Cuando las páginas bajo /locations son de los editores, aquella cuyo slug es el de esta sede es su página de presentación; una sede sin ninguna aquí aún no tiene página.',
    phonesDescription:
      'Números de teléfono de esta sede: una línea principal, la línea directa de un coordinador, una línea fuera de horario, etc. Cada uno se muestra como un enlace tel: en la página de presentación.',
    religiousBenefitsOnly:
      'Lo que recibe un donante son solo beneficios religiosos intangibles',
    religiousBenefitsOnlyDescription:
      'Para una organización religiosa: el recibo dice entonces que no se proporcionaron bienes ni servicios, salvo beneficios religiosos intangibles. Desactivado, que no se proporcionó ninguno.',
    signatoryNameDescription:
      'Se imprime bajo la firma, p. ej., “María Pérez”.',
    signatoryTitleDescription:
      'Se imprime bajo el nombre, p. ej., “Directora ejecutiva”.',
    signature: 'Firma',
    signatureDescription:
      'La imagen de la firma del firmante autorizado, que se compone en el sello de cada recibo y de cada carta.',
    taxIdDescription:
      'El número de identificación fiscal con el que está registrada la organización, tal como lo imprimen los recibos. Para una entidad en los Estados Unidos, su EIN, como 12-3456789.',
    taxIdInvalidUs:
      'Un número de identificación fiscal en los Estados Unidos es un EIN, con el formato 12-3456789.',
    taxStatementDescription:
      'La frase propia de la organización sobre su situación fiscal, por idioma, para la página de donación y el recibo. Cuando está escrita, es lo que dice el sitio; para la 501(c)(3) puede dejarse vacía y el sitio la redacta. Una organización exenta por otro apartado, o en otro país, escribe aquí la suya.',
    taxStatusDescription:
      'Qué es la organización según la ley tributaria. Si se deja vacío, el sitio no dice nada al respecto. La redacción es una afirmación legal: pida a los asesores legales de la organización que lean lo que el sitio imprime entonces.',
    taxStatusOther: 'Otra: dígalo con sus propias palabras',
    taxStatusUs501c3: 'Estados Unidos: 501(c)(3)',
    timezoneDescription:
      'La zona horaria de este lugar: sus eventos, estancias y horarios de apertura se escriben en ella dondequiera que se muestren y quienquiera que los lea. Un lugar nuevo empieza en la zona horaria del propio sitio. Una vez guardada, solo un superusuario la corrige, y cada sesión del lugar conserva su hora de reloj en la zona corregida.',
    timezoneRequired: 'Un lugar tiene una zona horaria: elija una.',
  },
}

/** Spanish as one of Payload's languages, for the map in `../index.ts`. */
export const es: PluginLanguage = {
  dateFNSKey: 'es',
  translations: esTranslations,
}
