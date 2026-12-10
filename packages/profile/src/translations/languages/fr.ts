import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The profile module's panel strings in French, key for key with `en.ts`. */
export const frTranslations: PluginDefaultTranslationsObject = {
  profile: {
    birthdateDescription:
      'Facultative ; une fois donnée, la date complète : année, mois et jour. Un enregistrement plus ancien peut n’en contenir qu’une partie, que le personnel peut corriger ou effacer ici. Stockée chiffrée : elle ne peut être ni recherchée, ni triée, ni filtrée ici, et une sauvegarde de la base de données ne l’expose pas. Un administrateur peut toujours la lire.',
    'contact.addressPrimary': 'Principale',
    'contact.addressPrimaryDescription':
      'Utilizée pour les envois postaux et les lettres fiscales.',
    'contact.phonePrimary': 'Principal',
    'contact.phonePrimaryDescription':
      'Celui qui est utilizé quand un seul numéro peut être affiché.',
    'contact.verificationRequestedAtDescription':
      'Quand un code a été demandé pour la dernière fois : le délai entre deux demandes en dépend.',
    'contact.verifiedDescription':
      'Prouvé par un code à usage unique envoyé à ce numéro. Défini par le système ; l’équipe peut le cocher à la main pour un numéro vérifié par un autre moyen.',
    deathDateDescription:
      'La date du décès de la personne, si elle est connue — telle que signalée par le personnel ou la famille. Distincte de memorializedAt (le moment où le personnel a effectué l’action de commémoration, ci-dessus), qui peut intervenir des jours ou des semaines plus tard.',
    deletionRequestedAtDescription:
      'Renseigné quand le titulaire du compte en demande lui-même la fermeture, effacé à l’annulation ou à la confirmation. Simple repère visible du personnel — la capacité réelle réside dans deletionToken.',
    documentCategoryDescription:
      '« Reçu fiscal » est attribué automatiquement par la tâche de la lettre annuelle, ou par le personnel lors de l’ajout d’une ancienne lettre numérisée. Tout le reste reste « Général ».',
    documentCategoryGeneral: 'Général',
    documentCategoryTaxReceipt: 'Reçu fiscal',
    documentContextDescription:
      'Contexte facultatif affiché à côté du lien de téléchargement.',
    documentDescription:
      'Des fichiers qu’UN membre précis télécharge depuis son compte — un reçu fiscal, un accord signé. Rien de destiné au public ; utilizez « Media » pour cela.',
    documentOwnerDescription:
      'Le membre qui peut voir et télécharger ce fichier.',
    documentTitleDescription:
      'Affiché au membre comme nom du téléchargement — « Reçu de dons 2025 », pas le nom brut du fichier.',
    documentUploadedByDescription:
      'Renseigné automatiquement d’après le membre du personnel connecté.',
    emailAddressDescription:
      'Unique sur l’ensemble des profils — voir emailGroup.ts pour savoir pourquoi ce champ est réservé aux administrateurs alors que tout le tableau l’est déjà.',
    emailOnePrimary: 'Une seule adresse e-mail peut être principale.',
    emailIsPrimaryDescription:
      'Reflète l’e-mail de connexion de ce profil. Exactement une ligne cochée — mirrorPrimaryEmail garde ce champ et users.email alignés dans la même écriture.',
    emailLinkedAccountIdDescription:
      'La ligne `account` de Better Auth (son propre id, pas l’accountId du fournisseur) qui a vérifié cette adresse en dernier — quel e-mail appartient à quel compte connecté quand plusieurs partagent un même fournisseur. Effacé avec `provider` à la déconnexion.',
    emailProviderApple: 'Apple',
    emailProviderDescription:
      'Le fournisseur OAuth qui a vérifié cette adresse en dernier, le cas échéant — commande le badge « Connectée à X ». Renseigné par le système uniquement.',
    emailProviderGoogle: 'Google',
    emailsDescription:
      'Toutes les adresses vérifiées de ce profil. Une seule est principale et reflète l’e-mail de connexion ci-dessus. Gérées par le système — les membres les modifient depuis la page de leur compte, jamais ici.',
    emailVerifiedDescription:
      'Renseigné par Better Auth quand l’adresse est confirmée, ou par le fournisseur lors d’une connexion via un réseau social.',
    erasedAtDescription:
      'Renseigné par POST /api/users/:id/erase. Sa présence signifie que les champs personnels de cette ligne ont été effacés et que la ligne n’est plus qu’une trace.',
    group: 'Personnes',
    imageDescription:
      'URL de l’avatar fournie par le réseau social. Pas un téléversement Payload.',
    journalCreatedByDescription:
      'Qui l’a fait : le compte connecté au moment de l’enregistrement. Vide pour un changement fait depuis un terminal ou un webhook, ou via un lien envoyé par e-mail.',
    journalDescription:
      'Ajout uniquement. Personne ne peut modifier ni supprimer une entrée — corrigez une erreur par une seconde entrée.',
    journalDetailDescription:
      'Ce qui s’est passé et pourquoi : comment la demande est arrivée, comment l’identité a été vérifiée, qui l’a autorisée. Ce sont des données personnelles, communicables sur demande d’accès aux données, et effacées lors d’un effacement, l’entrée elle-même étant conservée.',
    journalDetailErasedDescription:
      'Renseigné quand la personne concernée a été effacée et que le texte libre de cette entrée a été supprimé. L’événement et sa date sont conservés délibérément.',
    journalEventAgeRestricted: 'Signalé sous le seuil d’âge',
    journalEventClosed: 'Compte fermé',
    journalEventClosureRequested: 'Fermeture demandée',
    journalEventDescription:
      'Un vocabulaire fixe plutôt qu’un texte libre, pour que l’historique soit filtrable et qu’un événement signifie une seule chose dans tout un déploiement.',
    journalEventEmailAdded: 'Adresse e-mail ajoutée',
    journalEventEmailChanged: 'Adresse e-mail modifiée',
    journalEventErased: 'Effacé',
    journalEventErasureRequested: 'Effacement demandé (art. 17)',
    journalEventMemorialized: 'Passé en compte commémoratif',
    journalEventOther: 'Autre',
    journalEventPhoneChanged: 'Numéro de téléphone principal modifié',
    journalEventPhoneVerified: 'Numéro de téléphone vérifié',
    journalEventRecordsReassigned:
      'Enregistrements réattribués à un autre profil',
    journalEventRelationshipChanged: 'Relation ajoutée ou retirée',
    journalEventRestored: 'Compte rétabli',
    journalEventRolesChanged: 'Rôles modifiés',
    journalEventSarAnswered: 'Réponse à une demande d’accès aux données',
    journalEventTiersChanged: 'Niveaux modifiés',
    journalUserDescription: 'Le compte que concerne cette entrée.',
    localeResetFromDescription:
      'Renseigné automatiquement quand une connexion constate que la langue préférée de ce compte n’est plus prise en charge — enregistre la langue d’ORIGINE, pour l’avis unique sur la page du compte. Effacé quand cet avis est fermé.',
    memorializedAtDescription:
      'Renseigné via POST /api/users/:id/memorialize. Bloque la connexion et arrête les envois tout en gardant le compte et son historique intacts. Enregistrez qui s’occupe désormais des affaires par une relation « Gère les affaires de » sur SON propre compte — jamais par des identifiants partagés.',
    mergeDescription:
      'Le suivi d’une tentative de fusion de comptes. Voir mergeUsers.ts et le commentaire d’en-tête de cette collection.',
    mergeLoserConfirmedAtDescription:
      'Quand le lien du compte absorbé a été cliqué.',
    mergeLoserDescription:
      'Le compte absorbé puis supprimé définitivement. Vidé automatiquement une fois cette suppression faite — voir le commentaire d’en-tête de la collection.',
    mergeLoserEmailSnapshotDescription:
      'L’adresse principale du compte absorbé au moment de la demande — la seule trace durable de l’identité de ce compte une fois supprimé. Voir le commentaire d’en-tête de la collection.',
    mergeNoteDescription:
      'Contexte facultatif saisi par le personnel au moment de la demande (comment le doublon a été repéré, etc.). Texte libre — communicable sur demande d’accès aux données, même prudence que pour UserJournal.detail.',
    mergeRequestedByDescription:
      'Le membre du personnel qui a lancé cette demande de fusion.',
    mergeStatusCancelled: 'Annulée',
    mergeStatusCompleted: 'Terminée',
    mergeStatusConfirmed: 'Confirmée, prête à exécuter',
    mergeStatusExpired: 'Expirée',
    mergeStatusPending: 'En attente de confirmation',
    mergeSurvivorConfirmedAtDescription:
      'Quand le lien du compte conservé a été cliqué.',
    mergeSurvivorDescription: 'Le compte qui subsiste après la fusion.',
    mergeSurvivorEmailSnapshotDescription:
      'L’adresse principale du compte conservé au moment de la demande. Gardée même une fois `survivor` renseigné, pour que l’enregistrement reste lisible si ce compte est ensuite supprimé à son tour ou change d’adresse.',
    minorRestrictedAtDescription:
      'Renseigné automatiquement quand une date de naissance place cette personne sous le seuil d’âge du déploiement : le consentement marketing est retiré et le compte est signalé. Cela ne bloque PAS la connexion, et ne s’efface pas de lui-même à la majorité — une personne l’efface, pour qu’il reste une trace de qui a décidé que le compte peut de nouveau recevoir des envois.',
    nameDescription:
      'Composé du prénom et du nom quand l’un des deux est renseigné. Better Auth exige ce champ et l’écrit directement lors d’une inscription via un réseau social, c’est pourquoi il est stocké plutôt que virtuel.',
    noteAuthorDescription:
      'Renseigné automatiquement d’après le membre du personnel connecté.',
    noteBodyDescription:
      'Rédigez-la comme si la personne allait la lire : par défaut elle le peut, et même masquée, la note est communicable sur demande d’accès aux données. Factuelle et précise ; aucun jugement sur la personne.',
    noteDescription:
      'Observations du personnel. Visibles par la personne par défaut — rédigez-les comme si elle allait les lire, car elle le peut.',
    noteUserDescription: 'La personne que concerne cette note.',
    noteVisibleToSubjectDescription:
      'Activé par défaut, délibérément. Décochez UNIQUEMENT pour une information qui doit être conservée et ne doit pas être montrée — la protection des personnes vulnérables en étant le cas évident. La masquer ne l’exclut pas d’une demande d’accès aux données.',
    pendingLinkAddressDescription: 'L’adresse en attente de vérification.',
    pendingLinkOwnerDescription:
      'Le profil qui a demandé à ajouter cette adresse.',
    pendingLinkTokenDescription:
      'À usage unique — la ligne est supprimée à son utilization.',
    phoneNumberDescription:
      'Dérivé : le numéro principal vérifié de la liste de téléphones ci-dessous. C’est là que vont les codes SMS.',
    phoneNumberVerifiedDescription: 'Dérivé en même temps que phoneNumber.',
    'pronounOptions.he-him': 'il',
    'pronounOptions.she-her': 'elle',
    'pronounOptions.they-them': 'iel',
    pronouns: 'Pronoms',
    pronounsDescription: 'Tels que cette personne se décrit.',
    relationship: 'Relation',
    relationshipNoteDescription:
      'Contexte facultatif. Données personnelles sur les deux personnes, communicables à chacune sur demande d’accès aux données : restez factuel.',
    relationships: 'Relations',
    relationshipsDescription:
      'Réservées au personnel. Jamais montrées aux utilizateurs, elles n’accordent RIEN — ni vue partagée, ni connexion, et surtout aucun héritage de rôle.',
    relationshipTypeAffairsHandledBy: 'Affaires gérées par',
    relationshipTypeChildren: 'Enfant',
    relationshipTypeColleague: 'Collègue',
    relationshipTypeHandlesAffairs: 'Gère les affaires de',
    relationshipTypeKnows: 'Ami / connaissance',
    relationshipTypeParent: 'Parent',
    relationshipTypeRelatedTo: 'Autre membre de la famille',
    relationshipTypeSibling: 'Frère ou sœur',
    relationshipTypeSpouse: 'Conjoint ou partenaire',
    tiers: 'Niveaux',
    tiersDescription:
      'La place de la personne dans l’organization, visible par elle sur sa page de compte et par l’équipe, jamais par le public. Un niveau entraîne les niveaux au-dessus ; pour en retirer un, retirez d’abord le niveau en dessous.',
    termsAcceptedAtDescription:
      'Quand les conditions ont été acceptées. Renseigné automatiquement.',
    termsAcceptedVersionDescription:
      'Version des conditions d’utilization acceptée par cet utilizateur. Renseignée à l’inscription — jamais modifiée à la main.',
    twoFactorOtpChannelDescription:
      'Où sont envoyés les codes à usage unique du second facteur. Le SMS est moins sûr qu’une application d’authentification (échange de carte SIM) ; il est proposé pour qu’un membre sans application d’authentification ait tout de même un second facteur.',
    twoFactorOtpChannelEmail: 'E-mail',
    twoFactorOtpChannelSms: 'SMS vers le téléphone principal',
    'users.deviceTimezoneDescription':
      'Le fuseau horaire que son appareil a signalé en dernier, utilizé par les e-mails tant que le sien n’est pas défini (détection automatique). Écrit par le site, pas à la main.',
    'users.preferences': 'Préférences',
    'users.preferredLocaleDescription':
      'La langue dans laquelle la personne préfère consulter le site. Non défini : détection automatique depuis le navigateur.',
    'users.publicIdDescription':
      'Référence externe dérivée par le système. Unicité non garantie. Jamais modifiable.',
    'users.timezoneDescription':
      'Identifiant de fuseau horaire IANA, par ex. « Asia/Tokyo ». Non défini : détection automatique depuis le navigateur. Sert à l’affichage des dates et des heures.',
    'panel.merge.cancel': 'Annuler cette demande',
    'panel.merge.cancelled':
      'Annulée. Rechargez cette page pour voir le nouveau statut.',
    'panel.merge.cancelling': 'Annulation…',
    'panel.merge.couldNotCancel':
      'Impossible d’annuler cette demande. Réessayez.',
    'panel.merge.couldNotStart': 'Impossible de lancer la fusion.',
    'panel.merge.discarded': 'Écartés : {{items}}.',
    'panel.merge.emailsSent':
      'E-mails de confirmation envoyés aux deux adresses. Rien n’est fusionné tant que les deux n’ont pas confirmé — voir la nouvelle ligne dans « User Merge Requests ».',
    'panel.merge.emailsFailed':
      'Demande de fusion créée, mais l’e-mail de confirmation n’a pas pu être envoyé à : {{sides}}. Consultez les journaux d’envoi avant d’attendre un clic.',
    'panel.merge.execute': 'Exécuter la fusion',
    'panel.merge.executeDescription':
      'Les deux comptes ont confirmé par e-mail. C’est irréversible — le compte absorbé est supprimé définitivement dès l’exécution. Saisissez l’adresse e-mail ACTUELLE de chaque compte (pas forcément celle qu’il avait à la création de cette demande) pour confirmer qu’il s’agit bien de ces deux comptes, maintenant.',
    'panel.merge.executeHeading': 'Exécuter cette fusion',
    'panel.merge.failed': 'La fusion a échoué. Réessayez.',
    'panel.merge.inProgress':
      'L’un de ces comptes a déjà une demande de fusion en cours.',
    'panel.merge.loserEmailPlaceholder': 'E-mail actuel du compte absorbé',
    'panel.merge.loserLabel': 'E-mail du compte en double',
    'panel.merge.loserPlaceholder': 'duplicate-account@example.com',
    'panel.merge.merged': 'Fusionnés. Le compte absorbé n’existe plus.',
    'panel.merge.merging': 'Fusion…',
    'panel.merge.noteLabel': 'Note (facultative)',
    'panel.merge.notePlaceholder':
      'Note facultative — comment le doublon a été repéré, etc.',
    'panel.merge.reload':
      'Rechargez cette page — la demande est maintenant terminée.',
    'panel.merge.repointed': 'Réattribués : {{items}}.',
    'panel.merge.start': 'Lancer la fusion',
    'panel.merge.startDescription':
      'Ce compte est conservé. Saisissez l’e-mail de l’AUTRE compte (le doublon) — rien n’est fusionné tant que les deux adresses n’ont pas confirmé par e-mail et qu’un membre du personnel n’a pas ensuite exécuté la fusion.',
    'panel.merge.startHeading': 'Fusionner un compte en double dans celui-ci',
    'panel.merge.starting': 'Lancement…',
    'panel.merge.survivorEmailPlaceholder': 'E-mail actuel du compte conservé',
    'panel.verification.alreadyVerified':
      'Cette adresse vient d’être vérifiée — rien n’a été envoyé.',
    'panel.verification.couldNotSend': 'Envoi impossible. Réessayez.',
    'panel.verification.resend': 'Renvoyer l’e-mail de vérification',
    'panel.verification.sending': 'Envoi…',
    'panel.verification.sent': 'Envoyé',
    'panel.verification.sentNote':
      'Envoyé. Il peut mettre quelques minutes à arriver.',
  },
}

/** French as one of Payload's languages, for the map in `../index.ts`. */
export const fr: PluginLanguage = {
  dateFNSKey: 'fr',
  translations: frTranslations,
}
