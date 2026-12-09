import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The content module's panel strings in French, key for key with `en.ts`. */
export const frTranslations: PluginDefaultTranslationsObject = {
  content: {
    address: 'Adresse',
    addressDescription:
      'Où il se trouve, pour autant qu’on le sache : une rue, une ville, ou les deux.',
    biographies: 'Biographies',
    biography: 'Biographie',
    biographyDescription:
      'Une courte notice publique sur une personne dont parle le site — un intervenant, un auteur, la source d’une citation. Ce n’est pas un compte : rien ici ne se connecte, et rien ici n’en provient.',
    biographyText: 'Biographie',
    biographyTextDescription:
      'Quelques phrases, telles qu’une fiche ou une signature les affiche.',
    born: 'Naissance',
    coordinates: 'Coordonnées',
    coordinatesDescription:
      'Pour un repère sur une carte. Degrés décimaux ; le nord et l’est sont positifs.',
    description: 'Description',
    descriptionDescription:
      'Quelques phrases, telles qu’une fiche les affiche.',
    'dates.circa': 'Approximative (vers)',
    'dates.date': 'Date',
    'dates.end': 'Jusqu’à',
    'dates.endBeforeStart': 'La fin précède le début.',
    'dates.endDescription':
      'Pour une période : sa fin, connue avec la même précision.',
    'dates.precision': 'Précision',
    'dates.precisionDescription':
      'La part de la date qui est connue. Un mois ou une année est enregistré à son premier jour ; une date que personne ne connaît reste vide.',
    'dates.precisions.day': 'Jour',
    'dates.precisions.month': 'Mois',
    'dates.precisions.year': 'Année',
    died: 'Décès',
    earlierName: 'Nom antérieur',
    earlierNameDescription:
      'Le nom sous lequel la personne était connue auparavant, par exemple son nom de naissance. Facultatif.',
    facilities: 'Installations',
    facility: 'Installation',
    facilityDescription:
      'Ce qui se trouve sur le terrain même de l’organization — une salle, un bâtiment, un parcours, un manège — et que d’autres documents nomment. Ce n’est pas un des lieux de l’organization : pas d’adresse propre, rien n’y est réservé, et il ne figure pas dans le pied de page.',
    hoursDescription:
      'Ses heures d’ouverture, lorsqu’elles diffèrent de celles du lieu où il se trouve.',
    coordinatesBoth: 'Indiquez les deux coordonnées ou aucune.',
    kind: 'Type',
    kindDescription: 'Le type, pour l’icône qui l’accompagne.',
    latitude: 'Latitude',
    longitude: 'Longitude',
    'languages.bn': 'Bengali',
    'languages.es': 'Espagnol',
    'languages.fr': 'Français',
    'languages.hi': 'Hindi',
    'languages.sa': 'Sanskrit',
    name: 'Nom',
    nameInScript: 'Nom dans son écriture d’origine',
    nameInScriptDescription:
      'Le nom tel que sa langue l’écrit, affiché avec sa langue indiquée pour que la bonne police et la bonne voix soient utilizées. Facultatif.',
    nameLanguage: 'Sa langue',
    languageRequired: 'Indiquez dans quelle langue il est écrit.',
    people: 'Personnes',
    peopleDescription: 'Les vies dont il fait partie.',
    picture: 'Image',
    place: 'Lieu',
    placeDescription:
      'Un endroit dont parle le site et dont rien ici ne dépend — un bâtiment, un bourg, une ville, un campus ailleurs. Ce n’est pas un des lieux de l’organization : rien n’y est réservé, tenu ni collecté.',
    places: 'Lieux',
    portrait: 'Portrait',
    role: 'Rôle',
    roleDescription: 'Une ligne : une fonction, une charge, une affiliation.',
    summary: 'Résumé',
    summaryDescription:
      'Une phrase ou deux, telles qu’une chronologie les affiche.',
    tenure: 'Mandat',
    tenureDescription:
      'Les dates ou la période qu’une fiche affiche sous le portrait : « 1921–1987 », « Président 1998–2011 ».',
    quote: 'Citation',
    quoteChecked: 'Vérification',
    quoteCheckedAgainst: 'Comparée à',
    quoteCheckedBy: 'Par',
    quoteCheckedDescription:
      'Qui a vérifié le texte par rapport à sa source, quelle édition, et quand. Une citation n’est publiée qu’une fois indiqué ce à quoi elle a été comparée.',
    quoteCheckedOn: 'Le',
    quoteCite: 'En ligne',
    quoteDescription:
      'Une parole, vérifiée par rapport à sa source, que citent les pages et les articles : le texte dans chacune des langues du site, l’original lorsqu’elle a d’abord été dite dans une autre langue, qui l’a dite et d’où elle provient.',
    quoteOriginal: 'L’original',
    quoteOriginalDescription:
      'Le texte tel qu’il a d’abord été dit ou écrit, dans son écriture d’origine, lorsque ce n’est pas la langue du site. Affiché sous la traduction, avec sa langue indiquée.',
    quoteOriginalLanguage: 'Sa langue',
    quoteReference: 'Référence',
    quoteReferenceDescription: 'Volume, section, page ou date.',
    quoteSpeaker: 'Qui l’a dit',
    quoteText: 'Le texte',
    quoteTextDescription:
      'Dans la langue du lecteur : la traduction, dans chacune des langues du site, ou le texte lui-même lorsqu’il a été dit dans cette langue.',
    quoteTranslator: 'Traduction de',
    quoteTranslatorDescription:
      '« Notre traduction », ou la traduction publiée, avec son crédit.',
    quoteTransliteration: 'Translittération',
    quoteTransliterationDescription:
      'L’original en lettres latines, pour la lecture à voix haute. Facultatif.',
    quoteUnchecked:
      'Vérifiez le texte par rapport à sa source, et indiquez laquelle, avant de publier.',
    quoteWork: 'Œuvre',
    quotes: 'Citations',
    timelineEntries: 'Entrées de chronologie',
    timelineEntry: 'Entrée de chronologie',
    timelineEntryDescription:
      'Un moment daté que raconte le site — une fondation, une inauguration, un anniversaire — avec les vies dont il fait partie, l’endroit, et quel lieu de l’organization. Une chronologie sur une page est une liste de ces entrées.',
    title: 'Titre',
    when: 'Quand',
    whenDescription:
      'Autant qu’on le sache : un jour, un mois ou une année, approximativement si besoin, et une fin pour une période.',
    linkNone: 'Nulle part',
    linkPage: 'Une page',
    linkUrl: 'Une page externe',
    whereToSend: 'Où envoyer le lecteur',
    whereToSendDescription:
      'La page qui raconte l’histoire en entier, une page externe, ou nulle part. Défini une seule fois ici, pour que chaque mention renvoie au même endroit.',
    'albums.access': 'Qui peut le voir',
    'albums.accessDescription':
      'Tout le monde, toute personne connectée, ou un groupe. Chaque photo a aussi son propre réglage, et un lecteur doit satisfaire aux deux.',
    'albums.collectionDescription':
      'Des ensembles de photos, chacun visible, une fois publié, par les personnes que nomme son réglage. Ses photos s’ajoutent dans les photos d’album, chacune vérifiée avant que quiconque hors du panneau ne la voie.',
    'albums.consent.altMissing':
      '{{count}} photo(s) approuvée(s) n’ont pas encore de texte alternatif dans la langue par défaut du site. Rédigez-le avant de publier.',
    'albums.consent.at': 'Quand',
    'albums.consent.by': 'Par',
    'albums.consent.description':
      'Demandé à chaque publication, et conservé avec qui l’a confirmé et quand.',
    'albums.consent.required': 'Confirmez ceci avant de publier l’album.',
    'albums.consent.stored': 'Dernière confirmation',
    'albums.consent.storedDescription':
      'Qui a confirmé la phrase ci-dessus lors de la dernière publication de l’album, quand, et la phrase telle qu’elle était rédigée.',
    'albums.consent.storedWording': 'Ce qui a été confirmé',
    'albums.consent.wording':
      'Toutes les personnes reconnaissables sur les photos de cet album ont accepté d’y figurer, et aucun enfant reconnaissable n’y figure sans l’accord d’un parent ou d’un tuteur.',
    'albums.cover': 'Couverture',
    'albums.coverDescription':
      'L’une des photos de l’album. Un album public en demande une approuvée et publique.',
    'albums.coverNotPublic':
      'La couverture d’un album public est l’une de ses photos, approuvée et publique.',
    'albums.coverRequired':
      'Un album public a besoin d’une couverture : une photo approuvée et publique.',
    'albums.date': 'Date',
    'albums.dateDescription': 'La date des photos, pour classer les albums.',
    'albums.description': 'Description',
    'albums.descriptionDescription': 'Quelques phrases sur l’album.',
    'albums.group': 'Photos',
    'albums.photos.access': 'Qui peut la voir',
    'albums.photos.accessDescription':
      'Toute personne connectée, sauf choix contraire. Un lecteur doit aussi satisfaire au réglage de l’album : une photo peut donc être plus restreinte que son album, jamais plus ouverte.',
    'albums.photos.album': 'Album',
    'albums.photos.caption': 'Légende',
    'albums.photos.captionDescription': 'Affichée avec la photo.',
    'albums.photos.collectionDescription':
      'Les photos des albums, un fichier chacune. Rien ici n’est visible hors du panneau tant que la photo n’est pas approuvée et son album publié.',
    'albums.photos.people': 'Qui y figure',
    'albums.photos.peopleBeforeApproval':
      'Indiquez qui est reconnaissable sur la photo avant de l’approuver.',
    'albums.photos.peopleDescription': 'Qui est reconnaissable sur la photo.',
    'albums.photos.peopleOptions.adults': 'Adultes uniquement',
    'albums.photos.peopleOptions.minors': 'Dont un enfant',
    'albums.photos.peopleOptions.none': 'Personne',
    'albums.photos.plural': 'Photos d’album',
    'albums.photos.review': 'Vérification',
    'albums.photos.reviewAt': 'Vérifiée le',
    'albums.photos.reviewBy': 'Vérifiée par',
    'albums.photos.reviewNote': 'Remarque',
    'albums.photos.reviewStatus': 'Statut',
    'albums.photos.reviewStatuses.approved': 'Approuvée',
    'albums.photos.reviewStatuses.pending': 'En attente de vérification',
    'albums.photos.reviewStatuses.withheld': 'Retenue',
    'albums.photos.singular': 'Photo d’album',
    'albums.photos.tagsDescription':
      'Le sujet de cette photo, lorsqu’il diffère de celui de son album.',
    'albums.photos.uploadedBy': 'Ajoutée par',
    'albums.photosDescription':
      'Les photos de l’album, dans leur ordre d’affichage. Faites glisser pour réordonner.',
    'albums.plural': 'Albums',
    'albums.singular': 'Album',
    'albums.title': 'Titre',
    'albums.wallUnknown': 'Aucun groupe « {{value}} » n’est proposé.',
    'albums.access.member': 'Toute personne connectée',
    'albums.access.public': 'Tout le monde',
    'kinds.building': 'Bâtiment',
    'kinds.campus': 'Campus',
    'kinds.city': 'Ville',
    'kinds.hall': 'Salle',
    'kinds.room': 'Pièce',
    'kinds.shop': 'Boutique',
    'kinds.town': 'Bourg',
    postKind: 'Type',
    postKindDescription:
      'Le genre d’écrit. Il détermine où l’article est listé et l’adresse à laquelle il répond.',
    'postKinds.announcement': 'Annonce',
    'postKinds.announcementDescription':
      'Les nouvelles de l’organization, listées sous /announcements.',
    'postKinds.article': 'Article',
    'postKinds.articleDescription': 'Un texte, listé sous /articles.',
    'postKinds.report': 'Compte rendu',
    'postKinds.reportDescription':
      'Ce qui s’est passé lors d’un événement, listé sous /reports et sur la page de l’événement.',
    postKindUnknown: 'Aucun type « {{kind}} » n’est proposé.',
    postPath: 'Adresse',
    postPathDescription:
      'L’adresse de l’article sur le site, d’après son type et son slug. Modifier l’un ou l’autre la change, et l’ancienne adresse redirige.',
    'blocks.bannerError': 'Erreur',
    'blocks.bannerInfo': 'Information',
    'blocks.bannerSuccess': 'Succès',
    'blocks.bannerWarning': 'Avertissement',
    'blocks.callToAction': 'Appel à l’action',
    'blocks.callsToAction': 'Appels à l’action',
    'blocks.codeCss': 'CSS',
    'blocks.codeJavascript': 'Javascript',
    'blocks.codeTypescript': 'Typescript',
    'blocks.form': 'Bloc de formulaire',
    'blocks.formEnableIntro': 'Activer le contenu d’introduction',
    'blocks.formIntro': 'Contenu d’introduction',
    'blocks.forms': 'Blocs de formulaire',
    'blocks.promoCard': 'Encart promotionnel',
    'blocks.promoCards': 'Encarts promotionnels',
    'blocks.promoEyebrowDescription':
      'Petite étiquette au-dessus du titre — « Nouveau », « Ce mois-ci ». Facultatif.',
    'blocks.promoImageDescription':
      'Facultatif. Les recadrages larges conviennent le mieux — l’encart est étroit et un recadrage en hauteur repousse le texte hors du panneau.',
    'blocks.document': 'Document',
    'blocks.documentDate': 'Date',
    'blocks.documentLabel': 'Libellé',
    'blocks.documentList': 'Documents',
    'blocks.documentLists': 'Listes de documents',
    'blocks.documents': 'Documents',
    'blocks.documentsHeading': 'Titre',
    'blocks.galleries': 'Galeries',
    'blocks.gallery': 'Galerie',
    'blocks.galleryCaption': 'Légende',
    'blocks.galleryCaptionDescription': 'Une ligne sous l’image. Facultatif.',
    'blocks.galleryColumns': 'Colonnes',
    'blocks.galleryColumnsDescription':
      'Combien par rangée en pleine largeur ; toujours une seule sur un téléphone.',
    'blocks.galleryPicture': 'Image',
    'blocks.galleryPictures': 'Images',
    'blocks.quote': 'Citation',
    'blocks.quoteAttribution': 'Attribution',
    'blocks.quoteAttributionDescription':
      'Pour une source qui n’est pas une personne ou n’a pas de notice : un rapport, un comité. Affichée à côté de la personne lorsque les deux sont indiquées.',
    'blocks.quoteCite': 'Cité depuis',
    'blocks.quoteRecord': 'Une citation vérifiée',
    'blocks.quoteRecordDescription':
      'Une citation enregistrée, avec son original et sa source. Laissez vide pour saisir une parole ici à la place.',
    'blocks.quoteCiteDescription':
      'L’adresse d’où provient le texte, s’il est en ligne.',
    'blocks.quoteSource': 'Qui l’a dit',
    'blocks.quoteSourceDescription':
      'Une biographie ; le nom renvoie là où sa notice l’indique.',
    'blocks.quoteText': 'Le texte',
    'blocks.quotes': 'Citations',
    'blocks.personFacts': 'Repères sur une personne',
    'blocks.personFactsBiography': 'De qui',
    'blocks.personFactsBiographyDescription':
      'La biographie d’où sont tirés les repères : le portrait, les noms, les dates, le rôle et le mandat.',
    'blocks.personFactsPlural': 'Repères sur des personnes',
    'blocks.video': 'Vidéo',
    'blocks.videoPoster': 'Affiche',
    'blocks.videoPosterDescription':
      'Ce qui remplace la vidéo jusqu’à ce que le visiteur la lance. Sans affiche, une simple commande.',
    'blocks.videoTitle': 'Titre',
    'blocks.videoTitleDescription':
      'Ce que la commande annonce de la vidéo ; lu à voix haute par un lecteur d’écran.',
    'blocks.videoUnknown':
      'Seule une adresse YouTube ou Vimeo peut être affichée.',
    'blocks.videoUrl': 'Adresse de la vidéo',
    'blocks.videoUrlDescription':
      'Une adresse YouTube ou Vimeo. Rien du lecteur vidéo ne se charge avant que le visiteur ne lance la vidéo, et alors depuis l’adresse sans pistage du lecteur.',
    'blocks.videos': 'Vidéos',
    'panelPreset.description':
      'La disposition du panneau. Les colonnes, les lignes, l’appel à l’action et le widget gardent leur forme quel que soit le choix.',
    'panelPreset.groups': 'Cette disposition prend {{count}} colonnes.',
    'panelPreset.items':
      'Cette disposition prend {{count}} lignes par colonne.',
    'panelPreset.label': 'Disposition',
    'panelPreset.noWidget':
      'Cette disposition n’a pas de place pour un widget ; choisissez « Liens + vedette » ou retirez-le.',
    'panelPreset.unknown': 'Aucune disposition « {{layout}} » n’est proposée.',
    'panelPreset.widgetRequired':
      'Cette disposition demande un widget à côté des colonnes.',
    'panelPresets.described': 'Liens décrits',
    'panelPresets.describedDescription':
      'Jusqu’à quatre colonnes de lignes avec une icône, un titre et une ligne de texte.',
    'panelPresets.feature': 'Liens + vedette',
    'panelPresets.featureDescription':
      'Jusqu’à quatre colonnes et exactement un widget à côté.',
    'panelPresets.links': 'Liens',
    'panelPresets.linksDescription': 'Une à trois colonnes simples de liens.',
    'panelPresets.tiles': 'Tuiles',
    'panelPresets.tilesDescription':
      'Deux à quatre tuiles riches sur une rangée, chacune avec une image ou une icône.',
    'listing.block': 'Liste de contenus',
    'listing.blocks': 'Listes de contenus',
    'listing.collection': 'Collection',
    'listing.collectionRequired': 'Choisissez une collection à lister.',
    'listing.filters.albumTags': 'Étiquettes de l’album',
    'listing.filters.beneath': 'Sous la page',
    'listing.filters.inside': 'Dans',
    'listing.filters.tags': 'Étiquettes',
    'listing.from': 'Depuis',
    'listing.thisMonth': 'Ce mois-ci, toutes années confondues',
    'listing.thisMonthDescription':
      'Ce qui est tombé pendant le mois en cours, quelle que soit l’année : les anniversaires. Une date connue seulement à l’année n’y figure jamais.',
    'listing.thisMonthNotDated':
      'Seule une collection dont les dates gardent leur précision peut être limitée à ce mois.',
    'listing.intro': 'Introduction',
    'listing.limit': 'Nombre',
    'listing.limitNotTaken': 'Cet aspect présente {{counts}} éléments.',
    'listing.notListable': 'Rien ne liste « {{collection}} ».',
    'listing.selection': 'Sélection',
    'listing.selectionDescription':
      'Choisis à la main, dans cet ordre. Un document que personne ne peut encore lire est omis lorsque la page est affichée.',
    'listing.sort': 'Ordre',
    'listing.sorts.default': 'Selon l’ordre de la collection',
    'listing.sorts.newest': 'Plus récents d’abord',
    'listing.sorts.oldest': 'Plus anciens d’abord',
    'listing.sorts.title': 'Par titre',
    'listing.source': 'Afficher',
    'listing.sources.children': 'Les pages sous celle-ci',
    'listing.sources.collection': 'Une collection',
    'listing.sources.selection': 'Une sélection',
    'listing.until': 'Jusqu’à',
    'listing.variant': 'Aspect',
    'listing.variantDescription': 'Vide : l’aspect par défaut de la vue.',
    'listing.variantUnknown':
      'Aucun aspect « {{variant}} » n’affiche la vue {{view}}.',
    'listing.view': 'Vue',
    'listing.viewNotFed':
      'La vue {{view}} ne peut pas afficher {{collection}} : ses éléments n’ont pas ce dont la vue a besoin.',
    'listing.viewRequired': 'Choisissez une vue.',
    'listing.viewUndrawn': 'Rien n’affiche encore la vue {{view}}.',
    'listing.views.calendar': 'Calendrier',
    'listing.views.cards': 'Fiches',
    'listing.views.carousel': 'Carrousel',
    'listing.views.gallery': 'Galerie',
    'listing.views.list': 'Liste',
    'listing.views.map': 'Carte',
    'listing.views.schedule': 'Programme',
    'listing.views.timeline': 'Chronologie',
    'listing.variants.agenda': 'Agenda',
    'listing.variants.default': 'Par défaut',
    'listing.variants.month':
      'Grille mensuelle, avec l’agenda sur un téléphone',
    'footer.navigation': 'Navigation',
    'footer.social': 'Réseaux sociaux',
    'footer.utility': 'Liens pratiques',
    'header.ctaFilled': 'Plein',
    'header.ctaFilledDescription':
      'Plein pour l’action principale. Avec deux appels à l’action, n’en mettez qu’UN en plein — deux boutons pleins concurrents sont le moyen le plus courant de réduire les clics sur les deux.',
    'header.ctaOutline': 'Contour',
    'header.ctasDescription':
      'Boutons mis en avant à droite de la barre. Deux au plus — un troisième cesse d’être mis en avant et devient un menu.',
    'header.groupHeadingDescription':
      'Titre de colonne. Facultatif — laissez vide pour une colonne sans titre.',
    'header.groupsDescription':
      'Laissez les groupes vides pour un simple lien sans menu déroulant.',
    'header.iconDescription':
      'Facultatif. Une icône téléversée ci-dessous remplace celle-ci.',
    'header.iconUploadDescription':
      'Facultatif. Remplace l’icône ci-dessus — pour un blason ou un logo.',
    'header.itemDescriptionDescription':
      'Une ligne. C’est ce qui rend un méga-menu utile plutôt qu’une longue liste — elle dit à chacun ce qu’il trouvera avant de cliquer.',
    'header.labelDescription': 'Le texte dans la barre de navigation.',
    'header.linkDescription':
      'Facultatif. Laissez vide pour une section qui ouvre seulement un panneau et n’a pas de page propre.',
    'header.noticeDismissibleDescription':
      'Permettre au visiteur de le fermer. La fermeture est mémorisée par navigateur pour cet avis et son texte : modifier le message l’affiche de nouveau à tout le monde.',
    'header.noticeInfo': 'Information',
    'header.noticeToneDescription':
      'Information pour une nouvelle, urgent pour une fermeture ou un avis de sécurité. L’avis urgent est volontairement sobre plutôt que rouge sur blanc — voir les notes du système de design sur le contraste.',
    'header.noticeUrgent': 'Urgent',
    'header.noticesDescription':
      'Bandeaux au-dessus de l’en-tête, empilés dans cet ordre. Faites glisser pour réordonner — la première ligne s’affiche en haut. Pour une fermeture, un appel ou un événement ; pas pour un contenu permanent, qui a sa place sur une page.',
    'header.panelHeadingDescription': 'Titre facultatif dans le panneau.',
    'header.panelIntroDescription':
      'Facultatif. Une phrase ou deux pour présenter la section.',
    'header.widgetDescription':
      'À côté des colonnes : un encart promotionnel, ou une liste toujours à jour — le prochain événement, le dernier numéro. La disposition indique si le panneau en accepte un.',
    'hero.highImpact': 'Impact fort',
    'hero.lowImpact': 'Impact faible',
    'hero.mediaDescription':
      'Image ou vidéo. Une vidéo est lue en sourdine et en boucle, avec une commande de pause, et remplacée par l’affiche ci-dessous pour les visiteurs qui préfèrent réduire les animations.',
    'hero.mediumImpact': 'Impact moyen',
    'hero.none': 'Aucun',
    'hero.posterDescription':
      'Utilizée seulement lorsque l’arrière-plan ci-dessus est une vidéo. Affichée avant le début de la lecture, à la place de la vidéo lorsque les animations sont réduites, ENTIÈREMENT à la place de la vidéo sur les écrans étroits et les connexions limitées, et mesurée pour ajuster le voile de contraste du texte — un arrière-plan vidéo sans affiche se rabat sur un voile plus sombre et n’affiche rien du tout sur un téléphone.',
    'hero.tab': 'Bannière',
    'hero.type': 'Type',
    'legal.collectionDescription':
      'Conditions, confidentialité et politique relative aux cookies. Augmentez la version quand le fond change — c’est ce qui déclenche une nouvelle acceptation.',
    'legal.effectiveDescription':
      'La date d’entrée en vigueur de cette version.',
    'legal.slugCharacters':
      'N’utilizez que des minuscules, des chiffres et des traits d’union.',
    'legal.slugOneSegment':
      'Saisissez seulement le dernier segment du chemin : « terms », pas « /en/legal/terms ». La langue et le préfixe /legal/ sont ajoutés pour vous.',
    'legal.slugRequired': 'Un slug est requis.',
    'legal.slugSpaced': 'Un slug ne peut ni commencer ni finir par une espace.',
    'legal.typeTaken':
      'Un document « {{value}} » existe déjà. Modifiez celui-là, ou choisissez « Autre » pour un document supplémentaire.',
    'legal.kindCookies': 'Politique relative aux cookies',
    'legal.kindDescription':
      'Le type de document. `terms` est particulier : c’est celui que les utilizateurs acceptent à l’inscription. Seul « Autre » peut être utilizé plus d’une fois.',
    'legal.kindOther': 'Autre',
    'legal.kindPrivacy': 'Politique de confidentialité',
    'legal.kindTerms': 'Conditions d’utilization',
    'legal.slugDescription':
      'Saisissez un seul mot : par exemple privacy — sans barre oblique. Le site en construit l’adresse complète : elle devient /en/legal/privacy en anglais et le même chemin dans toutes les autres langues. Évitez de le modifier une fois publié : des services externes y renvoient.',
    'legal.versionDescription':
      'À augmenter UNIQUEMENT pour un changement de fond. Pour les conditions d’utilization, cela déclenche une nouvelle acceptation par chaque utilizateur : une correction de coquille ne doit pas y toucher.',
    'legal.featureDescription':
      'La fonctionnalité que couvre le passage ouvert par cette balise. La vérification lit dans ces balises ce que couvre le texte de chaque langue ; la page n’en affiche rien.',
    'legal.featureLabel': 'Couvre',
    'legal.featureLabels': 'Balises de fonctionnalité',
    'legal.group': 'Documents juridiques',
    'legal.placeholderLabel': 'Espace réservé',
    'legal.placeholderLabels': 'Espaces réservés',
    'legal.placeholderNoteDescription':
      'Ce qu’il reste à faire pour que ce texte soit celui de l’organization. Un document contenant un espace réservé n’est pas publié : retirez-le une fois le texte terminé.',
    'legal.publishRefused': 'Terminez-le avant de publier. {{reasons}}',
    'legal.valueNameDescription':
      'Un nom que la plateforme décide (elle remplit la valeur à chaque enregistrement du document, par exemple accountRecoveryDays), ou l’un de ceux du site (par exemple postalAddress).',
    'legal.valueDescription':
      'Ce que dit le texte. Pour un nom que la plateforme décide, la valeur est remplie à l’enregistrement du document ; pour l’un de ceux du site, écrivez-la ici, dans cette langue. Vide ou entre [crochets], elle empêche la publication du document.',
    'legal.check.checking': 'Vérification…',
    'legal.check.couldNotCheck': 'Vérification impossible pour le moment.',
    'legal.check.dropped': 'Couvert, et désormais désactivé : {{features}}.',
    'legal.check.heading': 'Vérifié par rapport à la configuration',
    'legal.check.moved':
      '{{label}} : le texte indique {{stated}} ; la configuration indique désormais {{now}}.',
    'legal.check.movedGone':
      '{{label}} : le texte indique {{stated}} ; le réglage ne s’applique plus.',
    'legal.check.placeholder':
      'Il contient encore un espace réservé{{where}} : retirez-le une fois que le texte est celui de l’organization.',
    'legal.check.readyToPublish':
      'Rien n’empêche sa publication, et il couvre ce qui est activé.',
    'legal.check.refreshed':
      'Un brouillon reprend les valeurs de la configuration : relisez-le et publiez-le.',
    'legal.check.uncovered': 'Activé, et non couvert : {{features}}.',
    'legal.check.unfilled': 'Valeurs encore à remplir{{where}} : {{names}}.',
    'legal.check.upToDate':
      'Il indique ce que décide la configuration et couvre ce qui est activé.',
    'legal.nudges.none': 'Il n’y en a pas encore.',
    'legal.nudges.publishCookies': 'Publier la politique relative aux cookies',
    'legal.nudges.publishOther': 'Publier « {{title}} »',
    'legal.nudges.publishPrivacy': 'Publier la politique de confidentialité',
    'legal.nudges.publishTerms': 'Publier les conditions d’utilization',
    'link.appearanceDefault': 'Par défaut',
    'link.appearanceDescription': 'Choisissez l’apparence du lien.',
    'link.appearanceOutline': 'Contour',
    'link.customUrl': 'URL personnalisée',
    'link.document': 'Document vers lequel établir un lien',
    'link.internal': 'Lien interne',
    'link.label': 'Libellé',
    'link.newTab': 'Ouvrir dans un nouvel onglet',
    'link.optionalDescription':
      'Laissez tous les champs vides pour omettre entièrement ce lien.',
    'link.titleDescription': 'Résumé du lien affiché en info-bulle',
    'link.url': 'URL',
    'panel.poster.alreadySet':
      'Une affiche est déjà définie. Effacez-la d’abord pour la remplacer.',
    'panel.poster.alt': 'Image fixe de la vidéo d’arrière-plan',
    'panel.poster.couldNotLoad':
      'Impossible de charger le document de la vidéo.',
    'panel.poster.couldNotSave':
      'L’affiche n’a pas pu être enregistrée dans la médiathèque.',
    'panel.poster.frameNotDecoded': 'La vidéo n’a pas pu être décodée ici.',
    'panel.poster.frameNotEncoded': 'L’image n’a pas pu être encodée.',
    'panel.poster.generate': 'Générer l’affiche à partir de la vidéo',
    'panel.poster.generated':
      'Affiche générée. Enregistrez la page pour la conserver.',
    'panel.poster.generating': 'Génération…',
    'panel.poster.loading': 'Chargement de la vidéo…',
    'panel.poster.noCanvas': 'Ce navigateur n’a pas fourni de canevas.',
    'panel.poster.noFile': 'Ce média n’a pas de fichier.',
    'panel.poster.noId':
      'L’affiche a été téléversée, mais aucun identifiant n’a été renvoyé.',
    'panel.poster.notVideo': 'L’arrière-plan ci-dessus n’est pas une vidéo.',
    'panel.poster.pickVideo':
      'Choisissez d’abord un arrière-plan vidéo ci-dessus.',
    'panel.poster.uploading': 'Téléversement de l’affiche…',
    'panel.poster.wentWrong': 'Une erreur s’est produite.',
    'panel.rows.callToAction': 'Appel à l’action',
    'panel.rows.columns': ' ({{count}} colonnes)',
    'panel.rows.filled': 'plein',
    'panel.rows.navItem': 'Élément de navigation',
    'panel.rows.notice': 'Avis',
    'panel.rows.outline': 'contour',
    'panel.rows.plainLink': ' (lien simple)',
    'panel.rows.rowItem': 'Élément de rangée',
    'panel.rows.urgentNotice': 'Avis urgent',
    'formAnswers.answerDescription':
      'Affiché dès que cette option est choisie : où se trouve déjà la réponse à une telle question, en une phrase. Le visiteur peut quand même écrire.',
    'formAnswers.answerLinkLabelDescription':
      'Le texte du lien, par ex. « Visiter la boutique ». Vide : « Ouvrir la page ».',
    'formAnswers.suggestPagesDescription':
      'Pendant qu’un visiteur écrit une longue réponse, proposer jusqu’à trois pages du site qui y répondent peut-être déjà, d’après les mots qu’il écrit. Les mots sont recherchés et non conservés ; le formulaire est envoyé comme d’habitude.',
    'formAnswers.answerUrlDescription':
      'La page qui répond, sous forme de chemin du site (/store) ou d’adresse complète. Un chemin s’ouvre dans la langue du visiteur.',
    'formRoutes.deleteRefused':
      'Ce formulaire a des envois ({{count}}), qui ne peuvent être conservés sans lui. Supprimez-les d’abord, ou gardez le formulaire et retirez-le de ses pages.',
    'formRoutes.equalsDescription':
      'La réponse qui l’envoie ici : la valeur d’une option, telle que le champ l’enregistre.',
    'formRoutes.fieldDescription':
      'Le nom du champ dont la réponse décide. Vide : chaque envoi.',
    'formRoutes.keepForDescription':
      'Combien de temps un envoi est conservé avant d’être supprimé : il contient un nom, une adresse et ce que le visiteur a écrit. Vérifié une fois par jour.',
    'formRoutes.keepFor180': '180 jours',
    'formRoutes.keepFor30': '30 jours',
    'formRoutes.keepFor365': 'Un an',
    'formRoutes.keepFor730': 'Deux ans',
    'formRoutes.keepFor90': '90 jours',
    'formRoutes.keepForForever': 'Pour toujours',
    'formRoutes.localeDescription':
      'La langue de la page depuis laquelle le formulaire a été envoyé, dans laquelle son accusé de réception est rédigé.',
    'formRoutes.routesDescription':
      'Les membres de l’équipe à qui l’on écrit quand le formulaire est envoyé, selon le choix du visiteur. Chaque route correspondante est utilizée ; une route sans champ correspond à chaque envoi. L’accusé de réception du visiteur est l’un des e-mails ci-dessus, envoyé à l’adresse qu’il a donnée.',
    'formRoutes.toDescription': 'Où va la notification.',
    'pages.pathDescription':
      'L’adresse de la page sur le site, d’après le slug de son parent et le sien. Déplacer ou renommer une page la change, et les pages en dessous suivent.',
    'pages.slugDescription':
      'La dernière partie de l’adresse de la page. Tirée du titre si elle est laissée vide ; unique parmi les pages sous le même parent.',
    'posts.authorsDescription':
      'Qui peut modifier cet article. Ce n’est pas la signature : un lecteur voit les biographies ci-dessous.',
    'posts.bylineDescription': 'Les noms sous lesquels l’article est affiché.',
    'posts.printedByline': 'Noms sans biographie',
    'posts.printedBylineDescription':
      'Pour un auteur sans biographie : le nom tel qu’il s’affiche, après les biographies ci-dessus.',
    'redirects.byHand': 'Créée à la main',
    'redirects.byMove': 'Laissée par une page déplacée',
    'redirects.fromDescription':
      'Le chemin auquel arrivent les visiteurs, sans la langue : /visit, pas /en/visit. Elle s’applique dans toutes les langues.',
    'redirects.originDescription':
      'Créée à la main, ou laissée par la plateforme lors du déplacement d’une page. Une règle laissée par la plateforme est retirée d’elle-même quand la page revient ou que l’adresse est prise ; modifiez-la, et elle est à vous.',
    'search.authors': 'Noms des auteurs',
    'search.authorsDescription':
      'Noms des auteurs aplatis, pour trouver « l’article de X ». Générés à la synchronization.',
    'search.body': 'Corps du texte',
    'search.bodyDescription':
      'Texte brut aplati du corps du document, pour chercher dans le contenu. Généré à la synchronization — le modifier ici ne change rien et il sera écrasé.',
    'search.collectionDescription':
      'Index de recherche généré. Les lignes sont écrites par les hooks de synchronization — en modifier une ici ne change rien, et elle est écrasée au prochain enregistrement du document source. Utilizez le bouton Réindexer après avoir changé les collections indexées.',
    'search.description': 'Description',
    'search.image': 'Image',
    'search.tags': 'Étiquettes',
    'search.title': 'Titre',
    'search.wallDescription':
      'La restriction d’accès du document source, s’il en a une ; vide signifie tout le monde. Copiée à la synchronization.',
    'tabs.content': 'Contenu',
    'tabs.meta': 'Méta',
    'widths.full': 'Pleine largeur',
    'widths.half': 'Moitié',
    'widths.oneQuarter': 'Un quart',
    'widths.oneThird': 'Un tiers',
    'widths.threeQuarters': 'Trois quarts',
    'widths.twoThirds': 'Deux tiers',
  },
}

/** French as one of Payload's languages, for the map in `../index.ts`. */
export const fr: PluginLanguage = {
  dateFNSKey: 'fr',
  translations: frTranslations,
}
