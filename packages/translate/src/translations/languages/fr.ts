import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The translate module's panel strings in French, key for key with `en.ts`. */
export const frTranslations: PluginDefaultTranslationsObject = {
  translate: {
    sourceUpdatedAtDescription:
      'Date du dernier enregistrement de ce document dans la langue par défaut. Défini automatiquement, non modifiable.',
    localeSyncedAtDescription:
      'Date du dernier enregistrement de CETTE langue, par une modification humaine ou par la tâche de traduction automatique. Comparé à sourceUpdatedAt pour signaler une traduction peut-être obsolète. Défini automatiquement, non modifiable.',
    refresh: 'Retraduire depuis {{source}}',
    refreshCancel: 'Annuler',
    refreshConfirm: 'Retraduire',
    refreshFailed:
      'La traduction n’a pas pu être demandée. Réessayez, ou adressez-vous à la personne qui gère le site.',
    refreshLive:
      'Ce document n’a pas de brouillons : la nouvelle traduction en {{locale}} remplace l’actuelle dès qu’elle est écrite. Retraduire ?',
    refreshQueuedDraft:
      'Demande envoyée. Un brouillon de la traduction en {{locale}} arrive d’ici quelques minutes : comparez-le à la version publiée dans Versions, puis publiez-le.',
    refreshQueuedLive:
      'Demande envoyée. La traduction en {{locale}} sera remplacée d’ici quelques minutes.',
    needsReview:
      '⚠ À vérifier — le contenu en {{source}} a changé depuis la dernière traduction ou modification de cette langue.',
  },
}

/** French as one of Payload's languages, for the map in `../index.ts`. */
export const fr: PluginLanguage = {
  dateFNSKey: 'fr',
  translations: frTranslations,
}
