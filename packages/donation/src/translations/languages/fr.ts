import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The donation module's panel strings in French, key for key with `en.ts`. */
export const frTranslations: PluginDefaultTranslationsObject = {
  donation: {
    group: 'Dons',
    donor: 'Donateur',
    'currencies.cad': 'CAD',
    'currencies.eur': 'EUR',
    'currencies.gbp': 'GBP',
    'currencies.usd': 'USD',
    'donations.amountDescription':
      'Dans la plus petite unité de la devise : en centimes pour l’EUR, donc €25.00 s’écrit 2500. C’est la convention du prestataire de paiement : la ligne d’un don par carte reprend son montant, et aucun total n’est additionné en euros.',
    'donations.collectionDescription':
      'Une ligne par don, jamais un total cumulé. Un don par carte arrive du prestataire de paiement ; tous les autres — un chèque, des espèces, un virement — sont saisis ici par le personnel, un par un.',
    'donations.coveredFeeDescription':
      'La part du montant que le donateur a ajoutée pour couvrir les frais du prestataire, dans la même unité. Elle fait partie du don et de son reçu ; elle n’est isolée que pour les rapports.',
    'donations.currencyDescription':
      'ISO 4217, en minuscules, comme l’écrit le prestataire de paiement.',
    'donations.donatedAtDescription':
      'La date à laquelle le don a été fait, pas celle de sa saisie. La lettre annuelle compte selon cette date.',
    'donations.donorDescription':
      'Le compte auquel le don est rattaché, si le donateur en a un. Un invité donne sans compte ; l’e-mail et le nom font foi dans les deux cas.',
    'donations.emailDescription':
      'L’adresse où sont envoyés les reçus du donateur. Reprise du compte quand on en choisit un et que ce champ est laissé vide.',
    'donations.enteredByDescription':
      'Renseigné d’après le membre du personnel connecté. Vide pour un don enregistré par le prestataire de paiement.',
    'donations.externalReferenceDescription':
      'Ce que vous avez sous la main : l’identifiant du paiement chez le prestataire, un numéro de chèque, la confirmation d’un virement.',
    'donations.methodDescription':
      'Tiré de la liste unique des moyens de paiement de la plateforme, pour qu’un don lu dans un export bancaire corresponde à un don saisi à la main. Le moyen est l’instrument, jamais le prestataire : un don encaissé par le prestataire est enregistré selon ce qui l’a payé — une carte ou un portefeuille adossé à une carte, un prélèvement bancaire, PayPal, ou autre — et sa référence est l’identifiant du prestataire. Tout autre don est enregistré ici par une personne.',
    'donations.processorMethodDescription':
      'Le nom que le prestataire donne à l’instrument (link, us_bank_account, cashapp), pour un don qu’il a encaissé ; son propre enregistrement se retrouve par la référence.',
    'donations.processorReferenceDescription':
      'L’identifiant que le prestataire donne au paiement que ce don enregistre, posé quand il l’a encaissé. Un don par paiement : une notification que le prestataire envoie deux fois n’enregistre rien deux fois.',
    'donations.givenWithDescription':
      'Ce à côté de quoi le don a été fait, quand il est arrivé dans un autre paiement : une inscription ou un séjour, dont le prix n’en fait pas partie.',
    'donations.givenWithValueDescription':
      'Sa valeur estimée, telle que l’évalue le module dont il provient (la valeur d’une nuit d’un type de séjour), dans la plus petite unité de la devise. Le reçu l’indique.',
    'donations.noteDescription':
      'Réservée au personnel ; jamais montrée au donateur.',
    'donations.nameDescription':
      'Le nom du donateur, tel que ses reçus le saluent. Repris du compte quand on en choisit un et que ce champ est laissé vide.',
    'donations.preferredLocaleDescription':
      'La langue dans laquelle le donateur a donné, celle de son courrier quand son compte n’en indique aucune.',
    'donations.publicIdDescription':
      'La référence sous laquelle un don est connu hors du système, dérivée une fois la ligne créée. Pas unique à elle seule, et jamais modifiée.',
    'donations.receiptSentDescription':
      'Indique si un reçu a été envoyé par e-mail pour ce don. Coché pour un don enregistré par le prestataire ; un don saisi à la main reste non envoyé jusqu’à ce que le personnel en envoie un, si bien que saisir des années d’historique n’envoie de reçu à personne.',
    'donations.refundedAmountDescription':
      'La part du montant qui est revenue au donateur, dans la même unité. Le prestataire la renseigne quand le paiement entier est remboursé, ou une partie d’un paiement qui n’a payé que ce don ; saisissez-la dans les autres cas, par exemple un chèque retourné en partie. Le reçu et la lettre annuelle comptent le montant diminué de cette part.',
    'donations.statusCompleted': 'Effectué',
    'donations.statusDescription':
      'Un don saisi à la main est effectué par définition ; le prestataire signale un remboursement, une contestation ou un échec. Un don contesté est un don que la banque du donateur a repris : il n’a pas de reçu et ne figure dans aucune lettre.',
    'donations.statusDisputed': 'Contesté',
    'donations.statusFailed': 'Échoué',
    'donations.statusRefunded': 'Remboursé',
    'donations.timeZoneDescription':
      'Où le don a été fait, sous forme de fuseau horaire (Europe/Madrid) : le reçu et la lettre annuelle le datent selon le jour sur place. Celui du donateur s’il a donné en ligne ; s’il est laissé vide, celui du lieu pour un don reçu en personne ou saisi ici.',
    'giving.linkHttps': 'Un lien commence par https://',
    'giving.platformNeedsLink': 'Une plateforme de dons a besoin de son lien.',
    'giving.contactDescription':
      'Qui contacter : une adresse e-mail ou un téléphone.',
    'giving.introductionDescription':
      'Quelques mots propres à l’organization en haut de la page de don, par langue. Le seul texte libre de la page : le site rédige tout le reste lui-même.',
    'giving.kindBequest': 'Un legs par testament',
    'giving.kindEmployerMatching': 'Abondement de l’employeur',
    'giving.kindGivingPlatform': 'Une plateforme de dons (PayPal Giving Fund)',
    'giving.kindSecurities': 'Actions et titres',
    'giving.linkLocationDescription': 'Le lieu dont les dons vont à ce lien.',
    'giving.nameDescription':
      'Le nom de la plateforme : celle où l’organization est inscrite pour l’abondement (Benevity), ou la plateforme de dons (si vide, PayPal Giving Fund).',
    'giving.noteDescription': 'Une courte remarque de votre part, par langue.',
    'giving.paypalByLocationDescription':
      'Quand un lieu a son propre bouton PayPal, un don pour ce lieu y est envoyé ; tous les autres dons vont à la ligne PayPal ci-dessus.',
    'giving.paypalLink': 'Lien PayPal',
    'giving.processingFee': 'Frais de paiement qu’un donateur peut couvrir',
    'giving.processingFeeDescription':
      'La page de don propose à qui donne par carte ou par compte bancaire une case, non cochée, pour ajouter les frais du prestataire afin que tout son don nous parvienne. Ce qu’il ajoute fait partie de son don et de son reçu. Saisissez vos tarifs carte tels que les affiche le tableau de bord du prestataire : le tarif associatif une fois qu’il est accordé.',
    'giving.processingFeeFixed': 'Montant fixe par débit',
    'giving.processingFeeFixedDescription':
      'Dans la plus petite unité de la devise : 30 pour £0.30.',
    'giving.processingFeeOffered':
      'Proposer aux donateurs de couvrir les frais',
    'giving.processingFeePercent': 'Pourcentage de chaque débit',
    'giving.processingFeePercentDescription': '2.9 pour 2.9%.',
    'giving.processingFeeRecurringPercent':
      'Pourcentage en plus sur un don mensuel',
    'giving.processingFeeRecurringPercentDescription':
      'Ce que le prestataire prélève en plus sur un débit récurrent : 0,7 % pour Stripe Billing.',
    'giving.paypalLinks': 'Liens PayPal par lieu',
    'giving.way': 'Façon de donner',
    'giving.ways': 'Autres façons de donner',
    'giving.waysDescription':
      'Les façons de donner qui ne sont pas des façons de payer. Affichées sur la page de don après les façons de payer ci-dessus proposées pour les dons.',
    'location.description':
      'Le lieu auquel ce don est destiné : ses recettes sont celles de ce lieu, et son reçu porte l’entité juridique de ce lieu. Si vide, le lieu principal.',
    'receipt.byDonorAdvisedFund': 'Un fonds orienté par le donateur',
    'receipt.byGivingPlatform': 'Une plateforme de dons (PayPal Giving Fund)',
    'receipt.byOrganization': 'L’organization',
    'receipt.entityDescription':
      'Laquelle de nos entités juridiques délivre le reçu de ce don. Si vide, l’entité juridique du lieu du don. Saisissez ce qu’indique le grand livre comptable : un chèque à l’ordre d’une entité et destiné à l’œuvre d’un autre lieu peut recevoir le reçu de l’une ou de l’autre, selon les comptes.',
    'receipt.nameDescription':
      'Le nom de la plateforme ou du fonds, tel que le donateur le connaît. Le donateur le lit à côté du don.',
    'receipt.receiptedByDescription':
      'Qui remet au donateur le reçu fiscal. Un don qui nous est parvenu par une plateforme de dons ou un fonds orienté par le donateur reçoit leur reçu : le donateur est remercié ici, ne reçoit aucun reçu de notre part, et le don ne figure pas dans notre lettre annuelle.',
    'recurringDonations.amountDescription':
      'Par débit, dans la plus petite unité de la devise, comme le montant d’un don.',
    'recurringDonations.collectionDescription':
      'Ce que le prestataire sait d’un don régulier : son état et ses identifiants, écrits par le prestataire seul. Chaque débit est une ligne des dons.',
    'recurringDonations.coveredFeeDescription':
      'La part du montant par débit que le donateur a ajoutée pour couvrir les frais du prestataire.',
    'recurringDonations.donorDescription':
      'Le compte qui donne régulièrement, si le donateur en a un.',
    'recurringDonations.intervalMonthly': 'Mensuel',
    'recurringDonations.intervalYearly': 'Annuel',
    'recurringDonations.processorDescription':
      'Le prestataire qui détient l’abonnement. Un champ, pour qu’un second prestataire ne soit qu’une option de plus.',
    'recurringDonations.processorStripe': 'Stripe',
    'recurringDonations.statusActive': 'Actif',
    'recurringDonations.statusCanceled': 'Annulé',
    'recurringDonations.statusDescription':
      'Tel que le prestataire le signale, dans ses propres termes.',
    'recurringDonations.statusIncomplete': 'Incomplet',
    'recurringDonations.statusIncompleteExpired': 'Incomplet (expiré)',
    'recurringDonations.statusPastDue': 'Paiement en retard',
    'recurringDonations.statusPaused': 'En pause',
    'recurringDonations.statusTrialing': 'À l’essai',
    'recurringDonations.statusUnpaid': 'Impayé',
    'recurringDonations.processorReferenceDescription':
      'L’identifiant d’abonnement propre au prestataire.',
    'recurringDonations.timeZoneDescription':
      'Le fuseau horaire depuis lequel le donateur a donné, dans lequel est daté le reçu de chaque débit.',
  },
}

/** French as one of Payload's languages, for the map in `../index.ts`. */
export const fr: PluginLanguage = {
  dateFNSKey: 'fr',
  translations: frTranslations,
}
