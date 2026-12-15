import { definePlugin, type Config } from 'payload'

import { requireContentSlugMap } from '@pravahaone/payload-content/lib'
import { generatePreviewPath } from '@pravahaone/payload-content/preview'
import {
  addListableFilters,
  registerBlocks,
  registerListable,
  registerSearchable,
} from '@pravahaone/payload-content/registries'
import { payloadFields } from '@pravahaone/payload-fields'
import { SHORTEST_ENCRYPTION_KEY } from '@pravahaone/payload-fields/encrypted'
import { getSiteCountry } from '@pravahaone/shared'
import {
  mergeTranslations,
  PLUGIN_ORDER,
  assertPermissionsGiven,
  restrictAuthorshipToStaff,
  warnWithoutTransactions,
  applyCollectionOverride,
} from '@pravahaone/shared/payload'

import { locationHeaderBlock } from './blocks/location-header'
import { addLocationToFormRoutes } from './collections/add-location-to-form-routes'
import { createActivitiesCollection } from './collections/create-activities-collection'
import { createLegalEntitiesCollection } from './collections/create-legal-entities-collection'
import { createLocationsCollection } from './collections/create-locations-collection'
import {
  assertLandingSlugMatchesLocation,
  assertCanChangeLocationSlug,
} from './collections/landing-slug'
import { LOCATION_FILTER, locationField } from './fields/location-field'
import { buildLocationSitePath } from './lib/routes'
import {
  locationOptionsStore,
  resolveLocationOptions,
  type LocationOptions,
  type ResolvedLocationOptions,
} from './options'
import { LOCATION_PERMISSIONS } from './roles'
import { LOCATION_LISTABLE, LOCATION_SEARCHABLE } from './search'
import { LOCATIONS_SLUG } from './slugs'
import { translations } from './translations'

/** The plugin's slug, under which the app finds it in `plugins`. */
const LOCATION_PLUGIN_SLUG = '@pravahaone/payload-location'

declare module 'payload' {
  interface RegisteredPlugins {
    [LOCATION_PLUGIN_SLUG]: LocationOptions
  }
}

/**
 * Adds the places an organization operates from to a Payload app: the
 * `locations` collection, the `legal-entities` that locations belong to, the
 * `activities` that recur at each, the `location` relationship on the
 * collections in `collections`, and the location header block where the app
 * has pages. Where the content plugin is installed, it adds its entries to
 * that plugin's registries. It runs after the plugins whose collections it
 * extends (`PLUGIN_ORDER.onContent`).
 *
 * @example
 * ```ts
 * plugins: [
 *   ...content({ ... }),
 *   locationPlugin({
 *     access: {
 *       manageActivities: ({ req }) => req.user?.role === 'admin',
 *       manageLegalEntities: ({ req }) => req.user?.role === 'admin',
 *       manageLocations: ({ req }) => req.user?.role === 'admin',
 *       updateTimezones: () => false,
 *     },
 *     collections: ['pages', 'posts'],
 *     crypto: { encryptionKeys: [process.env.SIGNATURE_KEY!] },
 *   }),
 * ]
 * ```
 */
