import type { Access } from 'payload'

import type { CollectionOverride } from '@pravahaone/shared/payload'

import type { ContentTranslationKeys } from '../translations'
import type { MarkedLanguageOption } from './languages'

/**
 * A kind of place or of facility: a stored value, a label and the Lucide
 * icon it is shown with.
 */
export type RecordKind = {
  /** A Lucide icon name, in kebab case: `landmark`, `building-2`. */
  icon: string
  /**
   * The panel's label: a key in the `content` namespace, or a plain string
   * for the app's own kind.
   */
  label: ContentTranslationKeys | (string & {})
  /** What is stored; letters, digits and hyphens. */
  value: string
}

/** An app's override of a collection; the shared `CollectionOverride`. */
export type RecordCollectionOverride = CollectionOverride

/** The records' access. */
type RecordsAccess = {
  /**
   * Who may create a record, where it differs from `write`; Payload asks it
   * with the record to be and no id.
   * @default `write`
   */
  create?: Access
  /**
   * Who may read a record.
   * @default a published record for anyone, a draft for whoever passes `write`
   */
  read?: Access
  /** Who may create, change and delete a record. Required. */
  write: Access
}

/**
 * The editorial records plugin's options: `biographies`, `places`,
 * `facilities`, `timeline-entries` and `quotes`.
 */
export type EditorialRecordsOptions = {
  /** Who may read and write the records. */
  access: RecordsAccess
  /**
   * The path the app mounts a biography's page under, `<path>/<slug>`,
   * which a byline, search and the sitemap link to; `false` for a site
   * that gives biographies no page. A trailing slash is dropped. Changing
   * from or to `false` takes a migration, then a reindex of search.
   * @default '/people'
   */
  biographyPath?: false | string
  /**
   * The kinds the panel offers, in place of the plugin's own: spread
   * `PLACE_KINDS` or `FACILITY_KINDS` to add to them. A stored value no
   * longer listed has to be migrated first.
   */
  kinds?: {
    /** The kinds of facility. @default FACILITY_KINDS */
    facilities?: readonly RecordKind[]
    /** The kinds of place. @default PLACE_KINDS */
    places?: readonly RecordKind[]
  }
  /**
   * The languages a name in its own script and a quote's original may be
   * marked in; with none, neither field is added.
   * @default none
   */
  languages?: readonly MarkedLanguageOption[]
  /** Each record collection's override, as the content plugin's `overrides`. */
  overrides?: {
    /** The biographies collection's override. */
    biographies?: RecordCollectionOverride
    /** The facilities collection's override. */
    facilities?: RecordCollectionOverride
    /** The places collection's override. */
    places?: RecordCollectionOverride
    /** The quotes collection's override. */
    quotes?: RecordCollectionOverride
    /** The timeline entries collection's override. */
    timelineEntries?: RecordCollectionOverride
  }
  /**
   * The slugs of the collections the plugin installs and uses.
   * @default the content plugin's, where it ran first
   */
  slugMap?: {
    /** The biographies collection's slug. */
    biographies?: string
    /** The facilities collection's slug. */
    facilities?: string
    /** The upload collection a portrait or a picture comes from. */
    media?: string
    /** The collection a record may link to, beside a URL. */
    pages?: string
    /** The places collection's slug. */
    places?: string
    /** The quotes collection's slug. */
    quotes?: string
    /** The timeline entries collection's slug. */
    timelineEntries?: string
  }
}

/** The options with every default applied, as the collections read them. */
export type EditorialRecordsConfig = {
  access: Required<RecordsAccess>
  biographyPath: false | string
  kinds: Required<NonNullable<EditorialRecordsOptions['kinds']>>
  languages: readonly MarkedLanguageOption[]
  overrides: NonNullable<EditorialRecordsOptions['overrides']>
  slugMap: Required<NonNullable<EditorialRecordsOptions['slugMap']>>
}

/**
 * Returns `biographyPath` resolved: `/people` unless said, no last slash.
 * Throws for a path that is empty or does not start with a slash.
 */
export const resolveBiographyPath = (
  path: EditorialRecordsOptions['biographyPath'],
): false | string => {
  if (path === false) return false
  const resolved = (path ?? '/people').replace(/\/+$/, '')
  if (!/^\/[^/]/.test(resolved)) {
    throw new Error(
      'editorialRecords: `biographyPath` is a path such as `/people`, or `false`.',
    )
  }
  return resolved
}

declare module 'payload' {
  interface RegisteredPlugins {
    '@pravahaone/payload-content/records': EditorialRecordsOptions
  }
}
