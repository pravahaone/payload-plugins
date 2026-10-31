import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The payment module's panel strings in French, key for key with `en.ts`. */
export const frTranslations: PluginDefaultTranslationsObject = {
  payment: {
    group: 'Paiements',
    'bankFeed.account': '{{institution}} ••{{last4}}',
    'bankFeed.cancelled': 'Aucun compte n’a été lié.',
    'bankFeed.fetchFailed':
      '{{account}} : Stripe n’a pas pu le récupérer auprès de la banque lors de sa dernière tentative, le {{when}}. La boîte de réception affiche ce que Stripe avait auparavant.',
    'bankFeed.fetchedAt':
      'Dernière récupération auprès de la banque le {{when}}.',
    'bankFeed.intro':
      'Les comptes de l’organization elle-même, lus dans la boîte de réception par Stripe toutes les heures, paiements en attente compris. Les identifiants bancaires se saisissent dans la fenêtre de Stripe, sur la page de la banque ; le site ne les voit jamais.',
    'bankFeed.link': 'Lier un compte bancaire',
    'bankFeed.linked': 'Lié. Ses paiements arrivent en quelques minutes.',
    'bankFeed.linking': 'Ouverture de Stripe…',
    'bankFeed.loadFailed': 'Le flux bancaire n’a pas pu être lu.',
    'bankFeed.menu': 'Flux bancaire',
    'bankFeed.mayNotLink':
      'Lier un compte revient à la personne qui décide où va l’argent de l’organization.',
    'bankFeed.none':
      'Aucun compte n’est lié : les paiements n’arrivent que lorsqu’un export bancaire est lu.',
    'bankFeed.noneNotice':
      'Le flux bancaire ne lit aucun compte. Liez le compte de l’organization depuis le menu de la liste, « Flux bancaire » ; d’ici là, lisez l’export de la banque.',
    'bankFeed.notRead':
      '{{account}} n’est plus lu : le consentement de la banque a expiré ou le lien a été coupé. Liez-le à nouveau depuis le menu de la liste, « Flux bancaire ».',
    'bankFeed.read': 'Le lire maintenant',
    'bankFeed.readQueued':
      'Une lecture est en cours ; la liste se remplit d’ici une minute.',
    'bankFeed.reading': 'Demande…',
    'bankFeed.statusActive': 'Lu',
    'bankFeed.statusDisconnected': 'Déconnecté',
    'bankFeed.statusInactive': 'Non lu',
    'incomingPayments.allocationAttached': 'Rattaché',
    'incomingPayments.allocationCreated': 'Créé',
    'incomingPayments.allocationSettled': 'Réglé',
    'incomingPayments.allocationsDescription':
      'Ce à quoi une personne a confirmé que ce paiement correspondait.',
    'incomingPayments.amountDescription':
      'Dans la plus petite unité de la devise.',
    'incomingPayments.collectionDescription':
      'Les paiements lus dans un export bancaire ou un rapport du prestataire de paiement, chacun affecté par une personne au don, à l’inscription ou à la commande qu’il réglait ; et les remboursements faits par le prestataire qu’une personne doit examiner, chacun mis de côté une fois traité.',
    'incomingPayments.feeDescription':
      'Ce que la source a retenu, quand elle l’indique.',
    'incomingPayments.identityDescription':
      'Le payeur sous une seule graphie, tel que la source le connaît ; ce qui sert à retenir une association confirmée.',
    'incomingPayments.ignoredReasonDescription':
      'Pourquoi rien n’est affecté : un virement entre comptes de l’organization, une subvention sans donateur à nommer ; pour un remboursement, ce qui a été fait à son sujet.',
    'incomingPayments.kindDescription':
      'Un paiement reçu, ou un remboursement renvoyé par le prestataire.',
    'incomingPayments.kindPayment': 'Paiement entrant',
    'incomingPayments.kindRefund': 'Remboursement sortant',
    'incomingPayments.memoDescription':
      'Ce que le payeur a écrit, quand la source le transmet.',
    'incomingPayments.plural': 'Paiements reçus',
    'incomingPayments.rawDescription':
      'La ligne telle que la source l’a fournie.',
    'incomingPayments.referenceDescription':
      'La référence du paiement, quand la source en donne une.',
    'incomingPayments.reversesDescription':
      'Les enregistrements que réglait le paiement remboursé, et la part que chacun en détient.',
    'incomingPayments.singular': 'Paiement reçu',
    'incomingPayments.sourceKeyDescription':
      'Ce qui identifie ce paiement comme le même quand la source est relue.',
    'incomingPayments.statusAllocated': 'Affecté',
    'incomingPayments.statusIgnored': 'Ignoré',
    'incomingPayments.statusSuggested': 'Suggéré',
    'incomingPayments.statusUnmatched': 'Non rapproché',
    'incomingPayments.ruleDescription':
      'Affecté sans intervention d’une personne : la règle qui l’a fait. Le membre a signalé le numéro de ce paiement et rien d’autre ne le réclamait.',
    'incomingPayments.ruleReportedReference': 'Le numéro signalé par le membre',
    'inbox.allocate': 'Confirmer l’affectation',
    'inbox.allocated': 'Affecté.',
    'inbox.allocating': 'Confirmation…',
    'inbox.allocateHeading': 'Ce que réglait ce paiement',
    'inbox.amount': 'Montant',
    'inbox.backToPayer':
      'Revenir au payeur tel que la boîte de réception l’a lu',
    'inbox.candidateAttach': 'Déjà saisi',
    'inbox.candidateReference': 'Le membre a signalé ce numéro',
    'inbox.candidateReported': 'Un membre a signalé un paiement semblable',
    'inbox.chooseMember': 'Choisir le membre',
    'inbox.chooseOtherMember': 'Choisir un autre membre',
    'inbox.chosenMember': 'Proposé pour {{member}}, que vous avez choisi.',
    'inbox.exportFile': 'L’export, tel que la banque le fournit (CSV)',
    'inbox.exportIntro':
      'Chaque paiement n’est enregistré qu’une fois, quel que soit le nombre de lectures d’un export ; les autres lignes du relevé sont comptées et ignorées.',
    'inbox.failed': 'Cela n’a pas abouti.',
    'inbox.ignoredBecause': 'Mis de côté : {{reason}}',
    'inbox.nothingOffered':
      'Rien n’est proposé pour ce paiement. Choisissez le membre dont il provient, ou mettez-le de côté.',
    'inbox.owing': '{{amount}} dus',
    'inbox.partsAddUp': '{{allocated}} sur {{total}} affectés',
    'inbox.restIsGift': 'le membre a demandé que le reste soit un don',
    'inbox.payerByEmail': 'L’e-mail du payeur est celui de {{member}}.',
    'inbox.payerByPairing': 'Le payeur est retenu comme étant {{member}}.',
    'inbox.payerIntermediary':
      'Le payeur paie pour le compte d’autres personnes : choisissez le membre auquel ce paiement correspond.',
    'inbox.payerUnknown':
      'La boîte de réception ne sait pas qui est le payeur.',
    'inbox.profile': 'Banque',
    'inbox.read': 'Lire l’export',
    'inbox.readExport': 'Lire un export bancaire',
    'inbox.readFailed': 'L’export n’a pas pu être lu.',
    'inbox.readResult':
      '{{created}} nouveaux, {{duplicates}} déjà dans la boîte de réception, {{unrecognized}} autres lignes ignorées.',
    'inbox.readApplied':
      '{{applied}} correspondaient au numéro signalé par un membre et ont été affectés.',
    'inbox.reading': 'Lecture…',
    'inbox.refundAside':
      'Un remboursement ne s’affecte pas : mettez-le de côté en indiquant ce qui a été fait à son sujet.',
    'inbox.remember':
      'Retenir ce payeur comme étant {{member}}, pour que son prochain paiement soit rapproché automatiquement',
    'inbox.reopen': 'Le reprendre',
    'inbox.reopened': 'Repris.',
    'inbox.setAside': 'Mettre de côté',
    'inbox.setAsideDone': 'Mis de côté.',
    'inbox.setAsideHeading': 'Ne correspond à rien ici',
    'inbox.setAsideReason':
      'Pourquoi : un virement entre comptes de l’organization, une subvention sans donateur à nommer',
    'inbox.use': 'Utilizer',
    'instructions.bankDetailsDescription':
      'Un numéro d’acheminement et un numéro de compte sur une page publique sont le point de départ des fraudes au chèque et au prélèvement. Ne les publiez que si l’organization l’a décidé.',
    'instructions.bankDetailsOnRequest': 'Sur demande',
    'instructions.bankDetailsPublished': 'Publiées',
    'instructions.changedByDescription':
      'Qui a modifié en dernier la destination de l’argent. Renseigné par le site.',
    'instructions.contactDescription':
      'Qui contacter pour obtenir les coordonnées : une adresse e-mail ou un téléphone.',
    'instructions.globalDescription':
      'Où envoyer de l’argent sans passer par le prestataire de paiement par carte. Un moyen sans ligne n’est pas proposé.',
    'instructions.handleDescription':
      'L’adresse e-mail ou le numéro de téléphone auquel arrivent les paiements Zelle.',
    'instructions.linkDescription':
      'Où une personne paie, ou en apprend davantage.',
    'instructions.mailToDescription':
      'L’adresse où envoyer un chèque, une ligne de l’adresse par ligne. Si vide, l’adresse postale de cette entité juridique.',
    'instructions.linkHttps': 'Un lien commence par https://',
    'instructions.nameRequired': 'Indiquez le nom de cette façon de payer.',
    'instructions.oneRowEach':
      'Chaque moyen a une seule ligne ; seul « Autre » peut se répéter.',
    'instructions.paypalNeedsLink': 'Une ligne PayPal a besoin de son lien.',
    'instructions.nameDescription':
      'Le nom de cette façon de payer, tel qu’une personne le lit.',
    'instructions.noteDescription':
      'Une courte remarque de votre part, par langue (« Aucuns frais prélevés par ce moyen », « Comptez cinq jours »). Le site rédige tout le reste lui-même, dans chaque langue.',
    'instructions.offeredForDescription':
      'Ce pour quoi cette façon de payer est proposée. Si vide, tout : un bouton de don PayPal sert aux dons, pas à un séjour.',
    'instructions.payeeDescription':
      'À l’ordre de qui un chèque est libellé. Si vide, le nom légal de l’entité juridique du lieu principal.',
    'instructions.purposeBookings': 'Inscriptions et séjours',
    'instructions.purposeDonations': 'Dons',
    'instructions.purposeOrders': 'Commandes de la boutique',
    'instructions.qrDescription':
      'Un code à scanner, tel que le fournit l’application de la banque ou de PayPal.',
    'instructions.recipientNameDescription':
      'Le nom que la banque du payeur affichera pour cette adresse, pour qu’il sache que c’est la bonne.',
    'instructions.way': 'Façon de payer',
    'instructions.ways': 'Façons de payer',
    'instructions.whereDescription':
      'Où les espèces sont acceptées, sous forme de phrase (« Au bureau, du mardi au dimanche »). Si vide, « Payez en espèces sur place. »',
    'paymentReports.amountDescription':
      'Ce que le membre dit avoir envoyé, dans la plus petite unité de la devise.',
    'paymentReports.checkDescription':
      'Le chèque tel que son émetteur le décrit : le numéro d’acheminement de la banque, les quatre derniers chiffres du compte, le numéro et la date qui y figurent. Jamais le numéro de compte complet.',
    'paymentReports.checkAccountLast4': 'Compte, quatre derniers chiffres',
    'paymentReports.checkBank': 'Banque',
    'paymentReports.checkNumber': 'Numéro du chèque',
    'paymentReports.checkRouting': 'Numéro d’acheminement',
    'paymentReports.checkWrittenOn': 'Date du chèque',
    'paymentReports.close': 'Le clore',
    'paymentReports.closeHeading': 'Non reçu',
    'paymentReports.closeReason':
      'Pourquoi : rien n’est arrivé, le numéro appartient à un autre paiement',
    'paymentReports.closed': 'Clos.',
    'paymentReports.closedReasonDescription': 'Pourquoi une personne l’a clos.',
    'paymentReports.collectionDescription':
      'Les paiements que des membres disent avoir envoyés par Zelle ou par chèque. Un signalement est une déclaration, jamais de l’argent : il est réglé quand la ligne bancaire portant son numéro est affectée, ou quand une personne enregistre le chèque comme reçu, et clos quand rien n’arrive.',
    'paymentReports.detailsDescription':
      'Ce que le module a gardé pour le moment où l’argent est enregistré : à quoi un don est destiné.',
    'paymentReports.docDescription':
      'L’enregistrement concerné ; aucun pour un don.',
    'paymentReports.entryDescription':
      'L’écriture de paiement ou le don qu’il est devenu.',
    'paymentReports.failed': 'Cela n’a pas abouti.',
    'paymentReports.incomingPaymentDescription':
      'La ligne bancaire avec laquelle il a été rapproché, le cas échéant.',
    'paymentReports.labelDescription':
      'Ce qu’il concerne, dans les termes du module.',
    'paymentReports.methodCheck': 'Chèque',
    'paymentReports.notFoundAtDescription':
      'Quand le flux bancaire n’avait rien montré portant ce numéro dans les jours ouvrés que le déploiement accorde après le signalement (trois, sauf indication contraire). L’enregistrement redevient dû et le membre a été invité à vérifier le numéro ; une ligne qui apparaît plus tard le règle quand même.',
    'paymentReports.payerNameDescription':
      'Le nom du compte d’où provient le Zelle, tel que le membre l’a donné.',
    'paymentReports.plural': 'Paiements signalés',
    'paymentReports.receive': 'L’enregistrer comme reçu',
    'paymentReports.receiveAmount': 'Montant reçu',
    'paymentReports.receiveHeading': 'Reçu',
    'paymentReports.receiveIntro':
      'Enregistre le paiement sur ce qu’il concerne, à votre nom, comme si vous l’aviez saisi là-bas. La ligne bancaire s’y rattache quand l’export est lu.',
    'paymentReports.received': 'Enregistré.',
    'paymentReports.referenceDescription':
      'Le numéro de transaction Zelle, ou le numéro du chèque, tel que le membre l’a saisi.',
    'paymentReports.reportedAtDescription':
      'Quand le membre a fait ce signalement ou l’a corrigé pour la dernière fois : les jours ouvrés avant qu’il soit marqué comptent à partir de là.',
    'paymentReports.restIsGiftDescription':
      'Le membre a demandé que tout ce qui dépasse ce que l’enregistrement doit soit compté comme un don. C’est toujours à vous de confirmer ce partage en don dans la boîte de réception.',
    'paymentReports.resolvedAtDescription':
      'Quand il a été réglé, retiré ou clos.',
    'paymentReports.resolvedByDescription':
      'Qui l’a réglé ou clos ; personne quand une règle l’a fait.',
    'paymentReports.resolvedRuleDescription':
      'La règle qui l’a réglé, quand aucune personne ne l’a fait.',
    'paymentReports.singular': 'Paiement signalé',
    'paymentReports.statusClosed': 'Clos',
    'paymentReports.statusOpen': 'Ouvert',
    'paymentReports.statusSettled': 'Réglé',
    'paymentReports.statusWithdrawn': 'Retiré',
    'paymentReports.targetDescription':
      'Le nom donné par le module à ce qu’il concerne.',
    'paymentReports.working': 'Enregistrement…',
    'payerPairings.collectionDescription':
      'Les payeurs que la boîte de réception connaît : le membre qu’un payeur s’est avéré être, ou le fait qu’un payeur est un intermédiaire dont les paiements sont toujours affectés par une personne.',
    'payerPairings.identityDescription':
      'Le payeur sous une seule graphie, tel que la source le connaît, p. ex. « zelle:jane q public ».',
    'payerPairings.intermediaryDescription':
      'Un organisme parrain, une plateforme de dons, un program d’abondement : ses paiements ne sont jamais rapprochés d’un membre automatiquement.',
    'payerPairings.intermediaryUnpaired':
      'Un intermédiaire paie pour beaucoup de personnes et n’est rapproché d’aucune.',
    'payerPairings.memberOrIntermediary':
      'Indiquez le membre, ou marquez le payeur comme intermédiaire.',
    'payerPairings.labelDescription': 'Le payeur tel que la source l’a écrit.',
    'payerPairings.plural': 'Associations de payeurs',
    'payerPairings.singular': 'Association de payeur',
    stripeCustomerDescription:
      'L’identifiant Customer de Stripe pour ce compte, créé quand un module en a besoin pour la première fois. Pas des données de carte ; jamais modifié à la main.',
    'entries.amountDescription': 'Dans la plus petite unité de la devise.',
    'entries.checkNeedsNumber': 'Un chèque doit porter son numéro.',
    'entries.description':
      'Une ligne par paiement, quelle que soit la personne qui l’a enregistré. Le montant payé est leur somme.',
    'methods.bank-transfer': 'Virement bancaire (ACH, wire)',
    'methods.card': 'Carte',
    'methods.cash': 'Espèces',
    'methods.check': 'Chèque',
    'methods.other': 'Autre',
    'methods.paypal': 'PayPal',
    'methods.zelle': 'Zelle',
    'entries.payment': 'Paiement',
    'entries.payments': 'Paiements',
    'entries.processorMethodDescription':
      'Comment le processeur nomme le moyen de paiement (link, us_bank_account) ; l’enregistrement propre du processeur se retrouve par la référence.',
    'entries.receivedAtDescription':
      'Quand l’argent a été reçu ; maintenant, si le champ est laissé vide.',
    'entries.referenceDescription':
      'Le numéro d’un chèque (obligatoire), une confirmation que le payeur peut montrer, l’identifiant du processeur.',
    'entries.sources.inbox': 'Affecté depuis la boîte de réception',
    'entries.sources.processor': 'Enregistré par le processeur',
    'entries.sources.staff': 'Saisi par l’équipe',
  },
}

/** French as one of Payload's languages, for the map in `../index.ts`. */
export const fr: PluginLanguage = {
  dateFNSKey: 'fr',
  translations: frTranslations,
}
