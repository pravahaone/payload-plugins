import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The plugin's admin panel strings in Spanish, key for key with `en.ts`. */
export const esTranslations: PluginDefaultTranslationsObject = {
  translate: {
    sourceUpdatedAtDescription:
      'Cuándo se guardó este documento por última vez en el idioma predeterminado. Se establece automáticamente; no es editable.',
    localeSyncedAtDescription:
      'Cuándo se guardó ESTE idioma por última vez, por una edición humana o por la tarea de traducción automática. Se compara con sourceUpdatedAt para señalar una traducción que puede estar desactualizada. Se establece automáticamente; no es editable.',
    refresh: 'Volver a traducir desde {{source}}',
    refreshCancel: 'Cancelar',
    refreshConfirm: 'Volver a traducir',
    refreshFailed:
      'No se pudo solicitar la traducción. Inténtelo de nuevo o consulte a quien administra el sitio.',
    refreshLive:
      'Este documento no tiene borradores: la nueva traducción en {{locale}} reemplaza la actual en cuanto se escribe. ¿Volver a traducir?',
    refreshQueuedDraft:
      'Solicitada. En unos minutos llegará un borrador de la traducción en {{locale}}: compárelo con la versión publicada en Versiones y luego publíquelo.',
    refreshQueuedLive:
      'Solicitada. La traducción en {{locale}} se reemplazará en unos minutos.',
    needsReview:
      '⚠ Requiere revisión: el contenido en {{source}} ha cambiado desde la última vez que se tradujo o editó este idioma.',
  },
}

/** Spanish as one of Payload's languages, for the map in `../index.ts`. */
export const es: PluginLanguage = {
  dateFNSKey: 'es',
  translations: esTranslations,
}
