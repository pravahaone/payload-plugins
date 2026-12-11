import type { ResolveDocument } from '@pravahaone/shared/payload'

import type {
  BiographyUntyped,
  PublicationEntryUntyped,
  PublicationFileUntyped,
  PublicationUntyped,
  SeriesUntyped,
} from './types.fallback'

/**
 * A publication as the app's generated types describe it, with whatever its
 * other plugins add, or the plugin's own type where the app has generated
 * none.
 */
export type Publication = ResolveDocument<'publications', PublicationUntyped>
/** An entry of a publication, resolved the same way. */
export type PublicationEntry = ResolveDocument<
  'publication-entries',
  PublicationEntryUntyped
>
/** A series of entries across publications, resolved the same way. */
export type Series = ResolveDocument<'series', SeriesUntyped>
/** A download of a publication, resolved the same way. */
export type PublicationFile = ResolveDocument<
  'publication-files',
  PublicationFileUntyped
>
/** A document of the app's upload collection, typed by the content plugin. */
export type { Media } from '@pravahaone/payload-content/types'
/** A biography a byline names, resolved the same way. */
export type Biography = ResolveDocument<'biographies', BiographyUntyped>
