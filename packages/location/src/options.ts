import type {
  CollectionConfig,
  Config,
  Payload,
  PayloadRequest,
  SanitizedConfig,
} from 'payload'

import {
  CONTENT_SLUGS,
  type ContentSlugs,
} from '@pravahaone/payload-content/lib'
import type { NormalizeDataURL } from '@pravahaone/payload-fields/data-url'
import { defineOptionsStore, type Revalidate } from '@pravahaone/shared/payload'

/** A site's override, as Payload's ecommerce plugin takes one; the slug stays. */
export type CollectionOverride = (args: {
  defaultCollection: CollectionConfig
}) => CollectionConfig | Promise<CollectionConfig>

/** `defaultCollection` as the site's override returns it; a renamed one is refused. */
export const withOverride = async (
  defaultCollection: CollectionConfig,
  override: CollectionOverride | undefined,
): Promise<CollectionConfig> => {
  const collection = override
    ? await override({ defaultCollection })
    : defaultCollection
  if (collection.slug !== defaultCollection.slug) {
    throw new Error(
      `location: the override of "${defaultCollection.slug}" renames it "${collection.slug}"; other plugins name it by its slug.`,
    )
  }
  return collection
}

/**
 * A permission the site gives: may the request's person do this? Asked
 * with the person and the config alone and answered at once, so a site
 * passes the same function where Payload takes an `Access`.
 */
export type Permission = (args: {
  req: Pick<PayloadRequest, 'payload' | 'user'>
}) => boolean

/** Who manages the locations: required, as ecommerce's staff access is. */
export type LocationAccess = {
  /** Corrects a saved location's time zone, which moves the clock of every session there. */
  updateTimeZones: Permission
  /** Creates and changes what recurs at each location: its classes, its sessions, who leads them. */
  manageActivities: Permission
  /** Creates and changes the legal entities receipts and letters print. */
  manageLegalEntities: Permission
  /** Creates and changes locations: name, address, phones, entity, the main one. */
  manageLocations: Permission
}

/** Who renders a location's page at `/locations/<slug>`. */
export type LocationPagesMode = 'module' | 'tree'

/**
 * The plugin's options, set by the site and never read from the environment; the defaults ask nothing of a site.
 */
export type LocationOptions = {
  /** Who keeps the places; anyone reads them. */
  access: LocationAccess
  /**
   * The addresses: the country a location's address and a legal entity's
   * mailing address start in, whose postal code pattern holds where one names
   * none (`US` by default), and Google's lookup on a location's address with
   * the site's browser key; without a key, none.
   */
  address?: {
    defaultCountry?: string
    google?: { apiKey?: string; uspsCass?: boolean }
  }
  /** Collections given the optional `location` relationship, listed on the location's page where searchable. */
  collections?: readonly string[]
  /**
   * The keys a legal entity's signature is encrypted under, never
   * `PAYLOAD_SECRET`: random secrets, the first writing and every one
   * reading. Without one, saving a signature throws.
   */
  crypto?: { encryptionKeys?: readonly string[] }
  /** The plugin's collections as the site would have them, slug aside. */
  overrides?: {
    activities?: CollectionOverride
    legalEntities?: CollectionOverride
    locations?: CollectionOverride
  }
  /** The site's processing of a new signature image (metadata stripped), checked again after it. */
  signatures?: { normalize?: NormalizeDataURL }
  /**
   * `module` (the default) renders each active location's page and reserves
   * `/locations`; `tree` leaves them to the page tree under the hub and
   * reserves only the vCard, with no module page route.
   */
  pages?: LocationPagesMode
  /** How the site refreshes what it cached of a page that changed, by path and by tag; none purges nothing. */
  revalidate?: Revalidate
  /** The site's collections the plugin reads, each the content plugin's by default. */
  slugs?: {
    biographies?: string
    forms?: string
    /**
     * The upload collection of a location's hero image.
     * @default the content plugin's `media`
     */
    media?: string
    /**
     * The collection of the app's pages.
     * @default the content plugin's `pages`
     */
    pages?: string
  }
}

/** Every option with its default applied. */
export type ResolvedLocationOptions = {
  access: LocationAccess
  address: {
    defaultCountry: string
    google: { apiKey?: string; uspsCass: boolean }
  }
  collections: readonly string[]
  crypto: { encryptionKeys: readonly string[] }
  overrides: NonNullable<LocationOptions['overrides']>
  pages: LocationPagesMode
  revalidate: Revalidate | undefined
  signatures: { normalize?: NormalizeDataURL }
  slugs: { biographies: string; forms: string; media: string; pages: string }
}

/** The options as the plugin uses them: each with its default, a slug from the content plugin's map. */
export const resolveLocationOptions = (
  options: LocationOptions,
  content: ContentSlugs = CONTENT_SLUGS,
): ResolvedLocationOptions => ({
  access: options.access,
  address: {
    defaultCountry: options.address?.defaultCountry ?? 'US',
    google: {
      apiKey: options.address?.google?.apiKey,
      uspsCass: options.address?.google?.uspsCass ?? false,
    },
  },
  collections: options.collections ?? [],
  crypto: { encryptionKeys: options.crypto?.encryptionKeys ?? [] },
  overrides: options.overrides ?? {},
  pages: options.pages ?? 'module',
  revalidate: options.revalidate,
  signatures: { normalize: options.signatures?.normalize },
  slugs: {
    biographies: options.slugs?.biographies ?? content.biographies,
    forms: options.slugs?.forms ?? content.forms,
    media: options.slugs?.media ?? content.media,
    pages: options.slugs?.pages ?? content.pages,
  },
})

const KEY = 'pravaha.location'

/** The resolved options, kept on the config and never on a process global. */
export const locationOptionsStore = defineOptionsStore<ResolvedLocationOptions>(
  KEY,
  // Where the plugin is not installed, nobody keeps the places.
  () =>
    resolveLocationOptions({
      access: {
        updateTimeZones: () => false,
        manageActivities: () => false,
        manageLegalEntities: () => false,
        manageLocations: () => false,
      },
    }),
)

/** The plugin's options as it resolved them; the defaults where it has not run. */
export const locationOptions = locationOptionsStore.read

/** Returns the app's `pages` option: what renders `/locations/<slug>`. */
export const locationPagesMode = (
  source: Config | Payload | SanitizedConfig,
): LocationPagesMode => locationOptions(source).pages
