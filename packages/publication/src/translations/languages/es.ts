import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The plugin's admin panel strings in Spanish, key for key with `en.ts`. */
export const esTranslations: PluginDefaultTranslationsObject = {
  publication: {
    group: 'Publicaciones',
    'access.copiedDescription': 'Copiado de la publicación; cámbielo allí.',
    'access.description':
      'Quién puede leer esta publicación y descargarla: todos, cualquier persona con sesión iniciada o, si es restringida, quien tenga `publication.readRestrictedPublications`, que cada sitio incluye en un rol propio. Quien gestiona las publicaciones siempre puede leerlas.',
    'access.member': 'Cualquier persona con sesión iniciada',
    'access.public': 'Todos',
    'access.restricted':
      'Restringida: quien tenga publication.readRestrictedPublications',
    printedByline: 'Nombres sin biografía',
    printedBylineDescription:
      'Para un autor sin biografía: el nombre tal como se imprime, después de las biografías de arriba.',
    kindUnknown: 'No se ofrece ningún tipo llamado “{{kind}}”.',
    slugReserved:
      'El slug «{{slug}}» se usa en las direcciones de otras páginas. Elija otro slug.',
    'kinds.periodical': 'Publicación periódica',
    'publications.authorsDescription':
      'Quién puede editar la publicación completa. No es la firma: el lector ve las biografías de arriba.',
    'publications.bylineDescription':
      'Bajo qué nombres se imprime la publicación completa; cada entrada indica los suyos.',
    'publications.collectionDescription':
      'Un número, un libro, un curso o un informe, que se lee en la web entrada por entrada, con un ePub que se genera al publicarse.',
    'publications.coverDescription':
      'Se muestra en la página de presentación y como portada del ePub.',
    'publications.deleteRefused':
      'Esta publicación aún tiene archivos ({{count}}), que no pueden conservarse sin ella. Elimine antes sus archivos.',
    'publications.deleteRefusedEntries':
      'Esta publicación aún tiene entradas ({{count}}), que no pueden conservarse sin ella. Elimine o mueva antes sus entradas.',
    'publications.editionDescription':
      'La edición tal como la conocen los lectores: “2026”, “Primavera de 2026”.',
    'publications.epubChangedAtDescription':
      'Cuándo cambió una entrada por última vez. Un ePub generado a partir de entradas leídas antes de esta hora queda retenido hasta la siguiente generación.',
    'publications.originalDescription':
      'La edición impresa, que se ofrece como descarga en lugar de un ePub generado.',
    'publications.provenanceAuthored': 'Escrita aquí',
    'publications.provenanceDescription':
      'Una publicación digitalizada conserva su archivo original como descarga: la edición impresa es el texto corregido.',
    'publications.provenanceDigitized':
      'Digitalizada a partir de una edición impresa',
    'publications.summaryDescription':
      'La introducción editorial de la página de presentación.',
    'publications.tabPublication': 'Publicación',
    'publications.volumeDescription':
      'Número de volumen o de ejemplar, tal como está impreso: “50”.',
    'entries.authorsDescription':
      'Quién puede editar esta entrada. No es la firma: el lector ve las biografías de arriba.',
    'entries.bylineDescription': 'Bajo qué nombres se imprime la entrada.',
    'entries.collectionDescription':
      'Un artículo, capítulo o lección de una publicación. El orden y el anidamiento deciden el índice; la publicación decide quién puede leer.',
    'entries.pageRangeDescription':
      'Las páginas de la edición impresa de las que se tomó, para que un revisor y un lector puedan comprobarlo: “12–15”.',
    'entries.partDescription': 'Qué parte de la serie es.',
    'entries.pathDescription':
      'La ruta de slugs dentro de la publicación, a partir de la cadena de padres.',
    'entries.provenanceAuthored': 'Escrita aquí',
    'entries.provenanceExtracted': 'Extraída de una edición impresa',
    'entries.seriesDescription':
      'La sección de la que forma parte, si es una de ellas.',
    'entries.slugDescription':
      'Se toma del título si se deja vacío; único entre las entradas de la publicación bajo el mismo padre.',
    'entries.standfirstDescription':
      'La línea bajo el título: de qué trata el texto.',
    'entries.tabAttribution': 'Atribución',
    'entries.tabEntry': 'Entrada',
    'entries.tabProvenance': 'Procedencia',
    'series.collectionDescription':
      'Una sección que continúa a lo largo de varios números o volúmenes, para que el lector que encuentra una parte encuentre las demás.',
    'files.collectionDescription':
      'Las descargas de una publicación. Los ePub generados los escribe la plataforma; una edición original se sube aquí y se indica en la publicación.',
    'files.builtFromDescription':
      'Cuándo se leyeron las entradas a partir de las que se generó este ePub.',
    'files.kindEpub': 'ePub generado',
    'files.kindOriginal': 'Edición original',
    'files.localeDescription': 'El idioma del ePub generado.',
  },
}

/** Spanish as one of Payload's languages, for the map in `../index.ts`. */
export const es: PluginLanguage = {
  dateFNSKey: 'es',
  translations: esTranslations,
}
