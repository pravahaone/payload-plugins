import { definePlugin, type Access } from 'payload'
import { deepMergeSimple } from 'payload/shared'

import { payloadFields } from '@pravahaone/payload-fields'
import { applyCollectionOverride } from '@pravahaone/shared/payload'

import { published } from '../access'
import { restrictAuthorshipToStaff } from '../authorship'
import { getContentSlugMap } from '../options'
import { CONTENT_SLUGS, type ContentSlugMap } from '../slugs'
import { translations } from '../translations'
import {
  createBiographiesCollection,
  createFacilitiesCollection,
  createPlacesCollection,
  createQuotesCollection,
  createTimelineEntriesCollection,
} from './collections'
import { FACILITY_KINDS, PLACE_KINDS } from './kinds'
import { MARKED_LANGUAGE_OPTIONS } from './languages'
import {
  resolveBiographyPath,
  type EditorialRecordsConfig,
  type EditorialRecordsOptions,
} from './options'

/** The slug the plugin registers under; a plugin finds it in `plugins`. */
export const EDITORIAL_RECORDS_SLUG = '@pravahaone/payload-content/records'

/** The keys of what the records install and use, in content's slug map. */
const RECORD_KEYS = [
  'biographies',
  'facilities',
  'media',
  'pages',
  'places',
  'quotes',
  'timelineEntries',
] as const

/** Returns the records' slugs from content's slug map, each typed as there. */
const getRecordSlugs = <Slugs extends ContentSlugMap>(
  slugs: Slugs,
): Pick<Slugs, (typeof RECORD_KEYS)[number]> =>
  Object.fromEntries(RECORD_KEYS.map((key) => [key, slugs[key]])) as Pick<
    Slugs,
    (typeof RECORD_KEYS)[number]
  >

/** The default slugs of what the records install and use. */
export const RECORD_SLUGS = getRecordSlugs(CONTENT_SLUGS)

/**
 * Returns the records' default read access: anyone reads a published
 * record, in the fallback locale where the requested one has none yet
 * (`published`); a draft is read only by whoever passes `write`.
 */
const createRecordsReadAccess =
  (write: Access): Access =>
  async (args) =>
    (await write(args)) === true ? true : published(args)

/**
 * Returns the options with every default applied. Throws without
 * `access.write`, which has no default: Payload's, anyone signed in, is
 * rarely what an app means.
 */
export const sanitizeOptions = (
  options: EditorialRecordsOptions,
  slugs: ContentSlugMap = CONTENT_SLUGS,
): EditorialRecordsConfig => {
  if (typeof options.access?.write !== 'function') {
    throw new Error(
      'editorialRecords: `access.write` is required, the rule for who writes the records.',
    )
  }
  return {
    access: {
      create: options.access.create ?? options.access.write,
      read:
        options.access.read ?? createRecordsReadAccess(options.access.write),
      write: options.access.write,
    },
    biographyPath: resolveBiographyPath(options.biographyPath),
    kinds: {
      facilities: options.kinds?.facilities ?? FACILITY_KINDS,
      places: options.kinds?.places ?? PLACE_KINDS,
    },
    languages: options.languages ?? MARKED_LANGUAGE_OPTIONS,
    overrides: options.overrides ?? {},
    slugMap: { ...getRecordSlugs(slugs), ...options.slugMap },
  }
}

/**
 * The editorial records plugin: `biographies`, `places`, `facilities`,
 * `timeline-entries` and `quotes`, added with the app's access, and the
 * panel's strings for them. Its slugs are the content plugin's where that
 * plugin ran before it, with its own `slugMap` over them. The collections
 * it uses (the uploads, the pages a record may link to) are the app's,
 * named by slug and never changed. `content()` installs it with the content
 * plugin's access.
 *
 * @example
 * ```ts
 * plugins: [editorialRecords({ access: { write: isStaff } })]
 * ```
 */
export const editorialRecords = definePlugin<EditorialRecordsOptions>({
  slug: EDITORIAL_RECORDS_SLUG,
  plugin: async ({ config, options }) => {
    const resolved = sanitizeOptions(options, getContentSlugMap(config))
    const own = [
      await applyCollectionOverride(
        'content',
        createBiographiesCollection(resolved),
        resolved.overrides.biographies,
      ),
      await applyCollectionOverride(
        'content',
        createPlacesCollection(resolved),
        resolved.overrides.places,
      ),
      await applyCollectionOverride(
        'content',
        createFacilitiesCollection(resolved),
        resolved.overrides.facilities,
      ),
      await applyCollectionOverride(
        'content',
        createTimelineEntriesCollection(resolved),
        resolved.overrides.timelineEntries,
      ),
      await applyCollectionOverride(
        'content',
        createQuotesCollection(resolved),
        resolved.overrides.quotes,
      ),
    ]
    config.collections = [
      ...(config.collections ?? []),
      ...own.map((config) => restrictAuthorshipToStaff(config)),
    ]
    // As Payload's plugins merge their strings: each language the app
    // enabled (none means `en`), English where one has none, the app's own
    // values winning.
    config.i18n = {
      ...config.i18n,
      translations: deepMergeSimple(
        Object.fromEntries(
          Object.keys(config.i18n?.supportedLanguages ?? { en: true }).map(
            (language) => [
              language,
              (
                translations[language as keyof typeof translations] ??
                translations.en
              ).translations,
            ],
          ),
        ),
        config.i18n?.translations ?? {},
      ),
    }
    payloadFields()(config)
    return config
  },
})
