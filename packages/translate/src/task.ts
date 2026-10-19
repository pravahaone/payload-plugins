import type {
  CollectionSlug,
  GlobalSlug,
  TaskConfig,
  TypedLocale,
} from 'payload'

import { translateBatched } from './batch'
import { deriveSchema } from './derive'
import { keepsDrafts } from './drafts'
import { TRANSLATE_CONTENT_TASK } from './hooks'
import type { TranslationProvider } from './provider/types'
import { resolveField } from './resolve'

/** The site's locale union once types are generated; a string here. */
type Locale = NonNullable<TypedLocale>

type Input = {
  /** `collection` or `global`. */
  kind: string
  slug: string
  /** Collections only; globals are addressed by slug alone. */
  id?: string
  /** One locale only, where an editor asked for it; every other locale otherwise. */
  locale?: null | string
  /** `refresh` translates every leaf anew, as a draft where there are drafts; `fill` (the default) only the empty ones. */
  mode?: null | string
}

type Output = {
  translatedLocales: string[]
}

/**
 * The job: for every locale other than the default, walk the document
 * against the leaves its field config localizes and translate those that
 * are present in the source and still empty in that locale, every text of
 * one locale in one request to the provider. It never
 * overwrites a human edit or an earlier machine translation, so re-running
 * it is a no-op for anything already filled.
 *
 * The one exception is an editor's: `mode: 'refresh'` for one `locale`
 * translates every leaf the source has, over what is there, and writes it
 * as a draft where the document has drafts, for the editor to compare with
 * what is published and publish; where it has none the write is live, and
 * the action that asks for it says so first.
 */
export const autoTranslateContentTask = ({
  provider,
}: {
  provider: TranslationProvider | undefined
}): TaskConfig<{ input: Input; output: Output }> => ({
  slug: TRANSLATE_CONTENT_TASK,
  inputSchema: [
    { name: 'kind', type: 'text', required: true },
    { name: 'slug', type: 'text', required: true },
    { name: 'id', type: 'text' },
    { name: 'locale', type: 'text' },
    { name: 'mode', type: 'text' },
  ],
  outputSchema: [{ name: 'translatedLocales', type: 'text', hasMany: true }],
  retries: 2,
  handler: async ({ input, req }) => {
    const { kind, slug, id } = input
    const mode = input.mode === 'refresh' ? 'refresh' : 'fill'
    // The leaves, from the config as sanitized: the document's own fields
    // and the rich-text adapters they were given.
    const entity =
      kind === 'global'
        ? req.payload.globals.config.find((global) => global.slug === slug)
        : req.payload.collections[slug as CollectionSlug]?.config
    const fields = entity?.fields
    // A refresh arrives as a draft where the document keeps drafts.
    const asDraft = mode === 'refresh' && keepsDrafts(entity)
    const schema = fields && deriveSchema(fields, req.payload.config)
    const localization = req.payload.config.localization

    // No provider: nothing queues a job, and one queued before the
    // provider was removed has nobody to call.
    if (
      !provider ||
      !schema ||
      !localization ||
      (kind === 'collection' && !id)
    ) {
      return { output: { translatedLocales: [] } }
    }

    // `TypedLocale` is the app's generated locale union; the package only
    // knows the codes are strings, and the config is the source of both.
    const defaultLocale = localization.defaultLocale as Locale
    const locales = localization.localeCodes as Locale[]

    // Reads and writes start from the latest version, as Payload's update
    // does, so a pending draft is translated into that draft. With
    // `fallback: false` an empty locale reads as empty, not as the default
    // locale's value; without it every locale looks translated already.
    const read = async (locale: Locale, fallback: boolean) =>
      (kind === 'global'
        ? await req.payload.findGlobal({
            slug: slug as GlobalSlug,
            locale,
            ...(fallback ? {} : { fallbackLocale: false as const }),
            depth: 0,
            draft: true,
            overrideAccess: true,
          })
        : await req.payload.findByID({
            collection: slug as CollectionSlug,
            id: id as string,
            locale,
            ...(fallback ? {} : { fallbackLocale: false as const }),
            depth: 0,
            draft: true,
            overrideAccess: true,
          })) as unknown as Record<string, unknown>

    const source = await read(defaultLocale, true)
    // A live write over a pending draft would publish the draft's other
    // fields and unpublish the document.
    const draft = asDraft || source._status === 'draft'

    const writeUpdate = (locale: Locale, data: Record<string, unknown>) =>
      kind === 'global'
        ? req.payload.updateGlobal({
            slug: slug as GlobalSlug,
            locale,
            data,
            context: { disableAutoTranslate: true },
            depth: 0,
            draft,
            overrideAccess: true,
          })
        : req.payload.update({
            collection: slug as CollectionSlug,
            id: id as string,
            locale,
            data,
            context: { disableAutoTranslate: true },
            depth: 0,
            draft,
            overrideAccess: true,
          })

    const translatedLocales: string[] = []

    for (const locale of locales) {
      if (locale === defaultLocale) continue
      if (input.locale && locale !== input.locale) continue

      const existing = await read(locale, false)
      // Every text the locale needs, asked of the provider at once.
      const data = await translateBatched(
        async (translate) => {
          const changed: Record<string, unknown> = {}
          for (const [field, fieldSchema] of Object.entries(schema)) {
            const result = await resolveField(
              fieldSchema,
              source[field],
              existing[field],
              translate,
              mode,
            )
            if (result.changed) changed[field] = result.value
          }
          return changed
        },
        (texts) => provider.translate(texts, defaultLocale, locale),
      )

      if (Object.keys(data).length > 0) {
        await writeUpdate(locale, data)
        translatedLocales.push(locale)
      }
    }

    return { output: { translatedLocales } }
  },
})
