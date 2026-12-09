import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The publication module's panel strings in French, key for key with `en.ts`. */
export const frTranslations: PluginDefaultTranslationsObject = {
  publication: {
    group: 'Publications',
    'access.copiedDescription':
      'Copié depuis la publication ; modifiez-le là-bas.',
    'access.description':
      'Qui peut lire et télécharger cette publication : tout le monde, toute personne connectée ou, pour une publication restreinte, quiconque détient `publication.readRestrictedPublications`, qu’un site intègre à l’un de ses propres rôles. Les personnes qui gèrent les publications peuvent toujours les lire.',
    'access.member': 'Toute personne connectée',
    'access.public': 'Tout le monde',
    'access.restricted':
      'Restreint : quiconque détient publication.readRestrictedPublications',
    printedByline: 'Noms sans biographie',
    printedBylineDescription:
      'Pour un auteur sans biographie : le nom tel qu’il est imprimé, après les biographies ci-dessus.',
    printedBylineName: 'Nom',
    kindUnknown: 'Aucun type « {{kind}} » n’est proposé.',
    'kinds.periodical': 'Périodique',
    'publications.authorsDescription':
      'Qui peut modifier toute la publication. Ce n’est pas la signature : un lecteur voit les biographies ci-dessus.',
    'publications.bylineDescription':
      'Les noms sous lesquels toute la publication est imprimée ; les entrées indiquent les leurs.',
    'publications.collectionDescription':
      'Un numéro, un livre, un cours ou un rapport, lu sur le web entrée par entrée, avec un ePub généré à la publication.',
    'publications.coverDescription':
      'Affichée sur la page de présentation et comme couverture de l’ePub.',
    'publications.deleteRefused':
      'Cette publication a encore des fichiers ({{count}}), qui ne peuvent être conservés sans elle. Supprimez d’abord ses fichiers.',
    'publications.editionDescription':
      'L’édition telle que les lecteurs la connaissent : « 2026 », « Printemps 2026 ».',
    'publications.epubStaleDescription':
      'Défini lorsqu’une entrée a changé après la génération de l’ePub ; le téléchargement est retenu jusqu’à la prochaine génération.',
    'publications.originalDescription':
      'L’édition imprimée, proposée au téléchargement à la place d’un ePub généré.',
    'publications.provenanceAuthored': 'Rédigée ici',
    'publications.provenanceDescription':
      'Une publication numérisée garde son fichier original comme téléchargement : l’édition imprimée est la version relue.',
    'publications.provenanceDigitized':
      'Numérisée à partir d’une édition imprimée',
    'publications.summaryDescription':
      'L’introduction éditoriale de la page de présentation.',
    'publications.tabDownload': 'Téléchargement',
    'publications.tabPublication': 'Publication',
    'publications.volumeDescription':
      'Volume ou numéro, tel qu’imprimé : « 50 ».',
    'entries.authorsDescription':
      'Qui peut modifier cette entrée. Ce n’est pas la signature : un lecteur voit les biographies ci-dessus.',
    'entries.bylineDescription':
      'Les noms sous lesquels l’entrée est imprimée.',
    'entries.collectionDescription':
      'Un article, un chapitre ou une leçon d’une publication. L’ordre et l’imbrication forment le sommaire ; la publication décide qui peut lire.',
    'entries.pageRangeDescription':
      'Les pages de l’édition imprimée dont elle est tirée, pour qu’un relecteur et un lecteur puissent vérifier : « 12–15 ».',
    'entries.partDescription': 'La partie de la série qu’elle constitue.',
    'entries.pathDescription':
      'Le chemin de slugs dans la publication, d’après la chaîne des parents.',
    'entries.provenanceAuthored': 'Rédigée ici',
    'entries.provenanceExtracted': 'Extraite d’une édition imprimée',
    'entries.seriesDescription':
      'La série dont elle fait partie, le cas échéant.',
    'entries.slugDescription':
      'Tiré du titre s’il est laissé vide ; unique parmi les entrées de la publication sous le même parent.',
    'entries.standfirstDescription':
      'La ligne sous le titre : le sujet du texte.',
    'entries.tabAttribution': 'Attribution',
    'entries.tabEntry': 'Entrée',
    'entries.tabProvenance': 'Provenance',
    'series.collectionDescription':
      'Une série qui se poursuit d’un numéro ou d’un volume à l’autre, pour qu’un lecteur qui en trouve une partie trouve les autres.',
    'files.collectionDescription':
      'Les téléchargements d’une publication. Les ePub générés sont écrits par la plateforme ; une édition originale est téléversée ici et désignée sur la publication.',
    'files.contentHashDescription':
      'Une empreinte des entrées à partir desquelles l’ePub a été généré.',
    'files.kindEpub': 'ePub généré',
    'files.kindOriginal': 'Édition originale',
    'files.localeDescription': 'La langue de l’ePub généré.',
  },
}

/** French as one of Payload's languages, for the map in `../index.ts`. */
export const fr: PluginLanguage = {
  dateFNSKey: 'fr',
  translations: frTranslations,
}
