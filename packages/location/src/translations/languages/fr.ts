import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The location module's panel strings in French, key for key with `en.ts`. */
export const frTranslations: PluginDefaultTranslationsObject = {
  location: {
    activities: 'Activités',
    activitiesDescription:
      'Ce qui revient sans date de fin dans un lieu : un cours quotidien, une réunion hebdomadaire, un program mensuel. Un rendez-vous ponctuel est un événement, et une fermeture un avis ; ni l’un ni l’autre ne modifie une activité.',
    activity: 'Activité',
    activityAttendance: 'Participation',
    activityDescription: 'Description',
    activityHowToJoin: 'Comment participer',
    activityHowToJoinDescription:
      'Ce qu’un nouveau venu doit savoir : venir tôt, la porte à utilizer, le lien pour participer en ligne.',
    activityLeaders: 'Animée par',
    activityLink: 'Lien',
    activityLinkDescription:
      'Où participer en ligne, ou une page qui en dit plus. Facultatif.',
    activityLocation: 'Lieu',
    activityName: 'Nom',
    activityRepeats: 'Récurrence',
    activitySeasonBoth:
      'Indiquez les deux mois de la saison, ou aucun pour tous les mois.',
    activityTime: 'Une heure s’écrit HH:MM, sur 24 heures : 07:30, 19:00.',
    activityTimeRequired: 'Indiquez l’heure de début.',
    activityTimes: 'Horaires',
    activityTimesDescription:
      'Tels que les indique l’horloge du lieu. Une ligne peut ne valoir que pour certains mois ; un horaire qui change avec la saison fait donc deux lignes : 18:00 de novembre à avril, 19:00 de mai à octobre.',
    attendanceBoth: 'Sur place et en ligne',
    attendanceInPerson: 'Sur place',
    attendanceOnline: 'En ligne',
    'phone.labelUnique': 'Un autre numéro a déjà ce libellé.',
    'phone.onePrimary': 'Un seul numéro peut être marqué principal.',
    'phone.primary': 'Principal',
    'phone.primaryDescription':
      'Celui qui est utilizé quand un seul numéro peut être affiché.',
    repeatsDay: 'Jour de la semaine',
    repeatsDays: 'Jours',
    repeatsDaysRequired: 'Choisissez les jours où elle a lieu.',
    repeatsMonthly: 'Mensuelle',
    repeatsMonthlyRequired:
      'Choisissez le jour de la semaine du mois où elle a lieu.',
    repeatsWeek: 'Lequel',
    repeatsWeekly: 'Hebdomadaire',
    seasonFrom: 'Depuis',
    seasonUntil: 'Jusqu’à',
    timeEnd: 'Fin',
    timeStart: 'Début',
    'weeks.first': 'Premier',
    'weeks.fourth': 'Quatrième',
    'weeks.last': 'Dernier',
    'weeks.second': 'Deuxième',
    'weeks.third': 'Troisième',
    acknowledgmentDescription:
      'Ce qu’un reçu et un relevé annuel indiquent des biens ou services fournis en contrepartie. Laissé vide : la phrase 501(c)(3) lorsque c’est le statut, et rien sinon.',
    activeDescription:
      'Un lieu inactif est conservé pour son historique et n’apparaît nulle part : ni dans le pied de page, ni dans aucun sélecteur, et sa page disparaît.',
    address: 'Adresse',
    addressDescription:
      'L’adresse physique de ce lieu. Ses identifiants cartographiques alimentent le lien « Itinéraire » de la page du lieu.',
    alternateNameDescription:
      'Le nom que lui donnent les gens, lorsqu’il diffère du nom officiel : « la grande salle », « l’ancienne bibliothèque ».',
    containedInPlaceDescription:
      'Le lieu plus vaste dans lequel il se trouve officiellement, lorsque la ville postale ne le dit pas : un quartier, un campus, une commune.',
    deleteRefused:
      'Ce lieu ne peut pas être supprimé tant que des enregistrements qui en ont besoin le désignent : {{dependents}}. Déplacez-les d’abord vers un autre lieu, ou supprimez-les.',
    descriptionDescription:
      'Affichée sur la page de ce lieu. Courte et destinée au public — ce n’est pas l’endroit pour des notes internes.',
    taxIdDescription:
      'Numéro d’identification d’employeur (EIN), par ex. 12-3456789. Seul le format est vérifié, jamais auprès de l’IRS.',
    taxIdInvalidUs: 'L’EIN doit être au format 12-3456789',
    group: 'Lieux',
    heroImageDescription: 'Affichée en haut de la page de ce lieu.',
    hoursDescription:
      'Les heures d’ouverture. Une ligne indique les jours qu’elle couvre et les horaires ; une note précise à quoi sert la ligne (« Grande salle », « Boutique », « Sur rendez-vous »).',
    legalEntitiesDescription:
      'Qui, en droit, reçoit l’argent : le nom, l’EIN, l’adresse et le signataire qu’impriment les reçus et les relevés annuels. Un lieu indique l’entité juridique à laquelle il appartient ; un lieu qui n’en indique aucune appartient à celle du lieu principal.',
    legalEntityDescription:
      'L’entité juridique à laquelle appartient ce lieu : celle dont le nom et l’EIN figurent sur un reçu pour l’argent reçu ici. Laissé vide : celle du lieu principal.',
    legalNameDescription:
      'La dénomination légale telle qu’elle figure sur les déclarations à l’IRS (par ex. le formulaire 990) ou sur la lettre de détermination. Peut différer du nom affiché sur le site.',
    locationHeader: 'En-tête de lieu',
    locationHeaderLocationDescription:
      'Le lieu dont cet en-tête affiche l’adresse, les téléphones, les horaires et la fiche de contact.',
    locationHeaders: 'En-têtes de lieu',
    locationLabel: 'Lieu',
    locationOptionalDescription:
      'Le lieu physique auquel ceci est associé, le cas échéant — affiché sur la page de ce lieu.',
    locationRequiredDescription: 'Le lieu physique auquel ceci appartient.',
    locationsDescription:
      'Les lieux depuis lesquels l’organization exerce. Chaque lieu actif a sa propre page et un lien dans le pied de page.',
    mailingAddressDescription:
      'L’adresse postale figurant dans l’en-tête d’une lettre.',
    emailDescription:
      'L’adresse à laquelle on écrit à ce lieu : celle à laquelle un formulaire de contact envoie lorsqu’il est acheminé ici. Lue par l’équipe ; non affichée sur le site.',
    formRouteLocationDescription:
      'Ou un lieu, à qui l’on écrit à sa propre adresse : un changement d’adresse se fait ainsi une seule fois, sur le lieu.',
    mainDescription:
      'Le lieu principal : celui auquel appartient un don lorsque rien d’autre n’est indiqué, dont l’entité juridique est celle de tout lieu qui n’en a pas, et depuis lequel la boutique est gérée. Un seul lieu est principal ; cocher celui-ci retire la marque de l’autre.',
    pagesDescription:
      'Les pages consacrées à ce lieu. Lorsque les pages sous /locations appartiennent aux rédacteurs, celle dont le slug est celui de ce lieu est sa page ; un lieu qui n’en a aucune ici n’a pas encore de page.',
    phonesDescription:
      'Les numéros de téléphone de ce lieu — une ligne principale, la ligne directe d’un coordinateur, une ligne hors horaires, etc. Chacun s’affiche comme lien tel: sur la page du lieu.',
    religiousBenefitsOnly:
      'Le donateur ne reçoit que des avantages religieux immatériels',
    religiousBenefitsOnlyDescription:
      'Pour une organization religieuse : un reçu indique alors qu’aucun bien ni service n’a été fourni, hormis des avantages religieux immatériels. Décoché : qu’aucun n’a été fourni.',
    signatoryNameDescription:
      'Imprimé sous la signature, par ex. « Jane Doe ».',
    signatoryTitleDescription:
      'Imprimé sous le nom, par ex. « Directrice générale ».',
    signature: 'Signature',
    signatureDescription:
      'L’image de la signature du signataire autorisé, intégrée au cachet de chaque reçu et de chaque lettre.',
    taxStatementDescription:
      'La phrase propre à l’organization sur son statut fiscal, par langue, pour la page de don et le reçu. Lorsqu’elle est rédigée, c’est ce que dit le site ; pour le 501(c)(3), elle peut rester vide et le site la formule. Une organization exonérée au titre d’une autre disposition, ou dans un autre pays, rédige ici la sienne.',
    taxStatusDescription:
      'Ce qu’est l’organization au regard du droit fiscal. Laissé vide, le site n’en dit rien. La formulation est une affirmation juridique : faites relire par le conseil juridique de l’organization ce que le site imprime alors.',
    taxStatusOther: 'Autre chose : formulez-le avec vos propres mots',
    taxStatusUs501c3: 'États-Unis : 501(c)(3)',
    timeZoneDescription:
      'Le fuseau horaire de ce lieu : ses événements, séjours et heures d’ouverture y sont exprimés partout où ils s’affichent, quel que soit le lecteur. Un nouveau lieu commence dans le fuseau du site. Une fois enregistré, seul un super-utilizateur le corrige, et chaque séance du lieu garde son heure dans le fuseau corrigé.',
    timeZoneRequired: 'Un lieu a un fuseau horaire : choisissez-en un.',
  },
}

/** French as one of Payload's languages, for the map in `../index.ts`. */
export const fr: PluginLanguage = {
  dateFNSKey: 'fr',
  translations: frTranslations,
}
