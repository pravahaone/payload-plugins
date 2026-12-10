import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The reservation module's panel strings in French, key for key with `en.ts`. */
export const frTranslations: PluginDefaultTranslationsObject = {
  reservation: {
    collectionCustomer: 'Membre',
    collectionCustomers: 'Membres',
    fieldCustomer: 'Membre',
    fieldCustomerSearch: 'Rechercher des membres...',
    fieldCustomerNoResults: 'Aucun membre trouvé',
    fieldCustomerCreateNew: 'Créer un nouveau membre',
    calendarUnknownCustomer: 'Membre inconnu',
    tooltipCustomer: 'Membre :',
    detailCustomer: 'Membre',
    fieldAllowGuestBookingDesc:
      'Autoriser les réservations sans compte membre. « Hériter » utilize la valeur par défaut définie au niveau du plugin.',
    fieldGuestDesc:
      'Coordonnées pour une réservation effectuée sans compte membre. Laissez vide lorsqu’un membre est défini.',
    errorGuestOrCustomerRequired:
      'Une réservation nécessite soit un membre, soit les coordonnées d’un invité.',
    errorGuestAndCustomer:
      'Une réservation ne peut pas avoir à la fois un membre et les coordonnées d’un invité.',
    'attendance.anySessions': 'Au choix parmi ses séances',
    'attendance.wholeEvent': 'L’événement entier',
    'checkIns.byDescription': 'Le membre du personnel à l’accueil.',
    'checkIns.groupDescription':
      'Qui a été enregistré à l’accueil, par séance. Écrit par l’accueil seulement ; le statut ci-dessus suit ces lignes.',
    'checkIns.partyMemberDescription':
      'L’identifiant de la ligne de l’accompagnant ; vide pour le titulaire de l’inscription lui-même.',
    'checkIns.sessionDescription':
      'L’identifiant de la séance dans l’événement.',
    'eventField.description':
      'L’événement concerné, le cas échéant : un compte rendu, ou un article qui l’annonce. Il est listé sur la page de cet événement.',
    'eventField.label': 'Événement',
    'events.attendanceDescription':
      'Si une inscription doit couvrir toutes les séances, ou peut en choisir certaines.',
    'events.cancelledDescription':
      'L’événement est annulé. Sa page reste en ligne et l’indique, les calendriers abonnés en sont informés, et aucune nouvelle inscription n’est acceptée.',
    'events.capacityNeeded':
      'Indiquez une capacité pour la séance « {{session}} » : l’événement accepte des inscriptions.',
    'events.capacityHeld':
      'La séance « {{session}} » garde sa capacité tant que des inscriptions ({{count}}) y occupent ou attendent une place.',
    'events.capacityDescription':
      'En personnes, le demandeur et son groupe compris. Nécessaire tant que l’événement accepte des inscriptions.',
    'events.collectionDescription':
      'Ce à quoi on s’inscrit. Une ligne par événement, une séance par jour ou créneau, chacune avec sa propre capacité.',
    'events.deleteRefused':
      'Cet événement a des inscriptions ({{count}}), qui ne peuvent être conservées sans lui. Annulez-le plutôt, ce qui les annule et prévient chaque personne, ou supprimez d’abord ses inscriptions.',
    'events.locationDescription':
      'Le site qui l’organize, dont ses séances suivent l’heure. Il s’y tient, sauf si un lieu ci-dessous dit où.',
    'events.venueDescription':
      'Où il se tient, en toutes lettres, comme le disent sa page et ses messages : une salle, une adresse. Avec un site ci-dessus, il se tient ici et le site est nommé comme organizateur ; sans site, ceci seul dit où.',
    'events.heroImageDescription':
      'Affichée en haut de la page de l’événement.',
    'events.linksDescription':
      'Les liens que portent le billet et la confirmation : règlement intérieur, itinéraire, program.',
    'events.lodgingDescription':
      'Un lit sur le lieu de l’événement pour les invités qui en ont besoin. Une inscription confirmée qui demande un hébergement obtient une réservation de séjour, en attente jusqu’à ce qu’un coordinateur attribue une chambre ; une inscription en liste d’attente obtient son séjour une fois confirmée.',
    'events.lodgingPricingDescription':
      'Ce que coûte le lit avec cet événement, à la place du prix du type de séjour ; « Hériter » applique celui du type de séjour.',
    'events.nightsDescription':
      'Les nuits de l’événement vont du jour de la première séance suivie au lendemain de la dernière. Si la prolongation est permise, l’invité peut arriver plus tôt ou partir plus tard.',
    'events.pricingDescription':
      'Le prix d’une inscription. Les montants sont des nombres entiers dans la plus petite unité de la devise : 2500 vaut 25.00. « Par personne » compte le demandeur et son groupe.',
    'events.registrationOpenDescription':
      'Si les membres peuvent s’inscrire. Fermé, la page reste en ligne et aucune nouvelle inscription n’est acceptée ; celles qui existent sont maintenues.',
    'events.checkInStaffDescription':
      'Qui tient l’accueil de cet événement, nommément, parmi les personnes dont le rôle « Accueil » s’applique à son lieu. Vide : toutes. Les coordinateurs des événements du lieu et quiconque est chargé des inscriptions le tiennent quoi qu’indique cette liste.',
    'events.largestPartyDescription':
      'Le nombre maximal de personnes qu’une inscription peut amener, titulaire compris. Vide : la limite propre au site, s’il en fixe une. Un membre est refusé au-delà ; l’accueil peut la dépasser avec un motif, qui est enregistré.',
    'events.waiverDescription':
      'La décharge que ses invités acceptent, là où l’événement en demande une ; laissée vide, celle de son lieu. Son texte est figé dès la première acceptation et ne peut plus être modifié ensuite ; de nouvelles conditions font un nouvel événement.',
    'events.waiverNeeded':
      'Cet événement demande une décharge : nommez-en une ici ou sur son lieu.',
    'events.waiverRuleDescription':
      'Si l’on demande à ses invités d’accepter une décharge : Demander une décharge, ou N’en demander aucune. Laissé vide, il suit son lieu, et en demande une là où une décharge est nommée, ici ou là-bas.',
    'events.checkInOpensMinutesBefore':
      'Ouverture de l’enregistrement (minutes avant)',
    'events.checkInOpensMinutesBeforeDescription':
      'Combien de temps avant chaque séance l’accueil peut commencer à enregistrer les arrivées. Vide : la fenêtre propre au site, une heure sauf s’il en fixe une autre.',
    'events.selfServiceDeadlineHoursDescription':
      'Remplace le délai de modification et d’annulation en libre-service des inscriptions à cet événement. Laissez vide pour hériter de la valeur du lieu, ou de la valeur par défaut du déploiement si aucune n’est définie.',
    'events.sessionPlaceDescription':
      'Où se tient cette séance quand ce n’est pas là où se tient le reste de l’événement : une salle, une pièce, une autre adresse. Affiché avec la séance sur la page de l’événement, dans ses messages et dans les calendriers ; vide signifie le lieu de l’événement.',
    'events.sessionLabelDescription':
      'Affiché aux membres qui choisissent leurs séances : « Vendredi soir », « Samedi, journée entière ».',
    'events.sessionsDescription':
      'Une ligne par jour ou créneau de l’événement. Un événement d’une journée en a une. Chacune a sa propre capacité, comptée en personnes. Les heures sont celles du lieu : l’heure d’une nouvelle ligne garde son heure dans le fuseau du lieu, et un fuseau choisi sur une ligne enregistrée lit l’heure dans ce fuseau.',
    'events.stayTypesDescription':
      'Les types de séjour qu’un invité peut réserver avec cet événement. Laissez vide pour proposer le premier type de séjour actif.',
    'events.tabEvent': 'Événement',
    'events.tabLodging': 'Hébergement',
    'events.tabPricing': 'Tarifs',
    'events.tabSessions': 'Séances',
    'events.tabTerms': 'Conditions',
    group: 'Événements',
    'hostedGuest.addressDescription':
      'Adresse de contact, telle que l’invité l’a donnée. Saisie ici, vérifiée nulle part.',
    'hostedGuest.bookedByDescription':
      'Apposé lors de la réservation ; jamais modifié.',
    'hostedGuest.groupDescription':
      'Un invité hébergé par le personnel, sans compte : renseignez ceci ou le membre, jamais les deux. L’invité reçoit une seule confirmation avec les détails et un fichier de calendrier, sans lien ; le personnel gère chaque changement.',
    'hostedGuest.honorificDescription':
      'Comment l’invité est appelé : Dr, Rév., Pr.',
    'hostedGuest.localeDescription':
      'La langue du site dans laquelle la confirmation de l’invité est envoyée ; vide pour la langue par défaut du site.',
    'hostedGuest.notesDescription':
      'Les notes du personnel sur l’accueil de cet invité.',
    'lodgingNights.extendable': 'L’invité peut prolonger avant ou après',
    'lodgingNights.fixed': 'Les nuits de l’événement seulement',
    'lodgingOffers.none': 'Pas d’hébergement',
    'lodgingOffers.optional': 'Facultatif : un invité peut demander un lit',
    'lodgingOffers.required': 'Obligatoire : chaque invité est hébergé',
    'panel.addGuest': 'Ajouter un accompagnant',
    'panel.adult': 'Adulte',
    'panel.approveOverCapacity': 'Accepter au-delà de la capacité',
    'panel.attendedWhole':
      'Suivi dans son ensemble ; toutes les séances sont comprises.',
    'panel.bed': 'lit',
    'panel.changeDescription':
      'La capacité est vérifiée et le prix recalculé ; un changement qui la dépasse demande un motif, enregistré sur l’inscription.',
    'panel.changeHeading': 'Modifier cette inscription',
    'panel.couldNotLoad': 'Impossible de charger l’inscription.',
    'panel.couldNotReach': 'Impossible de joindre le serveur. Réessayez.',
    'panel.failed': 'Échec ({{status}}).',
    'panel.minor': 'Mineur',
    'panel.party': 'Groupe ({{count}}, titulaire compris)',
    'panel.reason': 'Motif',
    'panel.reasonPlaceholder': 'Motif, quand cela dépasse la capacité',
    'panel.remove': 'Retirer',
    'panel.reportTitle': 'Compte rendu : {{title}}',
    'panel.saveChanges': 'Enregistrer les modifications',
    'panel.saved':
      'Enregistré — l’inscription est maintenant {{status}}. Rechargez cette page pour voir l’enregistrement.',
    'panel.sessions': 'Séances',
    'panel.writeReport': 'Rédiger le compte rendu',
    'party.adultFrom': 'Adulte ({{age}} ans et plus)',
    'party.ageGroupLabel': 'Tranche d’âge',
    'party.description':
      'Toutes les personnes qui accompagnent le demandeur sur cette réservation ; le demandeur lui-même est suivi à part et ne doit pas être répété ici.',
    'party.genderLabel': 'Genre',
    'party.genders.female': 'Femme',
    'party.genders.male': 'Homme',
    'party.genders.other': 'Autre',
    'party.genders.preferNotToSay': 'Préfère ne pas le dire',
    'party.minorUnder': 'Mineur (moins de {{age}} ans)',
    'party.nameLabel': 'Nom complet',
    'payment.amountAgreedDescription':
      'Ce que l’invité a accepté de payer, à la réservation ou après modification par le personnel.',
    'payment.amountPaidDescription':
      'Ce qui a été payé : la somme des paiements ci-dessous, recalculée à chaque enregistrement.',
    'payment.declaredMethodDescription':
      'Règlement à l’arrivée : comment l’invité a dit qu’il paierait, s’il l’a dit. Cela détermine les instructions de paiement qui lui sont montrées et indique au personnel à quoi s’attendre ; aucun paiement n’est enregistré.',
    'payment.discountReasonDescription':
      'Pourquoi le montant convenu diffère du prix : la trace d’une remise accordée par le personnel.',
    'payment.giftDescription':
      'Un don que l’invité a ajouté en plus du prix, dans la plus petite unité de la devise : jamais compris dans le montant convenu. Débité avec le premier paiement en ligne et enregistré comme un don, avec son propre reçu.',
    'payment.giftGivenDescription':
      'Renseigné quand le don a été payé et transmis au registre des dons ; il n’est pas débité de nouveau.',
    'payment.entriesDescription':
      'Une ligne par paiement : le prestataire de paiement écrit les siennes, l’accueil et la boîte de réception des paiements ajoutent les leurs, et le personnel peut en ajouter une à la main. Le montant payé est leur somme.',
    'payment.groupDescription':
      'L’argent de la réservation. Les montants sont des nombres entiers dans la plus petite unité de la devise. Une remise est une modification du montant convenu, avec son motif.',
    'payment.reminderSentAtDescription':
      'Quand le rappel de paiement est parti, pour qu’il ne parte qu’une fois.',
    'payment.settlementDescription':
      'Copié depuis le prix lors de la réservation.',
    'payment.statusDescription': 'Recalculé à chaque enregistrement.',
    'payment.reportDescription':
      'Le paiement que le membre dit avoir envoyé par Zelle ou par chèque, en attendant la banque : le statut indique « Signalé » et aucun rappel n’est envoyé. Il est réglé quand la ligne bancaire est affectée ou que le chèque est enregistré comme reçu.',
    'payment.statuses.due': 'À régler',
    'payment.statuses.none': 'Rien à payer',
    'payment.statuses.paid': 'Payé',
    'payment.statuses.processing': 'En cours',
    'payment.statuses.reported': 'Signalé',
    'payment.stripeLabel': 'Stripe',
    'payment.stripeProcessingPaymentIntentIdDescription':
      'Le PaymentIntent d’un moyen qui se règle plus tard (un prélèvement bancaire), tant qu’il est en cours : le statut indique « En cours », et rien ne redemande l’argent tant que Stripe n’a pas indiqué qu’il a été encaissé ou rejeté.',
    'pricing.amountDescription':
      'Le montant fixe, ou le montant suggéré pour un tarif modulable ou un don.',
    'pricing.currencyDescription':
      'ISO 4217, en minuscules, comme l’écrit Stripe.',
    'pricing.maximumDescription':
      'Le maximum qu’un invité peut choisir sur le tarif modulable.',
    'pricing.minimumDescription':
      'Le minimum qu’un invité peut choisir ; vide autorise zéro.',
    'pricing.modes.donation':
      'Don : un montant suggéré, zéro autorisé sauf si un minimum est fixé',
    'pricing.modes.fixed': 'Montant fixe',
    'pricing.modes.free': 'Gratuit',
    'pricing.modes.inherit': 'Hériter du prix du type de séjour',
    'pricing.modes.sliding':
      'Tarif modulable : l’invité choisit entre un minimum et un maximum',
    'pricing.invitesGiftDescription':
      'Paiement immédiat : l’invité peut ajouter un don en plus du prix, débité sur la même page Stripe et enregistré comme un don au lieu, avec son propre reçu. Le prix lui-même reste celui de la réservation.',
    'pricing.paymentReminderDaysDescription':
      'Règlement à l’arrivée : combien de jours avant le début une réservation encore due reçoit un rappel, avec la façon de payer. Vide : aucun rappel. Rien n’est jamais annulé pour défaut de paiement.',
    'pricing.requiresStaffConfirmationDescription':
      'Règlement à l’arrivée : une inscription qui doit quelque chose attend, sans occuper de place, qu’un membre du personnel la confirme ou que son paiement arrive. Pour un événement aux places rares. Désactivé, une inscription qui tient dans la capacité est confirmée aussitôt.',
    'pricing.onlineNotConfigured':
      'Le paiement en ligne n’est pas configuré sur ce site ; choisissez à l’arrivée.',
    'pricing.settlementDescription':
      'Quand l’argent circule. « Maintenant » nécessite que Stripe soit configuré pour le déploiement.',
    'pricing.settlements.now':
      'Maintenant : payé sur une page hébergée par Stripe lors de la réservation',
    'pricing.settlements.onArrival':
      'À l’arrivée : réglé par le personnel à l’accueil',
    'pricing.units.perParty': 'Par groupe',
    'pricing.units.perPartyPerNight': 'Par groupe et par nuit',
    'pricing.units.perPartyPerSession': 'Par groupe et par séance',
    'pricing.units.perPerson': 'Par personne',
    'pricing.units.perPersonPerNight': 'Par personne et par nuit',
    'pricing.units.perPersonPerSession': 'Par personne et par séance',
    'purposes.eventAttendance': 'Participation à un événement',
    'purposes.familyVisit': 'Visite en famille',
    'purposes.other': 'Autre',
    'purposes.personalRetreat': 'Retraite personnelle',
    'purposes.volunteerWork': 'Bénévolat / visite de travail',
    'registrations.chosenAmountDescription':
      'Le montant choisi par l’invité par unité pour le lit, sur un tarif modulable ou un don, dans la plus petite unité ; vide pour un prix fixe ou gratuit.',
    'registrations.collectionDescription':
      'L’inscription d’un membre à un événement. Ses séances et son groupe changent par l’action de modification ci-dessous, qui vérifie la capacité et le prix et enregistre un motif quand le personnel dépasse la capacité ; confirmez-en une au-delà de la capacité avec l’action d’acceptation au même endroit. Un statut modifié à la main n’enregistre rien, et un groupe ou des séances modifiés à la main sont refusés. Annulez une inscription plutôt que de la supprimer : une suppression ne prévient personne et ne fait entrer personne de la liste d’attente.',
    'registrations.createOverCapacity':
      'Cette inscription ne tient pas : une séance demandée n’a pas de place pour son groupe. Enregistrez-la en liste d’attente, puis acceptez-la au-delà de la capacité avec un motif.',
    'registrations.customerDescription':
      'Le membre qui s’inscrit ; vide pour un invité hébergé.',
    'registrations.customerLabel': 'Membre',
    'registrations.checkInCodeDescription':
      'Six caractères que l’accueil saisit quand le QR ne peut pas être scanné ; unique au sein de l’événement.',
    'registrations.endTimeDescription': 'La dernière séance suivie ; dérivé.',
    'registrations.guestCountDescription':
      'Dérivé de la liste du groupe ci-dessus : ce demandeur et toutes les personnes listées. Non modifiable à la main.',
    'registrations.lodgingDescription':
      'Le lit demandé, quand l’événement en propose un. Les nuits sont celles de l’événement, sauf s’il permet à l’invité de les prolonger. Le séjour lié est créé quand l’inscription est confirmée, sous la décharge de l’événement.',
    'registrations.needsBedDescription':
      'Si cet invité est hébergé sur place. Lu seulement quand l’événement propose un hébergement et que l’inscription en demande un.',
    'registrations.overrideDescription':
      'Qui a enregistré le motif, quand, et le remplissage de chaque séance demandée à ce moment-là : les places déjà occupées sur sa capacité. Vide quand la liste d’attente l’a promue.',
    'registrations.overrideReasonDescription':
      'Renseigné quand le personnel a confirmé cette inscription au-delà de la capacité ou laissé son groupe dépasser la limite de l’événement, ou quand la liste d’attente l’a promue ; vide pour une inscription ordinaire.',
    'registrations.publicIdDescription':
      'La moitié visible du code du billet, dérivée de l’identifiant une fois la ligne créée. Pas forcément unique ; l’étiquette du code lève l’ambiguïté.',
    'registrations.reminderSentAtDescription':
      'Quand le rappel avant l’événement est parti.',
    'registrations.reservationDescription':
      'Le séjour que cette inscription a réservé, quand elle a demandé un lit et a été confirmée. Son statut est celui du lit ; celui de cette inscription est celui de la place.',
    'registrations.sessionDescription':
      'L’identifiant de la séance dans l’événement.',
    'registrations.sessionsDescription':
      'Les séances de l’événement que suit cette inscription. Les horaires sont copiés depuis l’événement lors de l’inscription.',
    'registrations.startTimeDescription': 'La première séance suivie ; dérivé.',
    'registrations.ticketCodeDescription':
      'Le code du billet, calculé à partir de l’identifiant à chaque lecture ; ce que code le QR.',
    'registrations.vouchDescription':
      'Renseigné quand une inscription qui attendait la confirmation du personnel a été confirmée : sur la parole d’une personne, ou par le paiement qui l’a réglée.',
    'statuses.attended': 'Présent',
    'statuses.cancelled': 'Annulée',
    'statuses.confirmed': 'Confirmée',
    'statuses.pending': 'En attente',
    'statuses.waitlisted': 'En liste d’attente',
    'stays.accountDeleteRefused':
      'Ce compte a des séjours ({{count}}) qui occupent encore une chambre pour des nuits à venir. Annulez-les d’abord, pour libérer les chambres et prévenir leurs hôtes.',
    'stays.coordinatorDescription':
      'Membre du personnel qui s’occupe de cette réservation une fois approuvée. Désigné par le personnel, il ne donne aucun droit : confirme un séjour ici quiconque a le rôle « Coordinateur des séjours » pour ce lieu.',
    'stays.guestCountDescription':
      'Dérivé de la liste du groupe ci-dessous : ce demandeur et toutes les personnes listées. Non modifiable à la main.',
    'stays.guestDescription':
      'Un invité hébergé par le personnel, sans compte : renseignez ceci ou le membre, jamais les deux. L’invité reçoit une seule confirmation avec les détails et un fichier de calendrier, sans lien ; le personnel gère chaque changement.',
    'stays.locationSelfServiceDeadlineHoursDescription':
      'Remplace le délai de modification et d’annulation en libre-service du déploiement pour les réservations et inscriptions dans ce lieu. Laissez vide pour celui du déploiement. La valeur propre à un événement l’emporte sur celle-ci quand les deux sont définies.',
    'stays.purposeDescription': 'Pourquoi l’invité séjourne.',
    'stays.purposeOtherDescription':
      'Texte libre, lu seulement quand le motif est « Autre ».',
    'stays.referenceDescription':
      'Une personne à contacter pour se porter garante de l’invité — nom et moyen de la joindre (téléphone ou e-mail), dans un seul champ.',
    'stays.referenceLabel': 'Personne de référence',
    'stays.reservation': 'Réservation',
    'stays.reservations': 'Réservations',
    'stays.room': 'Chambre',
    'stays.roomLocationDescription':
      'Le site auquel appartient cette chambre. Détermine qui peut confirmer une réservation ici.',
    'stays.rooms': 'Chambres',
    'stays.registrationDescription':
      'L’inscription à l’événement avec laquelle ce séjour a été réservé, le cas échéant. Son délai en libre-service est alors celui de l’événement ; annuler l’inscription annule ce séjour, annuler ce séjour seul laisse l’inscription comme une participation sans lit.',
    'stays.stayLocationDescription':
      'Le lieu de la chambre attribuée, gardé sur le séjour pour que son invité puisse lire où il se trouve. Suit la chambre.',
    'stays.staySchedule': 'Planning de séjour',
    'stays.staySchedules': 'Plannings de séjour',
    'stays.stayType': 'Type de séjour',
    'stays.stayTypePricingDescription':
      'La contribution aux frais qu’un séjour de ce type demande : jamais un don. Ce qu’un invité donne au-delà est un don, enregistré comme tel avec son propre reçu. Les montants sont des nombres entiers dans la plus petite unité de la devise. « Par nuit » multiplie par les nuits réservées ; « par personne » compte le demandeur et son groupe.',
    'stays.nightValueDescription':
      'L’estimation de bonne foi de la valeur d’une nuit de ce séjour, comptée comme le prix (par personne ou par groupe), dans la plus petite unité de la devise du prix : 5000 vaut 50.00. Réservé au personnel. Un don payé avec un séjour indique sur son reçu la valeur estimée du séjour. Demandez à votre conseiller fiscal comment la fixer.',
    'stays.stayTypeWaiverDescription':
      'La décharge qu’un invité accepte pour un séjour de ce type, là où une est demandée ; laissée vide, celle de son lieu. Son texte est figé sur chaque séjour au moment de la demande.',
    'stays.stayTypeWaiverRuleDescription':
      'Si un séjour de ce type demande une décharge : Demander une décharge, ou N’en demander aucune. Le réglage propre d’un lieu l’emporte ; laissé vide, un séjour en demande une là où une décharge est nommée, ici ou sur son lieu.',
    'stays.locationWaiverDescription':
      'La décharge que ses événements et types de séjour demandent là où ils n’en nomment aucune eux-mêmes.',
    'stays.locationWaiverRuleDescription':
      'Si ce qui est réservé ici demande une décharge : Demander une décharge, ou N’en demander aucune. Il l’emporte sur le réglage d’un type de séjour, et celui d’un événement l’emporte sur lui ; laissé vide, une décharge est demandée là où une est nommée.',
    'stays.stayTypes': 'Types de séjour',
    'stays.travelNotesDescription':
      'Notes de voyage libres (détails du vol, heure d’arrivée, etc.).',
    'stays.waiverAcceptedAtDescription':
      'Apposé quand la décharge est acceptée.',
    'stays.guestContactDescription':
      'Qui les invités séjournant ici doivent contacter : une personne ou une boîte aux lettres partagée. Indiqué dans la confirmation de chaque séjour, sauf si le séjour nomme son propre coordinateur, dont le nom, l’e-mail et le téléphone sont alors donnés. Jamais affiché sur les pages du site.',
    'stays.freeStayDescription':
      'Ce séjour ne coûte rien : son invité séjourne sans frais (le rôle « Séjours sans frais »), pour tout le groupe. Renseigné lors de la demande du séjour.',
    'stays.stayTypeDurationDescription':
      'Le séjour le plus court de ce type, en minutes : 1440 correspond à une nuit. Un séjour se termine quand son invité le décide, dans la limite du séjour le plus long que le site autorise.',
    'stays.checkedInAtDescription':
      'Quand l’invité est arrivé, tel que l’accueil des séjours l’a enregistré.',
    'stays.checkedInByDescription':
      'Qui a enregistré l’arrivée de l’invité à l’accueil des séjours.',
    'stays.checkedOutAtDescription':
      'Quand l’invité est parti : apposé par l’accueil des séjours, ou quand le séjour est marqué terminé.',
    'stays.checkedOutByDescription':
      'Qui a enregistré le départ de l’invité, ou marqué le séjour terminé.',
    'stays.waiverAcceptedByDescription':
      'Qui a coché la décharge : l’invité lui-même, ou pour un séjour d’invité hébergé, le membre du personnel qui accepte les conditions de séjour en son nom.',
    'stays.waiverAcceptedDescription':
      'Obligatoire avant qu’une réservation qui demande une décharge puisse être confirmée. Une demande en attente existe avant l’étape de la décharge, ce n’est donc pas obligatoire au niveau du champ.',
    'waiver.acceptedByDescription':
      'L’invité, ou pour la réservation d’un invité hébergé, le membre du personnel qui accepte les conditions en son nom.',
    'waiver.groupDescription':
      'L’acceptation par l’invité de la décharge de l’événement. Obligatoire pour s’inscrire là où l’événement en demande une ; les horodatages indiquent ce qui a été accepté, quand et par qui.',
    'waiver.ruleAsk': 'Demander une décharge',
    'waiver.ruleNone': 'N’en demander aucune',
    'waiver.hashDescription':
      'L’empreinte de la décharge figée de l’événement au moment de l’acceptation.',
    'waiver.localeDescription':
      'La langue du site dans laquelle la décharge a été lue.',
    'waiver.snapshotDescription':
      'La décharge telle que figée lors de cette réservation : ce que l’invité a accepté.',
    'waiver.wordingDescription': 'Le texte figé sur lequel porte l’empreinte.',
    'waiverSnapshots.collectionDescription':
      'Le texte d’une décharge tel que figé lors de la première réservation qui s’y rapporte. Ce que les inscrits ont accepté ; jamais modifié.',
    'waiverSnapshots.contentDescription':
      'Le titre et le corps par langue, tels que figés.',
    'waiverSnapshots.documentDescription':
      'Le document juridique d’où ce texte a été figé. Toujours renseigné au moment du figeage ; effacé si ce document est un jour supprimé, car le texte ici fait foi et lui survit.',
    'waiverSnapshots.eventDescription':
      'L’événement pour lequel ce texte a été figé, le cas échéant.',
    'waiverSnapshots.hashDescription':
      'SHA-256 sur le contenu figé ; chaque acceptation l’enregistre.',
  },
}

/** French as one of Payload's languages, for the map in `../index.ts`. */
export const fr: PluginLanguage = {
  dateFNSKey: 'fr',
  translations: frTranslations,
}
