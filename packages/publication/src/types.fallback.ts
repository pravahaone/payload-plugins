/*
 * The publication module's documents where the site has generated no
 * types: the fallbacks `ResolveDocument` (`./types.ts`) stands
 * in with. They are the module's
 * own shape (what `pnpm generate:types` writes for the dev config), with
 * ids widened to `number | string`, since a site chooses its id type, the
 * site's biographies reduced to what the module reads of them, its upload
 * collection the content module's type, and the auth collection an id
 * alone. A field the module's
 * own code reads that is missing here fails `check:types:untyped`, so
 * this file is kept to what is read; a field nothing reads may stay.
 * Derived by `tools/scripts/fallback-types.mjs` from
 * `scripts/fallback-types.config.mjs`, never edited by hand;
 * `check:types:fallback` says when it is stale.
 *
 * Types only: nothing here runs, and nothing here imports a file that does.
 */
import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'
import type { JsonObject, TypeWithID } from 'payload'

import type { Media } from '@pravahaone/payload-content/types'

/** A document of a collection the site brings, untyped. */
type UntypedDocument = JsonObject & TypeWithID

/** A rich-text field's value, whatever nodes its editor allows. */
export type RichText = SerializedEditorState

export interface BiographyUntyped {
  id: number | string
  name: string
  slug: string
}
export interface PublicationUntyped {
  id: number | string
  title: string
  slug: string
  kind: string
  cover?: (number | string | null) | Media
  summary?: RichText | null
  volume?: string | null
  edition?: string | null
  publishedOn?: string | null
  byline?: (number | string | BiographyUntyped)[] | null
  printedByline?:
    | {
        name: string
        id?: string | null
      }[]
    | null
  authors?: (number | string | UntypedDocument)[] | null
  provenance: 'authored' | 'digitized'
  original?: (number | string | null) | PublicationFileUntyped
  epubChangedAt?: string | null
  epubGeneratedAt?: string | null
  meta?: {
    title?: string | null
    image?: (number | string | null) | Media
    description?: string | null
  }
  access: 'public' | 'member' | 'restricted'
  createdBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedAt: string
  createdAt: string
  _status?: ('draft' | 'published') | null
}
export interface PublicationEntryUntyped {
  id: number | string
  _order?: string | null
  parent?: (number | string | null) | PublicationEntryUntyped
  title: string
  slug?: string | null
  publication: number | string | PublicationUntyped
  path?: string | null
  standfirst?: string | null
  body?: RichText | null
  byline?: (number | string | BiographyUntyped)[] | null
  printedByline?:
    | {
        name: string
        id?: string | null
      }[]
    | null
  authors?: (number | string | UntypedDocument)[] | null
  series?: (number | string | null) | SeriesUntyped
  part?: number | null
  provenance: 'authored' | 'extracted'
  pageRange?: string | null
  access?: ('public' | 'member' | 'restricted') | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedAt: string
  createdAt: string
  _status?: ('draft' | 'published') | null
  _h_slugPath?: string | null
  _h_titlePath?: string | null
}
export interface SeriesUntyped {
  id: number | string
  title: string
  slug: string
  description?: RichText | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedAt: string
  createdAt: string
}
export interface PublicationFileUntyped {
  id: number | string
  publication: number | string | PublicationUntyped
  kind: 'epub' | 'original'
  locale?: string | null
  builtFrom?: string | null
  access?: ('public' | 'member' | 'restricted') | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedAt: string
  createdAt: string
  url?: string | null
  thumbnailURL?: string | null
  filename?: string | null
  mimeType?: string | null
  filesize?: number | null
  width?: number | null
  height?: number | null
  _stored?: boolean | null
  _transforms?: Record<string, unknown> | null
  original?: {
    filename?: string | null
    url?: string | null
    mimeType?: string | null
    filesize?: number | null
    width?: number | null
    height?: number | null
    prefix?: string | null
    _objectKey?: string | null
    _stored?: boolean | null
  }
  focalX?: number | null
  focalY?: number | null
}
