import type { Config, Payload, PayloadRequest, SanitizedConfig } from 'payload'

import {
  CONTENT_SLUGS,
  type ContentSlugMap,
} from '@pravahaone/payload-content/lib'
import type { AddressComponent } from '@pravahaone/payload-fields/address'
import type { NormalizeDataURL } from '@pravahaone/payload-fields/data-url'
import {
  defineOptionsStore,
  type Revalidate,
  type CollectionOverride,
} from '@pravahaone/shared/payload'

export type { CollectionOverride } from '@pravahaone/shared/payload'

/**
 * A permission the app gives: a function that answers whether the request's
 * person may do something. It is called with the person and the config
 * alone and answers at once, so the app can pass the same function where
 * Payload takes an `Access`.
 */
export type Permission = (args: {
  req: Pick<PayloadRequest, 'payload' | 'user'>
}) => boolean

/** The permissions for managing locations, legal entities and activities. */
export type LocationAccess = {
  /**
   * Whether the person may change a saved location's time zone, which moves
   * the time of everything scheduled there.
   */
  updateTimezones: Permission
  /** Whether the person may create, change and delete activities. */
  manageActivities: Permission
  /**
   * Whether the person may create, change and delete legal entities, and read
   * their signatures.
   */
  manageLegalEntities: Permission
  /**
   * Whether the person may create, change and delete locations, and read an
   * inactive location and a location's `email`.
   */
  manageLocations: Permission
}

/**
 * What renders a location's page at `/locations/<slug>`: `'module'`, the
 * plugin, or `'tree'`, an editor's page in the page tree.
 */
export type LocationPagesMode = 'module' | 'tree'

/**
 * The location plugin's options, set in the app's config; none is read from
 * the environment.
 */
export type LocationOptions = {
  /**
   * The permissions for staff work. Anyone reads the active locations, the
   * legal entities but their signatures, and the activities.
   */
  access: LocationAccess
  /**
   * How a location's address and a legal entity's mailing address are
   * entered.
   */
  address?: {
    /**
     * The app's own check below a location's address, in place of Google's,
     * which records a verdict.
     */
    check?: AddressComponent
    /**
     * The country, as an ISO code, that a location's address and a legal
     * entity's mailing address start in, whose postal code pattern holds
     * where an address names none, and that a location's phone number is
     * read in when it names none.
     * @default the app's country (`admin.custom.country`), else `'US'`
     */
    defaultCountry?: string
    /** Google's place search and Address Validation on a location's address. */
    google?: {
      /** The browser API key; without it, neither shows. */
      apiKey?: string
      /**
       * Whether Address Validation also runs USPS CASS on a US or Puerto Rico
       * address.
       * @default false
       */
      uspsCass?: boolean
    }
    /**
     * The app's own search above a location's address, in place of Google's,
     * which fills its parts.
     */
    search?: AddressComponent
  }
  /**
   * The slugs of the app's collections that get the optional `location`
   * relationship. Each must already be in the config.
   * @default []
   */
  collections?: readonly string[]
  /** How a legal entity's signature is encrypted. */
  crypto?: {
    /**
     * The keys a signature is encrypted with: random secrets, never
     * `PAYLOAD_SECRET`. The first encrypts and every one decrypts. Without
     * one, saving a signature throws.
     * @default []
     */
    encryptionKeys?: readonly string[]
  }
  /**
   * Whether the plugin adds its collections and fields but none of its
   * start-up warnings, live preview or rule between a location's slug and
   * its landing page, so the database schema stays the same. Its own
   * collections keep their hooks.
   * @default false
   */
  disabled?: boolean
  /** Changes to the plugin's collections; the slug stays. */
  overrides?: {
    /** Changes to the `activities` collection. */
    activities?: CollectionOverride
    /** Changes to the `legal-entities` collection. */
    legalEntities?: CollectionOverride
    /** Changes to the `locations` collection. */
    locations?: CollectionOverride
  }
  /** How a new signature image is processed. */
  signatures?: {
    /**
     * The app's processing of a new signature image, such as stripping its
     * metadata; the result is checked again.
     */
    normalize?: NormalizeDataURL
  }
  /**
   * What renders a location's page. `'module'`: the plugin renders each
   * active location's page and reserves `/locations/*`. `'tree'`: an
   * editor's page under the `/locations` page does, and the plugin reserves
   * only each location's vCard path.
   * @default 'module'
   */
  pages?: LocationPagesMode
  /**
   * How the app clears its cache of a changed location's pages, by path and
   * by tag. Without it, nothing is cleared.
   */
  revalidate?: Revalidate
  /** The slugs of the app's collections the plugin reads. */
  slugMap?: {
    /**
     * The collection an activity's leaders come from.
     * @default the content plugin's `biographies`
     */
    biographies?: string
    /**
     * The collection whose form routes may name a location.
     * @default the content plugin's `forms`
     */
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
    check?: AddressComponent
    defaultCountry: string
    google: { apiKey?: string; uspsCass: boolean }
    search?: AddressComponent
  }
  collections: readonly string[]
  crypto: { encryptionKeys: readonly string[] }
  overrides: NonNullable<LocationOptions['overrides']>
  pages: LocationPagesMode
  revalidate: Revalidate | undefined
  signatures: { normalize?: NormalizeDataURL }
  slugMap: { biographies: string; forms: string; media: string; pages: string }
}

/**
 * Returns the options as the plugin uses them: each with its default, a slug
 * from the content plugin's map, and the app's country (`siteCountry`) where
 * `address.defaultCountry` is not given.
 */
export const resolveLocationOptions = (
  options: LocationOptions,
  content: ContentSlugMap = CONTENT_SLUGS,
  siteCountry?: string,
): ResolvedLocationOptions => ({
  access: options.access,
  address: {
    check: options.address?.check,
    defaultCountry: options.address?.defaultCountry ?? siteCountry ?? 'US',
    google: {
      apiKey: options.address?.google?.apiKey,
      uspsCass: options.address?.google?.uspsCass ?? false,
    },
    search: options.address?.search,
  },
  collections: options.collections ?? [],
  crypto: { encryptionKeys: options.crypto?.encryptionKeys ?? [] },
  overrides: options.overrides ?? {},
  pages: options.pages ?? 'module',
  revalidate: options.revalidate,
  signatures: { normalize: options.signatures?.normalize },
  slugMap: {
    biographies: options.slugMap?.biographies ?? content.biographies,
    forms: options.slugMap?.forms ?? content.forms,
    media: options.slugMap?.media ?? content.media,
    pages: options.slugMap?.pages ?? content.pages,
  },
})

const KEY = 'pravaha.location'

/** The resolved options, kept on the config and never on a process global. */
export const locationOptionsStore = defineOptionsStore<ResolvedLocationOptions>(
  KEY,
  // Without the plugin installed, every permission answers no.
  () =>
    resolveLocationOptions({
      access: {
        updateTimezones: () => false,
        manageActivities: () => false,
        manageLegalEntities: () => false,
        manageLocations: () => false,
      },
    }),
)

/**
 * Returns the plugin's resolved options, or the defaults where it has not
 * run.
 */
export const getLocationOptions = locationOptionsStore.read

/** Returns the app's `pages` option: what renders `/locations/<slug>`. */
export const getLocationPagesMode = (
  source: Config | Payload | SanitizedConfig,
): LocationPagesMode => getLocationOptions(source).pages
