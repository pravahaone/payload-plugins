import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The subscription module's panel strings in French, key for key with `en.ts`. */
export const frTranslations: PluginDefaultTranslationsObject = {
  subscription: {
    group: 'Lettre d’information',
    'issues.collectionDescription':
      'Ce qui a été envoyé, à qui et quand. Créé quand un document est publié pour la première fois, quand le personnel le renvoie, ou par un récapitulatif ; jamais à la main.',
    'issues.contentDescription':
      'Le message par langue, tel qu’envoyé. Pris au démarrage de la tâche ; les modifications ultérieures de la source n’y changent rien.',
    'issues.createdByDescription': 'Qui l’a publié ou envoyé.',
    'issues.failedCountDescription':
      'Destinataires que le fournisseur a refusés d’emblée.',
    'issues.itemsDescription':
      'Les documents qu’un récapitulatif a rassemblés.',
    'issues.kindDigest': 'Récapitulatif',
    'issues.kindPublish': 'Première publication',
    'issues.kindResend': 'Renvoi',
    'issues.lastErrorDescription':
      'Pourquoi la dernière tentative s’est arrêtée. Conservé après une reprise réussie.',
    'issues.lastRecipientIdDescription':
      'L’identifiant du dernier destinataire tenté. L’effacer relance le numéro depuis le début et l’envoie de nouveau à tout le monde.',
    'issues.reasonDescription':
      'Pourquoi ceci a été renvoyé, tel que le membre du personnel l’a indiqué.',
    'issues.recipientCountDescription':
      'Comptés au début de l’envoi : les abonnés au moment où le numéro a été créé, moins ceux auxquels il ne peut pas écrire.',
    'issues.sendAtDescription':
      'Quand la tâche peut démarrer. D’ici là, le numéro peut être annulé depuis le document.',
    'issues.sentAtDescription': 'Quand l’envoi s’est terminé.',
    'issues.sentCountDescription': 'Destinataires tentés jusqu’ici.',
    'issues.sourceDescription': 'Le document dont ce numéro est une copie.',
    'issues.statusDescription':
      'Défini par la tâche d’envoi. Un numéro bloqué sur `sending` signifie que la tâche s’est arrêtée ; la prochaine exécution reprend depuis le curseur.',
    'issues.statusFailed': 'Échoué',
    'issues.statusScheduled': 'Programmé',
    'issues.statusSending': 'En cours d’envoi',
    'issues.statusSent': 'Envoyé',
    'issues.tagsDescription':
      'Les abonnés qui l’ont reçu : les personnes ayant un abonnement confirmé à l’une de ces étiquettes, moins les adresses exclues.',
    'issues.titleDescription':
      'L’objet dans la langue par défaut du site, au moment de la création du numéro.',
    'status.cancel': 'Annuler',
    'status.cancelled': 'Annulé. Rien ne sera envoyé.',
    'status.counting': 'Envoi en cours : décompte des destinataires…',
    'status.couldNotCancel': 'Annulation impossible.',
    'status.couldNotLookUp': 'Impossible de déterminer les destinataires.',
    'status.couldNotResume': 'Reprise impossible.',
    'status.couldNotSendAgain': 'Impossible de le renvoyer.',
    'status.failedAfter': 'Échec après {{sent}} sur {{recipients}}',
    'status.heading': 'Lettre d’information',
    'status.keepAsIs': 'Laisser tel quel',
    'status.loading': 'Chargement…',
    'status.mailsAt': 'Envoi le {{when}}{{again}}.',
    'status.mailsNever': 'Le publier n’envoie de courriel à personne.',
    'status.mailsOnce':
      'Envoyé une fois, aux abonnés de ses étiquettes, lors de sa première publication.',
    'status.nobodySubscribed':
      'Personne n’est abonné à ses étiquettes pour le moment.',
    'status.nothingSent': 'Rien n’a été envoyé.',
    'status.reasonPlaceholder': 'Pourquoi il est renvoyé (enregistré)',
    'status.resume': 'Reprendre',
    'status.resumed':
      'Repris. L’envoi continue vers ceux qu’il n’avait pas encore atteints.',
    'status.scheduled':
      'Programmé. Il sera envoyé le {{when}}, sauf annulation d’ici là.',
    'status.sendAgain': 'Renvoyer',
    'status.sendAgainAsk': 'Renvoyer…',
    'status.sendAgainTo':
      'Renvoyer à {{count}} abonnés ? L’envoi part après le délai d’annulation.',
    'status.sendAgainToUpTo':
      'Renvoyer à {{count}} abonnés au plus ? L’envoi part après le délai d’annulation.',
    'status.sendAgainToOne':
      'Renvoyer à 1 abonné ? L’envoi part après le délai d’annulation.',
    'status.sending': 'Envoi en cours : {{sent}} sur {{recipients}}',
    'status.sent': 'Envoyé le {{when}} à {{sent}} sur {{recipients}}',
    'status.sentAgain': ' (renvoi)',
    'status.sentAgainReason': ' — renvoyé : {{reason}}',
    'sources.firstPublishedAtDescription':
      'Quand ceci a été publié pour la première fois. L’envoi a lieu une seule fois, à ce moment-là.',
    'sources.sendOnPublish': 'Envoyer aux abonnés à la première publication',
    'sources.sendOnPublishDescription':
      'Envoyé une fois, aux abonnés des étiquettes de ce document, lors de sa première publication. Les modifications ultérieures changent la page, et rien dans aucune boîte de réception.',
    'sources.visibilityBoth': 'Sur le site et par e-mail',
    'sources.visibilityDescription':
      '« Par e-mail seulement » en fait une annonce : elle est envoyée à la publication et n’a pas de page sur le site.',
    'sources.visibilityEmail': 'Par e-mail seulement',
    'sources.visibilityWeb': 'Sur le site seulement',
    'suppressions.collectionDescription':
      'Liste des adresses à ne jamais écrire. Survit à la suppression du compte, à dessein. Supprimer une ligne ici réactive les envois.',
    'suppressions.emailDescription':
      'Mise en minuscules par le code d’écriture, pour qu’une adresse ne puisse pas être exclue deux fois à cause des majuscules et qu’une recherche ne manque pas une exclusion existante.',
    'suppressions.noteDescription':
      'Contexte facultatif pour le personnel. Restez factuel : ce sont des données personnelles, communicables sur demande d’accès aux données.',
    'suppressions.reasonBounced': 'Rejet définitif',
    'suppressions.reasonComplained': 'Signalement comme spam',
    'suppressions.reasonDescription':
      'Détermine le comportement : seul `unsubscribed` peut être levé par la personne qui se réabonne. Les autres bloquent tout envoi.',
    'suppressions.reasonErased': 'Effacé sur demande',
    'suppressions.reasonManual': 'Ajouté par le personnel',
    'suppressions.reasonUnsubscribed': 'Désabonné',
    'tags.description':
      'Affiché à côté de la case à cocher du formulaire d’abonnement. Dites ce que la personne accepte de recevoir, et à quelle fréquence environ. Pas de traduction automatique : c’est ce à quoi une personne consent.',
    'tags.frequencyDaily': 'Récapitulatif quotidien',
    'tags.frequencyDescription':
      'Un récapitulatif rassemble en un seul message ce qui a été publié sous l’étiquette depuis le dernier numéro.',
    'tags.frequencyImmediate':
      'Immédiatement, à chaque publication de document',
    'tags.frequencyWeekly': 'Récapitulatif hebdomadaire',
    'tags.groupDescription':
      'Les personnes s’abonnent à des étiquettes. Un document classé sous une étiquette ouverte à l’abonnement est envoyé à ses abonnés lors de sa première publication.',
    'tags.subscribableDescription':
      'Proposé sur le formulaire d’abonnement et dans le center de préférences. Décochez pour retirer cet envoi : les consentements existants restent intacts et plus rien n’est envoyé.',
    'subscribers.accountDescription':
      'Le compte dont le membre tient cette ligne depuis la page du compte. Facultatif : la plupart des abonnés n’en ont pas. Un compte commémoratif ou restreint, lié ou à la même adresse, arrête ses envois.',
    'subscribers.collectionDescription':
      'À qui l’on écrit, une ligne par adresse. S’abonner crée une ligne ici, jamais un compte ; une ligne est liée à un compte dès que son membre gère ses envois depuis la page du compte.',
    'subscribers.emailDescription':
      'Où partent les envois. Enregistrée en minuscules : une adresse, une seule ligne.',
    'subscribers.preferredLocaleDescription':
      'La langue des envois : celle dans laquelle la personne s’est abonnée ou a confirmé. Vide, c’est celle du compte lié.',
    'subscribers.sourceDescription':
      'D’où vient la demande : formulaire du pied de page, page du compte, import par le personnel. Fait partie de la preuve de consentement.',
    'subscribers.statusDescription':
      'Seul `subscribed` peut recevoir des envois. `pending` n’a pas confirmé et ne reçoit rien d’autre que la demande de confirmation.',
    'subscribers.statusPending': 'En attente de confirmation',
    'subscribers.statusSubscribed': 'Abonné',
    'subscribers.statusUnsubscribed': 'Désabonné',
    'subscribers.subscription': 'Abonnement',
    'subscribers.subscriptions': 'Abonnements',
    'subscribers.subscriptionsDescription':
      'Les envois que cette personne a demandés. Le consentement est donné par étiquette et porte ses propres horodatages.',
  },
}

/** French as one of Payload's languages, for the map in `../index.ts`. */
export const fr: PluginLanguage = {
  dateFNSKey: 'fr',
  translations: frTranslations,
}
