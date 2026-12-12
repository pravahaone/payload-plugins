import type { PluginLanguage } from '../types'

/**
 * The plugin's admin panel strings in English, under the `publication`
 * namespace: the labels, descriptions and select options of its collections.
 * A language the app enables without a file of its own takes these, and the
 * app's own value for a key wins.
 */
export const enTranslations = {
  publication: {
    group: 'Publications',
    'access.copiedDescription': 'Copied from the publication; change it there.',
    'access.description':
      'Who may read this publication and download it: everyone, anyone signed in, or, for a restricted one, whoever holds `publication.readRestrictedPublications`, which a site bundles into a role of its own. Whoever keeps publications always reads.',
    'access.member': 'Anyone signed in',
    'access.public': 'Everyone',
    'access.restricted':
      'Restricted: whoever holds publication.readRestrictedPublications',
    printedByline: 'Names without a biography',
    printedBylineDescription:
      'For an author who has no biography: the name as it is printed, after any biographies above.',
    kindUnknown: 'No kind called “{{kind}}” is offered.',
    slugReserved:
      'The slug “{{slug}}” is used in the addresses of other pages. Choose another slug.',
    'kinds.periodical': 'Periodical',
    'publications.authorsDescription':
      'Who may edit the whole publication. Not the byline: a reader sees the biographies above.',
    'publications.bylineDescription':
      'Whose names the whole publication is printed under; entries name their own.',
    'publications.collectionDescription':
      'An issue, a book, a course or a report, read on the web entry by entry, with an ePub generated when it publishes.',
    'publications.coverDescription':
      'Shown on the landing page and as the ePub cover.',
    'publications.deleteRefused':
      'This publication still has files ({{count}}), which cannot be kept without it. Delete its files first.',
    'publications.deleteRefusedEntries':
      'This publication still has entries ({{count}}), which cannot be kept without it. Delete or move its entries first.',
    'publications.editionDescription':
      'The edition as readers know it: "2026", "Spring 2026".',
    'publications.epubChangedAtDescription':
      'When an entry last changed. An ePub generated from entries read before this time is withheld until the next generation.',
    'publications.originalDescription':
      'The printed edition, offered as the download in place of a generated ePub.',
    'publications.provenanceAuthored': 'Authored here',
    'publications.provenanceDescription':
      'A digitized publication keeps its original file as the download: the printed edition is the proofread artifact.',
    'publications.provenanceDigitized': 'Digitized from a printed edition',
    'publications.summaryDescription':
      'The editorial introduction on the landing page.',
    'publications.tabPublication': 'Publication',
    'publications.volumeDescription':
      'Volume or issue number, as printed: "50".',
    'entries.authorsDescription':
      'Who may edit this entry. Not the byline: a reader sees the biographies above.',
    'entries.bylineDescription': 'Whose names the entry is printed under.',
    'entries.collectionDescription':
      'An article, chapter or lesson of a publication. Order and nesting decide the contents; the publication decides who may read.',
    'entries.pageRangeDescription':
      'The pages of the printed edition this was taken from, so a reviewer and a reader can check it: "12–15".',
    'entries.partDescription': 'Which part of the series this is.',
    'entries.pathDescription':
      'The slug path within the publication, from the parent chain.',
    'entries.provenanceAuthored': 'Authored here',
    'entries.provenanceExtracted': 'Extracted from a printed edition',
    'entries.seriesDescription':
      'The feature this is a part of, when it is one.',
    'entries.slugDescription':
      'From the title when left empty; unique among the entries of the publication under the same parent.',
    'entries.standfirstDescription':
      'The line under the title: what the piece is about.',
    'entries.tabAttribution': 'Attribution',
    'entries.tabEntry': 'Entry',
    'entries.tabProvenance': 'Provenance',
    'series.collectionDescription':
      'A feature that runs across issues or volumes, so a reader who finds one part finds the rest.',
    'files.collectionDescription':
      'The downloads of a publication. Generated ePubs are written by the platform; an original edition is uploaded here and named on the publication.',
    'files.builtFromDescription':
      'When the entries this ePub was generated from were read.',
    'files.kindEpub': 'Generated ePub',
    'files.kindOriginal': 'Original edition',
    'files.localeDescription': 'The language the generated ePub is in.',
  },
}

/** English as one of Payload's languages, for the map in `../index.ts`. */
export const en: PluginLanguage = {
  dateFNSKey: 'en-US',
  translations: enTranslations,
}
