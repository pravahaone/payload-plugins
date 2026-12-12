import { definePlugin, type Access } from 'payload'
import { deepMergeSimple } from 'payload/shared'

import { payloadFields } from '@pravahaone/payload-fields'
import { withOverride } from '@pravahaone/shared/payload'

import { published } from '../access'
import { staffOnlyAuthorship } from '../authorship'
import { contentSlugsOf } from '../options'
import { CONTENT_SLUGS, type ContentSlugs } from '../slugs'
import { translations } from '../translations'
import {
  biographies,
  facilities,
  places,
  quotes,
  timelineEntries,
} from './collections'
import { FACILITY_KINDS, PLACE_KINDS } from './kinds'
import { MARKED_LANGUAGE_OPTIONS } from './languages'
import type { EditorialRecordsConfig, EditorialRecordsOptions } from './options'

/** The slug the plugin registers under; a plugin finds it in `plugins`. */
export const EDITORIAL_RECORDS_SLUG = '@pravahaone/payload-content/records'

/** What the records own and reach for, by their keys in the module's map. */
const RECORD_KEYS = [
  'biographies',
  'facilities',
  'media',
  'pages',
  'places',
  'quotes',
  'timelineEntries',
] as const

/** The records' slugs out of the module's map, each typed as the map has it. */
const recordSlugsOf = <Slugs extends ContentSlugs>(
  slugs: Slugs,
): Pick<Slugs, (typeof RECORD_KEYS)[number]> =>
  Object.fromEntries(RECORD_KEYS.map((key) => [key, slugs[key]])) as Pick<
    Slugs,
    (typeof RECORD_KEYS)[number]
  >

/** The default slugs of what the plugin owns and reaches for, the module's own. */
export const RECORD_SLUGS = recordSlugsOf(CONTENT_SLUGS)

/**
 * Anyone reads a published record, in the language the app falls back to
 * where the requested one has none yet (`published`); a draft is read by
 * whoever writes the records, and by nobody merely signed in.
 */
const readPublishedOrWriter =
  (write: Access): Access =>
  async (args) =>
    (await write(args)) === true ? true : published(args)

/**
 * Every option with its default applied, once. Who writes has no default:
 * Payload's, anyone signed in, is not one a site meant.
 */
export const sanitizeOptions = (
  options: EditorialRecordsOptions,
  slugs: ContentSlugs = CONTENT_SLUGS,
): EditorialRecordsConfig => {
  if (typeof options.access?.write !== 'function') {
    throw new Error(
      'editorialRecords: `access.write` is required, the rule for who writes the records.',
    )
  }
  return {
    access: {
      create: options.access.create ?? options.access.write,
      read: options.access.read ?? readPublishedOrWriter(options.access.write),
      write: options.access.write,
    },
    kinds: {
      facilities: options.kinds?.facilities ?? FACILITY_KINDS,
      places: options.kinds?.places ?? PLACE_KINDS,
    },
    languages: options.languages ?? MARKED_LANGUAGE_OPTIONS,
    overrides: options.overrides ?? {},
    slugs: { ...recordSlugsOf(slugs), ...options.slugs },
  }
}

/**
 * The editorial records: `biographies`, `places`,
 * `facilities`, `timeline-entries` and `quotes`, appended to the site's
 * collections with the site's access, and the panel's strings for them
 * merged into the site's translations.
 * It asks nothing else of the site: no environment, no other plugin, no
 * slug it was not given. Its slugs are the content
 * plugin's map where that plugin ran before it, and its own `slugs` over
 * them. A collection it reaches for (the upload collection, the pages a
 * record may send the reader to) is the site's, named by slug and never
 * touched.
 *
 * What the records are to a Pravaha site (deny-by-default access, what their
 * rules ask), the site registers for the module;
 * `content()` installs this plugin with the module's own access.
 */
export const editorialRecords = definePlugin<EditorialRecordsOptions>({
  slug: EDITORIAL_RECORDS_SLUG,
  plugin: async ({ config, options }) => {
    const resolved = sanitizeOptions(options, contentSlugsOf(config))
    const own = [
      await withOverride(
        'content',
        biographies(resolved),
        resolved.overrides.biographies,
      ),
      await withOverride(
        'content',
        places(resolved),
        resolved.overrides.places,
      ),
      await withOverride(
        'content',
        facilities(resolved),
        resolved.overrides.facilities,
      ),
      await withOverride(
        'content',
        timelineEntries(resolved),
        resolved.overrides.timelineEntries,
      ),
      await withOverride(
        'content',
        quotes(resolved),
        resolved.overrides.quotes,
      ),
    ]
    config.collections = [
      ...(config.collections ?? []),
      ...own.map((config) => staffOnlyAuthorship(config)),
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
