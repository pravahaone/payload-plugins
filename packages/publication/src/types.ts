/*
 * Document types of the publication module, resolved through Payload's
 * `GeneratedTypes` augmentation rather than a generated file of this
 * package: a site's `payload-types.ts` describes these collections
 * with whatever its other modules add, and the module's code must accept
 * exactly that shape. Inside this package, `dev/payload-types.ts` provides
 * the augmentation; in a site, its own generated types do; in a site
 * that has generated none, the fallbacks in `types.fallback.ts` stand in
 * (`ResolveDocument`, below).
 *
 * Types only: nothing here runs, and nothing here imports a file that does.
 */
import type { GeneratedTypes } from 'payload'

import type {
  BiographyUntyped,
  PublicationEntryUntyped,
  PublicationFileUntyped,
  PublicationUntyped,
  SeriesUntyped,
} from './types.fallback'

/** The site's generated type for a collection, or the module's fallback where it has none. */
type ResolveDocument<Slug extends string, Fallback> = GeneratedTypes extends {
  collections: { [K in Slug]: infer Doc }
}
  ? Doc
  : Fallback

export type Publication = ResolveDocument<'publications', PublicationUntyped>
export type PublicationEntry = ResolveDocument<
  'publication-entries',
  PublicationEntryUntyped
>
/**
 * A series of publications, as the site's types describe it.
 */
export type Series = ResolveDocument<'series', SeriesUntyped>
export type PublicationFile = ResolveDocument<
  'publication-files',
  PublicationFileUntyped
>
/** The site's upload collection, as the content module types it: a cover is drawn by its `Media` section. */
export type { Media } from '@pravahaone/payload-content/types'
/** A biography a byline names, resolved the same way. */
export type Biography = ResolveDocument<'biographies', BiographyUntyped>
