import type { Access, CollectionConfig } from 'payload'

import type { ContentTranslationKeys } from '../translations'
import type { MarkedLanguageOption } from './languages'

/** A kind of place or of facility: a stored value, a label and the Lucide icon it is shown with. */
export type RecordKind = {
  /** A Lucide icon name, as `DynamicIcon` takes it: `landmark`, `building-2`. */
  icon: string
  /** The panel's label: a key in the `content` namespace, or a plain string for a site's own kind. */
  label: ContentTranslationKeys | (string & {})
  /** What is stored; letters, digits and hyphens. */
  value: string
}

/** A site's override, as Payload's ecommerce plugin takes one; the slug stays. */
export type RecordCollectionOverride = (args: {
  defaultCollection: CollectionConfig
}) => CollectionConfig | Promise<CollectionConfig>

/** `defaultCollection` as the site's override returns it; a renamed one is refused. */
export const withOverride = async (
  defaultCollection: CollectionConfig,
  override: RecordCollectionOverride | undefined,
): Promise<CollectionConfig> => {
  const collection = override
    ? await override({ defaultCollection })
    : defaultCollection
  if (collection.slug !== defaultCollection.slug) {
    throw new Error(
      `content: the override of "${defaultCollection.slug}" renames it "${collection.slug}"; other plugins name it by its slug.`,
    )
  }
  return collection
}

type RecordsAccess = {
  /** Creating, where it asks other than `write`: Payload asks it with the record to be and no id. */
  create?: Access
  /** Reading: by default a published record is anyone's and a draft is a signed-in user's. */
  read?: Access
  /** Creating, changing and removing: the site's staff permission, required. */
  write: Access
}

/** The editorial records: `biographies`, `places`, `facilities`, `timeline-entries` and `quotes`. What the plugin assumes of its site is an option here with a default. */
export type EditorialRecordsOptions = {
  /** Who may read and write: the site's, reading defaulting to the published for anyone. */
  access: RecordsAccess
  /**
   * The kinds the panel offers, in place of the plugin's own: spread
   * `PLACE_KINDS` or `FACILITY_KINDS` to add to them. A stored value no
   * longer listed has to be migrated first.
   */
  kinds?: {
    facilities?: readonly RecordKind[]
    places?: readonly RecordKind[]
  }
  /** What a name in its own script and a quote's original may be marked in; none adds neither field. */
  languages?: readonly MarkedLanguageOption[]
  overrides?: {
    biographies?: RecordCollectionOverride
    facilities?: RecordCollectionOverride
    places?: RecordCollectionOverride
    quotes?: RecordCollectionOverride
    timelineEntries?: RecordCollectionOverride
  }
  /** The collections the plugin owns and the ones it reaches for, by slug. */
  slugs?: {
    biographies?: string
    facilities?: string
    /** The upload collection a portrait or a picture comes from. */
    media?: string
    /** The collection a record may send the reader to, beside an outside URL. */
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
  kinds: Required<NonNullable<EditorialRecordsOptions['kinds']>>
  languages: readonly MarkedLanguageOption[]
  overrides: NonNullable<EditorialRecordsOptions['overrides']>
  slugs: Required<NonNullable<EditorialRecordsOptions['slugs']>>
}

declare module 'payload' {
  interface RegisteredPlugins {
    '@pravahaone/payload-content/records': EditorialRecordsOptions
  }
}
