import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The plugin's admin panel strings in Spanish, key for key with `en.ts`. */
export const esTranslations: PluginDefaultTranslationsObject = {
  content: {
    address: 'Dirección',
    addressDescription:
      'Dónde se encuentra, hasta donde se sabe: una calle, una localidad o ambas.',
    biographies: 'Biografías',
    biography: 'Biografía',
    biographyDescription:
      'Un breve registro público de una persona de la que habla el sitio: un orador, un autor, la fuente de una cita. No es una cuenta: aquí nada inicia sesión y nada procede de una.',
    biographyText: 'Biografía',
    biographyTextDescription:
      'Unas pocas frases, tal como las muestra una tarjeta o una firma.',
    born: 'Nacimiento',
    coordinates: 'Coordenadas',
    coordinatesDescription:
      'Para un marcador en un mapa. Grados decimales; norte y este son positivos.',
    description: 'Descripción',
    descriptionDescription:
      'Unas pocas frases, tal como las muestra una tarjeta.',
    'dates.circa': 'Aproximadamente (hacia)',
    'dates.date': 'Fecha',
    'dates.end': 'Hasta',
    'dates.endBeforeStart': 'El final es anterior al inicio.',
    'dates.endDescription':
      'Para un periodo: cuándo terminó, conocido con la misma precisión.',
    'dates.precision': 'Conocida hasta el',
    'dates.precisionDescription':
      'Cuánto se conoce de la fecha. Un mes o un año se guarda como su primer día; una fecha que nadie conoce se deja vacía.',
    'dates.precisions.day': 'Día',
    'dates.precisions.month': 'Mes',
    'dates.precisions.year': 'Año',
    died: 'Fallecimiento',
    earlierName: 'Nombre anterior',
    earlierNameDescription:
      'El nombre con el que se le conocía antes, como el nombre de nacimiento. Opcional.',
    editorsNote: 'Nota para editores',
    editorsNoteDescription:
      'Para quienes trabajan en este documento. Solo ellos la ven, y solo aquí: nunca aparece en el sitio.',
    facilities: 'Instalaciones',
    facility: 'Instalación',
    facilityDescription:
      'Algo que está en el terreno propio de la organización, una sala, un edificio, un circuito, una atracción, y que otros documentos nombran. No es una sede: no tiene dirección propia, no se reserva nada en ella y no aparece en el pie de página.',
    hoursDescription:
      'Cuándo está abierta, si difiere de la sede en la que se encuentra.',
    coordinatesBoth: 'Indique ambas coordenadas o ninguna.',
    kind: 'Tipo',
    kindDescription: 'Qué tipo es, para el icono con el que se muestra.',
    nameInScript: 'Nombre en su propia escritura',
    nameInScriptDescription:
      'El nombre tal como lo escribe su propio idioma, mostrado con ese idioma marcado para que se usen la tipografía y la voz correctas. Opcional.',
    nameLanguage: 'Su idioma',
    languageRequired: 'Indique en qué idioma está escrito.',
    'outline.empty': 'Un Encabezado {{level}} no tiene texto.',
    'outline.heading': 'Encabezados por revisar',
    'outline.level':
      '«{{text}}» es un Encabezado {{level}}. Un texto usa del Encabezado 2 al Encabezado 4.',
    'outline.skipped':
      '«{{text}}» es un Encabezado {{level}} sin un Encabezado {{missing}} antes.',
    people: 'Personas',
    peopleDescription: 'De qué vidas forma parte.',
    picture: 'Imagen',
    place: 'Lugar',
    placeDescription:
      'Un lugar que el sitio menciona y del que nada aquí depende: un edificio, una localidad, una ciudad, un campus en otra parte. No es una sede: allí no se reserva, celebra ni recauda nada.',
    places: 'Lugares',
    portrait: 'Retrato',
    role: 'Cargo',
    roleDescription: 'Una línea: un cargo, una función, una afiliación.',
    summary: 'Resumen',
    summaryDescription:
      'Una o dos frases, tal como las muestra una cronología.',
    tenure: 'Mandato',
    tenureDescription:
      'Fechas o un periodo, tal como los muestra una tarjeta bajo el retrato: “1921–1987”, “Presidente 1998–2011”.',
    quote: 'Cita',
    quoteChecked: 'Comprobada',
    quoteCheckedAgainst: 'Cotejada con',
    quoteCheckedBy: 'Por',
    quoteCheckedDescription:
      'Quién comprobó las palabras con su fuente, con qué edición y cuándo. Una cita solo se publica cuando aquí consta con qué se comprobó.',
    quoteCheckedOn: 'Fecha',
    quoteCite: 'En línea en',
    quoteDescription:
      'Una frase, comprobada con su fuente, que citan las páginas y las entradas: las palabras en cada idioma del sitio, el original cuando se dijo por primera vez en otro, quién la dijo y de dónde procede.',
    quoteOriginal: 'El original',
    quoteOriginalDescription:
      'Las palabras tal como se dijeron o escribieron por primera vez, en su propia escritura, cuando no es el idioma del sitio. Se muestran bajo la traducción, marcadas con su idioma.',
    quoteOriginalLanguage: 'Su idioma',
    quoteReference: 'Referencia',
    quoteReferenceDescription: 'Volumen, sección, página o fecha.',
    quoteSpeaker: 'Quién lo dijo',
    quoteText: 'Las palabras',
    quoteTextDescription:
      'En el idioma del lector: la traducción, en cada idioma del sitio, o las propias palabras cuando se dijeron en él.',
    quoteTranslator: 'De quién es la traducción',
    quoteTranslatorDescription:
      '“Traducción nuestra”, o la publicada, con su crédito.',
    quoteTransliteration: 'Transliteración',
    quoteTransliterationDescription:
      'El original en letras latinas, para leerlo en voz alta. Opcional.',
    quoteUnchecked:
      'Compruebe las palabras con su fuente, e indique con qué, antes de publicar.',
    quoteWork: 'Obra',
    quotes: 'Citas',
    timelineEntries: 'Hitos de la cronología',
    timelineEntry: 'Hito de la cronología',
    timelineEntryDescription:
      'Un momento fechado que cuenta el sitio, una fundación, una inauguración, un aniversario, con las vidas de las que forma parte, dónde y en qué sede. Una cronología en una página es una lista de estos.',
    title: 'Título',
    when: 'Cuándo',
    whenDescription:
      'Hasta donde se sabe: un día, un mes o un año, aproximado si hace falta, y un final para un periodo.',
    linkNone: 'A ninguna parte',
    linkPage: 'Una página',
    linkUrl: 'Una página externa',
    whereToSend: 'Adónde enviar al lector',
    whereToSendDescription:
      'La página que cuenta la historia completa, una página externa o ninguna parte. Se guarda una sola vez aquí, para que cada mención enlace igual.',
    'albums.access': 'Quién puede verlo',
    'albums.accessDescription':
      'Todos, cualquier persona con sesión iniciada o un grupo. Cada foto tiene también su propio ajuste, y el lector debe cumplir ambos.',
    'albums.collectionDescription':
      'Conjuntos de fotos, cada uno visible para las personas que indica su ajuste una vez publicado. Sus fotos se añaden en las fotos de álbum, y cada una se revisa antes de que nadie fuera del panel la vea.',
    'albums.consent.altMissing':
      '{{count}} foto(s) aprobada(s) aún no tienen texto alternativo en el idioma predeterminado del sitio. Escríbalo antes de publicar.',
    'albums.consent.at': 'Cuándo',
    'albums.consent.by': 'Por',
    'albums.consent.description':
      'Se pregunta en cada publicación y se guarda con quién lo confirmó y cuándo.',
    'albums.consent.required': 'Confírmelo antes de publicar el álbum.',
    'albums.consent.stored': 'Última confirmación',
    'albums.consent.storedDescription':
      'Quién confirmó la frase de arriba cuando se publicó el álbum por última vez, cuándo, y la frase tal como decía entonces.',
    'albums.consent.storedWording': 'Lo que se confirmó',
    'albums.consent.wording':
      'Todas las personas reconocibles en las fotos de este álbum aceptaron aparecer, y no se muestra a ningún menor reconocible sin el consentimiento de uno de sus padres o de su tutor.',
    'albums.cover': 'Portada',
    'albums.coverDescription':
      'Una de las fotos del propio álbum. Un álbum público necesita una que esté aprobada y sea pública.',
    'albums.coverNotPublic':
      'La portada de un álbum público es una de sus propias fotos, aprobada y pública.',
    'albums.coverRequired':
      'Un álbum público necesita una portada: una foto aprobada y pública.',
    'albums.date': 'Fecha',
    'albums.dateDescription':
      'Cuándo se tomaron las fotos, para ordenar los álbumes.',
    'albums.description': 'Descripción',
    'albums.descriptionDescription': 'Unas pocas frases sobre el álbum.',
    'albums.group': 'Fotos',
    'albums.photos.access': 'Quién puede verla',
    'albums.photos.accessDescription':
      'Cualquier persona con sesión iniciada, salvo que elija otra cosa. El lector también debe cumplir el ajuste del álbum, así que una foto puede ser más restringida que su álbum, nunca más abierta.',
    'albums.photos.album': 'Álbum',
    'albums.photos.caption': 'Pie de foto',
    'albums.photos.captionDescription': 'Se muestra con la foto.',
    'albums.photos.collectionDescription':
      'Las fotos de los álbumes, un archivo cada una. Nada de aquí se muestra fuera del panel hasta que se aprueba y se publica su álbum.',
    'albums.photos.people': 'Quién aparece',
    'albums.photos.peopleBeforeApproval':
      'Indique quién es reconocible en la foto antes de aprobarla.',
    'albums.photos.peopleDescription': 'Quién es reconocible en la foto.',
    'albums.photos.peopleOptions.adults': 'Solo adultos',
    'albums.photos.peopleOptions.minors': 'Algún menor',
    'albums.photos.peopleOptions.none': 'Nadie',
    'albums.photos.plural': 'Fotos de álbum',
    'albums.photos.consentDescription':
      'Se pregunta cuando se aprueba una foto de un álbum publicado o se muestra a más personas, y se guarda con su revisión.',
    'albums.photos.consentRequired':
      'Confírmelo antes de mostrar la foto en su álbum publicado.',
    'albums.photos.review': 'Revisión',
    'albums.photos.reviewConsentWording': 'Lo que se confirmó',
    'albums.photos.reviewAt': 'Revisada el',
    'albums.photos.reviewBy': 'Revisada por',
    'albums.photos.reviewNote': 'Nota',
    'albums.photos.reviewStatus': 'Estado',
    'albums.photos.reviewStatuses.approved': 'Aprobada',
    'albums.photos.reviewStatuses.pending': 'Pendiente de revisión',
    'albums.photos.reviewStatuses.withheld': 'Retenida',
    'albums.photos.singular': 'Foto de álbum',
    'albums.photos.tagsDescription':
      'De qué trata esta foto, cuando difiere de su álbum.',
    'albums.photos.uploadedBy': 'Añadida por',
    'albums.photosDescription':
      'Las fotos del álbum, en el orden en que se muestran. Arrastre para reordenar.',
    'albums.plural': 'Álbumes',
    'albums.singular': 'Álbum',
    'albums.title': 'Título',
    'albums.wallUnknown': 'No se ofrece ningún grupo llamado “{{value}}”.',
    'albums.access.member': 'Cualquier persona con sesión iniciada',
    'albums.access.public': 'Todos',
    'kinds.building': 'Edificio',
    'kinds.campus': 'Campus',
    'kinds.city': 'Ciudad',
    'kinds.hall': 'Sala',
    'kinds.room': 'Habitación',
    'kinds.shop': 'Tienda',
    'kinds.town': 'Localidad',
    createInDefaultLocale:
      'Cree primero este documento en {{language}} y después añada los demás idiomas.',
    postKind: 'Tipo',
    postKindDescription:
      'Qué clase de texto es. Determina dónde se lista la entrada y la dirección en la que responde.',
    'postKinds.announcement': 'Anuncio',
    'postKinds.announcementDescription':
      'Noticias de la organización, listadas en /announcements.',
    'postKinds.article': 'Artículo',
    'postKinds.articleDescription': 'Un texto, listado en /articles.',
    'postKinds.report': 'Informe',
    'postKinds.reportDescription':
      'Lo que ocurrió en un evento, listado en /reports y en la página del evento.',
    postKindUnknown: 'No se ofrece ningún tipo llamado “{{kind}}”.',
    postPath: 'Dirección',
    postPathDescription:
      'La dirección de la entrada en el sitio, a partir de su tipo y su slug. Cambiar cualquiera de los dos la cambia, y la dirección antigua redirige.',
    'blocks.bannerInfo': 'Información',
    'blocks.bannerWarning': 'Advertencia',
    'blocks.callToAction': 'Llamada a la acción',
    'blocks.callsToAction': 'Llamadas a la acción',
    'blocks.codeCss': 'CSS',
    'blocks.codeJavascript': 'Javascript',
    'blocks.codeTypescript': 'Typescript',
    'blocks.form': 'Bloque de formulario',
    'blocks.formEnableIntro': 'Activar contenido de introducción',
    'blocks.formIntro': 'Contenido de introducción',
    'blocks.forms': 'Bloques de formulario',
    'blocks.promoCard': 'Tarjeta promocional',
    'blocks.promoCards': 'Tarjetas promocionales',
    'blocks.promoEyebrowDescription':
      'Etiqueta pequeña sobre el encabezado: “Novedad”, “Este mes”. Opcional.',
    'blocks.promoImageDescription':
      'Opcional. Los recortes anchos funcionan mejor: la tarjeta es estrecha y los recortes altos empujan el texto fuera del panel.',
    'blocks.documentDate': 'Fecha',
    'blocks.documentLabel': 'Etiqueta',
    'blocks.documentLists': 'Listas de documentos',
    'blocks.documentsHeading': 'Encabezado',
    'blocks.galleries': 'Galerías',
    'blocks.gallery': 'Galería',
    'blocks.galleryCaption': 'Pie de foto',
    'blocks.galleryCaptionDescription': 'Una línea bajo la imagen. Opcional.',
    'blocks.galleryColumnsDescription':
      'Cuántas por fila a ancho completo; siempre una en un teléfono.',
    'blocks.galleryPicture': 'Imagen',
    'blocks.galleryPictures': 'Imágenes',
    'blocks.quote': 'Cita',
    'blocks.quoteAttribution': 'Atribución',
    'blocks.quoteAttributionDescription':
      'Para una fuente que no es una persona o no tiene registro: un informe, un comité. Se muestra junto a la persona cuando se indican ambas.',
    'blocks.quoteCite': 'Citada de',
    'blocks.quoteRecord': 'Una cita comprobada',
    'blocks.quoteRecordDescription':
      'Una cita de los registros, con su original y su fuente. Déjelo vacío para escribir aquí una frase.',
    'blocks.quoteCiteDescription':
      'La dirección de donde proceden las palabras, si están en línea.',
    'blocks.quoteSource': 'Quién lo dijo',
    'blocks.quoteSourceDescription':
      'Una biografía; el nombre enlaza adonde indica el registro.',
    'blocks.quoteText': 'Las palabras',
    'blocks.quotes': 'Citas',
    'blocks.personFacts': 'Datos de una persona',
    'blocks.personFactsBiography': 'De quién',
    'blocks.personFactsBiographyDescription':
      'La biografía de la que se leen los datos: el retrato, los nombres, las fechas, el cargo y el mandato.',
    'blocks.personFactsPlural': 'Datos de personas',
    'blocks.video': 'Vídeo',
    'blocks.videoPoster': 'Imagen de portada',
    'blocks.videoPosterDescription':
      'Lo que se muestra en lugar del vídeo hasta que el visitante lo reproduce. Sin ella, un control simple.',
    'blocks.videoTitle': 'Título',
    'blocks.videoTitleDescription':
      'Lo que el control dice que es el vídeo; lo lee en voz alta un lector de pantalla.',
    'blocks.videoUnknown':
      'Solo se puede mostrar una dirección de YouTube o Vimeo.',
    'blocks.videoUrl': 'Dirección del vídeo',
    'blocks.videoUrlDescription':
      'Una dirección de YouTube o Vimeo. Nada del reproductor se carga hasta que el visitante lo reproduce, y entonces desde la dirección sin seguimiento del reproductor.',
    'blocks.videos': 'Vídeos',
    'panelPreset.description':
      'Cómo se distribuye el panel. Las columnas, las filas, la llamada a la acción y el widget conservan su forma, se elija el que se elija.',
    'panelPreset.groups': 'Este diseño admite {{count}} columnas.',
    'panelPreset.items': 'Este diseño admite {{count}} filas por columna.',
    'panelPreset.noWidget':
      'Este diseño no tiene lugar para un widget; elija “Enlaces + destacado” o quítelo.',
    'panelPreset.unknown': 'No se ofrece ningún diseño llamado “{{layout}}”.',
    'panelPreset.widgetRequired':
      'Este diseño requiere un widget junto a las columnas.',
    'panelPresets.described': 'Enlaces descritos',
    'panelPresets.describedDescription':
      'Hasta cuatro columnas de filas con un icono, un título y una línea.',
    'panelPresets.feature': 'Enlaces + destacado',
    'panelPresets.featureDescription':
      'Hasta cuatro columnas y exactamente un widget junto a ellas.',
    'panelPresets.links': 'Enlaces',
    'panelPresets.linksDescription':
      'De una a tres columnas simples de enlaces.',
    'panelPresets.tiles': 'Mosaicos',
    'panelPresets.tilesDescription':
      'De dos a cuatro mosaicos enriquecidos en una fila, cada uno con una imagen o un icono.',
    'listing.block': 'Listado',
    'listing.blocks': 'Listados',
    'listing.collectionRequired': 'Elija una colección para listar.',
    'listing.filters.albumTags': 'Etiquetas del álbum',
    'listing.filters.beneath': 'Debajo de la página',
    'listing.filters.inside': 'Dentro de',
    'listing.filters.tags': 'Etiquetas',
    'listing.from': 'Desde',
    'listing.thisMonth': 'Este mes, de cualquier año',
    'listing.thisMonthDescription':
      'Lo que ocurrió en el mes actual de cualquier año: aniversarios. Una fecha conocida solo hasta el año nunca entra.',
    'listing.thisMonthNotDated':
      'Solo una colección cuyas fechas conservan su precisión puede limitarse a este mes.',
    'listing.intro': 'Introducción',
    'listing.limit': 'Cuántos',
    'listing.limitNotTaken': 'Este aspecto distribuye {{counts}} elementos.',
    'listing.notListable': 'No hay listado para “{{collection}}”.',
    'listing.selectedDocs': 'Selección',
    'listing.selectedDocsDescription':
      'Elegidos a mano, en este orden. Un documento que nadie puede leer aún se omite al dibujar la página.',
    'listing.sort': 'Orden',
    'listing.sorts.default': 'Según el orden de la colección',
    'listing.sorts.newest': 'Más recientes primero',
    'listing.sorts.oldest': 'Más antiguos primero',
    'listing.sorts.title': 'Por título',
    'listing.populateBy': 'Mostrar',
    'listing.populateByOptions.children': 'Las páginas bajo esta',
    'listing.populateByOptions.collection': 'Una colección',
    'listing.populateByOptions.selection': 'Una selección',
    'listing.until': 'Hasta',
    'listing.variant': 'Aspecto',
    'listing.variantDescription':
      'En blanco, se usa el aspecto predeterminado de la vista.',
    'listing.variantUnknown':
      'Ningún aspecto llamado “{{variant}}” dibuja una vista {{view}}.',
    'listing.view': 'Vista',
    'listing.viewNotFed':
      'Una vista {{view}} no puede mostrar {{collection}}: a sus elementos les falta lo que la vista necesita.',
    'listing.viewRequired': 'Elija una vista.',
    'listing.viewUndrawn': 'Todavía nada dibuja una vista {{view}}.',
    'listing.views.calendar': 'Calendario',
    'listing.views.cards': 'Tarjetas',
    'listing.views.carousel': 'Carrusel',
    'listing.views.gallery': 'Galería',
    'listing.views.list': 'Lista',
    'listing.views.map': 'Mapa',
    'listing.views.schedule': 'Horario',
    'listing.views.timeline': 'Cronología',
    'listing.variants.agenda': 'Agenda',
    'listing.variants.default': 'Predeterminado',
    'listing.variants.month':
      'Cuadrícula mensual, con la agenda en un teléfono',
    'footer.navigation': 'Navegación',
    'footer.social': 'Redes sociales',
    'footer.utility': 'Utilidades',
    'footnote.note': 'Nota',
    'footnote.noteDescription':
      'Lo que dice la nota, por ejemplo la fuente que cita. El número se pone solo.',
    'footnote.plural': 'Notas al pie',
    'footnote.singular': 'Nota al pie',
    'glossary.collectionDescription':
      'Términos que un lector puede no conocer, cada uno con un significado breve. Para marcar uno en un texto, seleccione la palabra, pulse Enlace y elija aquí su entrada.',
    'glossary.term': 'Término',
    'glossary.termDescription':
      'La palabra tal como la usa un texto: “fotosíntesis” o “ICMP”.',
    'glossary.expansion': 'Forma completa',
    'glossary.expansionDescription':
      'Para una abreviatura: las palabras que representa.',
    'glossary.meaning': 'Significado',
    'glossary.meaningDescription':
      'Una o dos frases con palabras sencillas, 240 caracteres como máximo.',
    'glossary.page': 'Página con más información',
    'glossary.pageDescription':
      'Una página o una entrada, enlazada debajo del significado. Opcional.',
    'glossary.plural': 'Glosario',
    'glossary.singular': 'Término del glosario',
    'header.ctaFilled': 'Relleno',
    'header.ctaFilledDescription':
      'Relleno para la acción principal. Con dos CTA, rellene solo UNO: dos botones rellenos que compiten son la forma más común de reducir los clics en ambos.',
    'header.ctaOutline': 'Contorno',
    'header.ctasDescription':
      'Botones destacados a la derecha de la barra. Dos como máximo: un tercero deja de destacar y empieza a ser un menú.',
    'header.groupHeadingDescription':
      'Encabezado de la columna. Opcional: déjelo en blanco para una columna sin título.',
    'header.groupsDescription':
      'Deje los grupos vacíos para un enlace simple sin menú desplegable.',
    'header.iconDescription':
      'Opcional. Un icono subido abajo reemplaza a este.',
    'header.iconUploadDescription':
      'Opcional. Reemplaza el icono de arriba. Úselo para un escudo o un logotipo.',
    'header.itemDescriptionDescription':
      'Una línea. Es lo que hace útil un megamenú en lugar de una lista larga: le dice a alguien qué encontrará antes de hacer clic.',
    'header.labelDescription': 'El texto en la barra de navegación.',
    'header.linkDescription':
      'Opcional. Déjelo vacío para una sección que solo abre un panel y no tiene página propia.',
    'header.noticeDismissibleDescription':
      'Permitir que el visitante lo cierre. El cierre se recuerda por navegador para este aviso y su texto, así que editar el mensaje vuelve a mostrarlo a todos.',
    'header.noticeInfo': 'Información',
    'header.noticeToneDescription':
      'Información para noticias, urgente para un cierre o un aviso de seguridad. Urgente es deliberadamente sobrio en lugar de rojo sobre blanco.',
    'header.noticeUrgent': 'Urgente',
    'header.noticesDescription':
      'Franjas sobre la cabecera, apiladas en este orden. Arrastre para reordenar: la primera fila aparece arriba. Para un cierre, una campaña o un evento; no para contenido permanente, que va en una página.',
    'header.panelHeadingDescription': 'Encabezado opcional dentro del panel.',
    'header.panelIntroDescription':
      'Opcional. Una o dos frases que presentan la sección.',
    'header.widgetDescription':
      'Junto a las columnas: una tarjeta promocional, o un listado siempre actualizado: el próximo evento, el último número. El diseño indica si el panel admite uno.',
    'hero.highImpact': 'Alto impacto',
    'hero.lowImpact': 'Bajo impacto',
    'hero.mediaDescription':
      'Imagen o vídeo. Un vídeo se reproduce sin sonido y en bucle, con un control de pausa, y se sustituye por la imagen de portada de abajo para los visitantes que prefieren movimiento reducido.',
    'hero.mediumImpact': 'Impacto medio',
    'hero.posterDescription':
      'Solo se usa cuando el fondo de arriba es un vídeo. Se muestra antes de que empiece la reproducción, en lugar del vídeo con movimiento reducido, EN LUGAR del vídeo por completo en pantallas estrechas y conexiones de datos limitados, y se mide para ajustar la capa de contraste del texto. Un fondo de vídeo sin imagen de portada recurre a una capa más densa y no muestra nada en un teléfono.',
    'hero.tab': 'Banner principal',
    'hero.type': 'Tipo',
    'legal.collectionDescription':
      'Términos, privacidad y políticas de cookies. Aumente la versión cuando cambie el fondo - eso es lo que obliga a aceptarlos de nuevo.',
    'legal.effectiveDescription':
      'La fecha en que entra en vigor esta versión.',
    'legal.slugCharacters': 'Use solo minúsculas, números y guiones.',
    'legal.slugOneSegment':
      'Escriba solo el último segmento de la ruta: «terms», no «/en/legal/terms». El idioma y el prefijo /legal/ se añaden solos.',
    'legal.slugRequired': 'Hace falta un slug.',
    'legal.slugSpaced': 'Un slug no puede empezar ni terminar con un espacio.',
    'legal.typeTaken':
      'Ya existe un documento «{{value}}». Edite ese, o use «Otro» para un documento más.',
    'legal.kindCookies': 'Política de cookies',
    'legal.kindDescription':
      'Qué tipo de documento es. `terms` es especial: es el que los usuarios aceptan al registrarse. Solo “Otro” puede usarse más de una vez.',
    'legal.kindOther': 'Otro',
    'legal.kindPrivacy': 'Política de privacidad',
    'legal.kindTerms': 'Términos de uso',
    'legal.slugDescription':
      'Escriba una palabra: por ejemplo, privacy. Sin barras. El sitio construye la dirección completa a partir de ella, así que pasa a ser /en/legal/privacy en inglés y la misma ruta en los demás idiomas. Evite cambiarla una vez publicada: hay servicios externos que enlazan aquí.',
    'legal.versionDescription':
      'Auméntela SOLO por un cambio sustancial. En los Términos, esto obliga a todos los usuarios a aceptarlos de nuevo, así que corregir una errata no debe tocarla.',
    'legal.featureDescription':
      'La función que cubre el pasaje que abre esta etiqueta. La comprobación lee de estas etiquetas lo que cubre el texto de cada idioma; la página no imprime nada por ella.',
    'legal.featureLabel': 'Cubre',
    'legal.featureLabels': 'Etiquetas de función',
    'legal.group': 'Documentos legales',
    'legal.placeholderLabel': 'Marcador de posición',
    'legal.placeholderLabels': 'Marcadores de posición',
    'legal.placeholderNoteDescription':
      'Lo que falta por hacer antes de que este texto sea el de la organización. Un documento con un marcador de posición no se publica: quítelo cuando el texto esté terminado.',
    'legal.publishRefused': 'Termínelo antes de publicar. {{reasons}}',
    'legal.valueNameDescription':
      'Un nombre que decide la plataforma (rellena el valor cada vez que se guarda el documento, por ejemplo accountRecoveryDays), o uno propio del sitio (por ejemplo postalAddress).',
    'legal.valueDescription':
      'Lo que afirma el texto. Para un nombre que decide la plataforma, se rellena al guardar el documento; para uno propio del sitio, escríbalo aquí, en este idioma. Vacío o entre [corchetes], impide que el documento se publique.',
    'legal.check.checking': 'Comprobando…',
    'legal.check.couldNotCheck': 'No se pudo comprobar en este momento.',
    'legal.check.dropped': 'Cubiertas y ahora desactivadas: {{features}}.',
    'legal.check.heading': 'Comprobado con la configuración',
    'legal.check.moved':
      '{{label}}: indica {{stated}}; la configuración ahora dice {{now}}.',
    'legal.check.movedGone':
      '{{label}}: indica {{stated}}; el ajuste ya no se aplica.',
    'legal.check.placeholder':
      'Aún contiene un marcador de posición{{where}}: quítelo cuando el texto sea el de la organización.',
    'legal.check.readyToPublish':
      'Nada impide publicarlo, y cubre lo que está activado.',
    'legal.check.refreshed':
      'Un borrador indica los valores de la configuración: léalo y publíquelo.',
    'legal.check.uncovered': 'Activadas y sin cubrir: {{features}}.',
    'legal.check.unfilled': 'Valores por rellenar{{where}}: {{names}}.',
    'legal.check.upToDate':
      'Indica lo que decide la configuración y cubre lo que está activado.',
    'legal.nudges.none': 'Todavía no hay ninguno.',
    'legal.nudges.publishCookies': 'Publicar la política de cookies',
    'legal.nudges.publishOther': 'Publicar “{{title}}”',
    'legal.nudges.publishPrivacy': 'Publicar la política de privacidad',
    'legal.nudges.publishTerms': 'Publicar los términos de uso',
    'link.appearanceDefault': 'Predeterminado',
    'link.appearanceDescription': 'Elija cómo se debe mostrar el enlace.',
    'link.appearanceOutline': 'Contorno',
    'link.document': 'Documento al que enlazar',
    'link.internal': 'Enlace interno',
    'link.label': 'Etiqueta',
    'link.optionalDescription':
      'Deje todos los campos en blanco para omitir este enlace por completo.',
    'link.titleDescription':
      'Resumen del enlace que aparecerá como información emergente',
    'link.url': 'URL',
    'panel.poster.alreadySet':
      'Ya hay una imagen de portada. Quítela primero si quiere reemplazarla.',
    'panel.poster.alt': 'Fotograma fijo del vídeo de fondo',
    'panel.poster.couldNotLoad': 'No se pudo cargar el registro del vídeo.',
    'panel.poster.couldNotSave':
      'No se pudo guardar la imagen de portada en la biblioteca de medios.',
    'panel.poster.frameNotDecoded': 'El vídeo no se pudo decodificar aquí.',
    'panel.poster.frameNotEncoded': 'No se pudo codificar el fotograma.',
    'panel.poster.generate': 'Generar la imagen de portada a partir del vídeo',
    'panel.poster.generated':
      'Imagen de portada generada. Guarde la página para conservarla.',
    'panel.poster.generating': 'Generando…',
    'panel.poster.loading': 'Cargando el vídeo…',
    'panel.poster.noCanvas':
      'Este navegador no proporcionó un lienzo de dibujo.',
    'panel.poster.noFile': 'Ese elemento multimedia no tiene archivo.',
    'panel.poster.noId':
      'La imagen de portada se subió, pero no devolvió ningún ID.',
    'panel.poster.notVideo': 'El fondo de arriba no es un vídeo.',
    'panel.poster.pickVideo': 'Primero elija un vídeo de fondo arriba.',
    'panel.poster.uploading': 'Subiendo la imagen de portada…',
    'panel.poster.wentWrong': 'Algo salió mal.',
    'panel.rows.callToAction': 'Llamada a la acción',
    'panel.rows.columns': ' ({{count}} columnas)',
    'panel.rows.filled': 'relleno',
    'panel.rows.navItem': 'Elemento de navegación',
    'panel.rows.notice': 'Aviso',
    'panel.rows.outline': 'contorno',
    'panel.rows.plainLink': ' (enlace simple)',
    'panel.rows.rowItem': 'Elemento de fila',
    'panel.rows.urgentNotice': 'Aviso urgente',
    'formAnswers.answerDescription':
      'Se muestra en cuanto se elige esta opción: dónde está ya la respuesta a esa pregunta, en una frase. El visitante aún puede escribir.',
    'formAnswers.answerLinkLabelDescription':
      'Las palabras del enlace, p. ej., “Visite la tienda”. Vacío: “Abrir la página”.',
    'formAnswers.suggestPagesDescription':
      'Mientras un visitante escribe una respuesta larga, ofrecer hasta tres páginas del sitio que quizá ya la respondan, según las palabras que escribe. Las palabras se consultan y no se guardan; el formulario se envía como siempre.',
    'formAnswers.answerUrlDescription':
      'La página que responde, como ruta del sitio (/store) o dirección completa. Una ruta se abre en el idioma del visitante.',
    'formRoutes.deleteRefused':
      'Este formulario tiene envíos ({{count}}), que no pueden conservarse sin él. Elimínelos antes, o conserve el formulario y quítelo de sus páginas.',
    'formRoutes.doNotRecordSender': 'No registrar quién lo envió',
    'formRoutes.doNotRecordSenderDescription':
      'Un envío de un miembro con sesión iniciada queda vinculado a su cuenta, y el formulario se lo indica. Marque esta casilla para que los envíos de este formulario no queden vinculados.',
    'formRoutes.equalsDescription':
      'La respuesta que lo envía aquí: el valor de una opción, tal como lo guarda el campo.',
    'formRoutes.fieldDescription':
      'El nombre del campo cuya respuesta decide. Vacío: todos los envíos.',
    'formRoutes.keepForDescription':
      'Cuánto tiempo se conserva un envío antes de eliminarlo: contiene un nombre, una dirección y lo que escribió el visitante. Se comprueba una vez al día.',
    'formRoutes.keepFor180': '180 días',
    'formRoutes.keepFor30': '30 días',
    'formRoutes.keepFor365': 'Un año',
    'formRoutes.keepFor730': 'Dos años',
    'formRoutes.keepFor90': '90 días',
    'formRoutes.keepForForever': 'Para siempre',
    'formRoutes.localeDescription':
      'El idioma de la página desde la que se envió el formulario, en el que está escrito su acuse de recibo.',
    'formRoutes.routesDescription':
      'A quién del personal se escribe cuando se envía el formulario, según lo que eligió el visitante. Se usan todas las rutas que coinciden; una ruta sin campo coincide con todos los envíos. El acuse de recibo del propio visitante es uno de los correos de arriba, enviado a la dirección que indicó.',
    'formRoutes.signedInAs': 'Sesión iniciada como',
    'formRoutes.signedInAsDescription':
      'La cuenta que tenía la sesión iniciada cuando se envió. Vacío: sin sesión iniciada, o el formulario no registra quién lo envió.',
    'formRoutes.toDescription': 'Adónde va el aviso.',
    'pages.pathDescription':
      'La dirección de la página en el sitio, a partir del slug de su padre y del suyo propio. Mover o renombrar una página la cambia, y las páginas que están debajo la siguen.',
    'pages.slugDescription':
      'La última parte de la dirección de la página. Se toma del título si se deja vacío; único entre las páginas bajo el mismo padre.',
    'posts.authorsDescription':
      'Quién puede editar esta entrada. No es la firma: el lector ve las biografías de abajo.',
    'posts.bylineDescription': 'Bajo qué nombres se muestra la entrada.',
    'posts.printedByline': 'Nombres sin biografía',
    'posts.printedBylineDescription':
      'Para un autor sin biografía: el nombre tal como se muestra, después de las biografías de arriba.',
    'redirects.byHand': 'Creada a mano',
    'redirects.byMove': 'Dejada por una página movida',
    'redirects.fromDescription':
      'La ruta a la que llegan los visitantes, sin el idioma: /visit, no /en/visit. Se aplica en todos los idiomas.',
    'redirects.originDescription':
      'Creada a mano, o dejada por la plataforma cuando una página se movió. Una regla que dejó la plataforma se elimina sola cuando la página vuelve o la dirección pasa a estar en uso; si la cambia, pasa a ser suya.',
    'search.authors': 'Nombres de autores',
    'search.authorsDescription':
      'Nombres de autores aplanados, para encontrar “el artículo de X”. Se generan al sincronizar.',
    'search.body': 'Texto del cuerpo',
    'search.bodyDescription':
      'Texto plano aplanado del cuerpo del documento, para buscar dentro del contenido. Se genera al sincronizar - editarlo aquí no cambia nada y se sobrescribirá.',
    'search.collectionDescription':
      'Índice de búsqueda generado. Las filas las escriben los hooks de sincronización - editar una aquí no cambia nada y se sobrescribe la próxima vez que se guarda el documento de origen. Use el botón Reindexar después de cambiar qué colecciones se indexan.',
    'search.description': 'Descripción',
    'search.image': 'Imagen',
    'search.tags': 'Etiquetas',
    'search.title': 'Título',
    'search.wallDescription':
      'Quién puede leer el documento de origen, cuando está restringido; vacío significa todos. Se copia al sincronizar.',
    'tabs.content': 'Contenido',
    'tabs.meta': 'Metadatos',
    'widths.full': 'Completo',
    'widths.half': 'Mitad',
    'widths.oneQuarter': 'Un cuarto',
    'widths.oneThird': 'Un tercio',
    'widths.threeQuarters': 'Tres cuartos',
    'widths.twoThirds': 'Dos tercios',
  },
}

/** Spanish as one of Payload's languages, for the map in `../index.ts`. */
export const es: PluginLanguage = {
  dateFNSKey: 'es',
  translations: esTranslations,
}