export const locationPlugin = definePlugin<LocationOptions>({
  slug: LOCATION_PLUGIN_SLUG,
  order: PLUGIN_ORDER.onContent,
  plugin: async ({ config: payloadConfig, options, plugins }) => {
    assertPermissionsGiven('location', LOCATION_PERMISSIONS, options.access)
    const resolved = resolveLocationOptions(
      options,
      requireContentSlugMap(payloadConfig, plugins, 'locationPlugin'),
      getSiteCountry({ config: payloadConfig }),
    )
    const { forms, pages } = resolved.slugMap
    locationOptionsStore.remember(payloadConfig, resolved)

    payloadConfig.collections = [
      ...(payloadConfig.collections ?? []),
      restrictAuthorshipToStaff(
        await applyCollectionOverride(
          'location',
          createLocationsCollection(resolved, payloadConfig),
          resolved.overrides.locations,
        ),
      ),
      restrictAuthorshipToStaff(
        await applyCollectionOverride(
          'location',
          createLegalEntitiesCollection(resolved),
          resolved.overrides.legalEntities,
        ),
      ),
      restrictAuthorshipToStaff(
        await applyCollectionOverride(
          'location',
          createActivitiesCollection(resolved, payloadConfig),
          resolved.overrides.activities,
        ),
      ),
    ]
    // The admin panel's strings for what the plugin installs, the fields'
    // (the hours field's among them) too, in the app's languages; the app's
    // own value for a key wins.
    mergeTranslations(payloadConfig, translations)
    payloadFields({ disabled: options.disabled })(payloadConfig)

    // Each collection in `collections` gets the `location` field, as
    // Payload's plugins add theirs: mapped to a copy that carries it.
    for (const name of resolved.collections) {
      if (!payloadConfig.collections?.some(({ slug }) => slug === name)) {
        throw new Error(
          `location: no collection with slug "${name}"; list the plugin that adds it before this one.`,
        )
      }
    }
    payloadConfig.collections = payloadConfig.collections?.map((collection) =>
      resolved.collections.includes(collection.slug)
        ? { ...collection, fields: [...collection.fields, locationField()] }
        : collection,
    )
    addLocationToFormRoutes(payloadConfig, forms)
    registerWithContent(payloadConfig, resolved)

    // A disabled plugin still adds its collections and fields, so the
    // database schema stays the same, as in Payload's plugin template.
    if (options.disabled) return payloadConfig

    const { onInit } = payloadConfig
    payloadConfig.onInit = async (payload) => {
      await onInit?.(payload)
      // Marking the main location locks a row, which needs a transaction.
      await warnWithoutTransactions(payload, 'location')
      const keys = resolved.crypto.encryptionKeys
      if (keys.length === 0) {
        payload.logger.warn(
          "location: no crypto.encryptionKeys, so saving a legal entity's signature throws rather than store plaintext.",
        )
      }
      if (keys.some((key) => key.length < SHORTEST_ENCRYPTION_KEY)) {
        payload.logger.warn(
          `location: a key in crypto.encryptionKeys is shorter than ${SHORTEST_ENCRYPTION_KEY} characters; generate one with: openssl rand -base64 32`,
        )
      }
    }
    const tree = resolved.pages === 'tree'
    // When `pages` is `'module'` the plugin renders the landing page, so the
    // admin panel previews a location there, through the content plugin's
    // preview route, where that plugin is installed.
    const previewed =
      !tree && payloadConfig.collections?.some(({ slug }) => slug === pages)
    const landing = tree && resolved.collections.includes(pages)
    payloadConfig.collections = payloadConfig.collections?.map((collection) =>
      previewed && collection.slug === LOCATIONS_SLUG
        ? {
            ...collection,
            // The app's own preview, from its override, wins, as in Payload.
            admin: {
              ...collection.admin,
              livePreview: {
                url: ({ data, locale, req }) =>
                  buildPreview({ data, locale: locale.code, req }),
                ...collection.admin?.livePreview,
              },
              preview:
                collection.admin?.preview ??
                ((data, { locale, req }) =>
                  buildPreview({ data, locale, req })),
            },
          }
        : landing && collection.slug === pages
          ? {
              ...collection,
              hooks: {
                ...collection.hooks,
                beforeValidate: [
                  ...(collection.hooks?.beforeValidate ?? []),
                  assertLandingSlugMatchesLocation,
                ],
              },
            }
          : landing && collection.slug === LOCATIONS_SLUG
            ? {
                ...collection,
                hooks: {
                  ...collection.hooks,
                  beforeChange: [
                    ...(collection.hooks?.beforeChange ?? []),
                    assertCanChangeLocationSlug(pages),
                  ],
                },
              }
            : collection,
    )
    return payloadConfig
  },
})

/**
 * Adds the plugin's entries to the content plugin's registries, which that
 * plugin completes where it is installed.
 */
const registerWithContent = (
  payloadConfig: Config,
  { collections, pages, slugMap: slugs }: ResolvedLocationOptions,
) => {
  // The header block goes into the page builder's `page` set, which exists
  // only where the content plugin is installed: a set nothing reads stops
  // start-up, and an app without pages has no use for the block.
  if (payloadConfig.collections?.some(({ slug }) => slug === slugs.pages)) {
    registerBlocks(payloadConfig, 'location', [
      { block: locationHeaderBlock, sets: ['page'] },
    ])
  }
  for (const slug of collections) {
    // A listing of the collection may be narrowed by location, and the
    // location's landing page lists what names it through the same
    // filter.
    addListableFilters(payloadConfig, slug, [LOCATION_FILTER])
  }
  // What recurs at each location, for a location's page to list.
  registerListable(payloadConfig, LOCATION_LISTABLE)
  // When `pages` is `'module'` the plugin renders the landing page, so the
  // app's search and sitemap cover it; otherwise it is a page.
  if (pages === 'module') registerSearchable(payloadConfig, LOCATION_SEARCHABLE)
}

/** Returns the preview URL of a location: its landing page, by its slug. */
const buildPreview = ({
  data,
  locale,
  req,
}: {
  data: Record<string, unknown>
  locale?: string
  req: Parameters<typeof generatePreviewPath>[0]['req']
}): string =>
  generatePreviewPath({
    collection: LOCATIONS_SLUG,
    locale,
    path: buildLocationSitePath(typeof data.slug === 'string' ? data.slug : ''),
    req,
  })
