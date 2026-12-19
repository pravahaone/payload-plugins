import {
  isolateObjectProperty,
  type CollectionSlug,
  type GlobalSlug,
  type TaskConfig,
  type TypedLocale,
} from 'payload'

import {
  getSourceLocale,
  lockRow,
  withTransaction,
} from '@pravahaone/shared/payload'

import { translateBatched } from './batch'
import { buildTranslationSchema } from './derive'
import { hasDrafts } from './has-drafts'
import { FILLING_CONTEXT, TRANSLATE_CONTENT_TASK } from './hooks'
import type { TranslationProvider } from './provider/types'
import { resolveField, type Translate } from './resolve-field'

/** The app's locale union once types are generated; a string here. */
type Locale = NonNullable<TypedLocale>

type Input = {
  /** `collection` or `global`. */
  kind: string
  slug: string
  /** Collections only; globals are addressed by slug alone. */
  id?: string
  /** The one locale an editor asked for; every other locale where none. */
  locale?: null | string
  /**
   * `'refresh'` translates every leaf anew, as a draft where there are
   * drafts; `'fill'`, the default, only the empty ones.
   */
  mode?: null | string
}

type Output = {
  translatedLocales: string[]
}

/**
 * Builds the `translateContent` task. For each locale other than the
 * document's source locale, it translates the localized fields the
 * published source has and the locale lacks, every text of one locale in
 * one request to the provider, and never overwrites a value a person or an
 * earlier run wrote. Only published text is sent.
 *
 * Where the document keeps drafts, a fill publishes the locale it fills,
 * so a later publish of the default locale alone keeps it; a locale with a
 * draft of its own is filled in that draft instead.
 *
 * With `mode: 'refresh'` for one `locale`, which an editor asks for, it
 * translates every field the source has over what is there, as a draft
 * where the document keeps drafts and live where it does not.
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
  // One job a document at a time, across instances: two would pay for the
  // same texts and write over each other.
  concurrency: {
    key: ({ input }) =>
      `translate:${input.kind}:${input.slug}:${input.id ?? ''}`,
  },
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
    const schema = fields && buildTranslationSchema(fields, req.payload.config)
    const localization = req.payload.config.localization
    const nothing = { output: { translatedLocales: [] } }

    // No provider: nothing queues a job, and one queued before the
    // provider was removed, or the plugin disabled, has nobody to call.
    if (
      !provider ||
      !schema ||
      !localization ||
      (kind === 'collection' && !id)
    ) {
      return nothing
    }

    // `TypedLocale` is the app's generated locale union; the package only
    // knows the codes are strings, and the config is the source of both.
    const defaultLocale = localization.defaultLocale as Locale
    const locales = localization.localeCodes as Locale[]

    // The latest version, as Payload's update starts from it, or what is
    // published with `draft: false`. With `fallback: false` an empty locale
    // reads as empty, not as the default locale's value; without it every
    // locale looks translated already.
    const getStoredDocument = async (
      locale: Locale,
      fallback: boolean,
      draft = true,
    ) =>
      (kind === 'global'
        ? await req.payload.findGlobal({
            slug: slug as GlobalSlug,
            locale,
            ...(fallback ? {} : { fallbackLocale: false as const }),
            depth: 0,
            draft,
            overrideAccess: true,
            req: isolateObjectProperty(req, ['fallbackLocale', 'locale']),
          })
        : await req.payload.findByID({
            collection: slug as CollectionSlug,
            id: id as string,
            locale,
            ...(fallback ? {} : { fallbackLocale: false as const }),
            depth: 0,
            draft,
            overrideAccess: true,
            req: isolateObjectProperty(req, ['fallbackLocale', 'locale']),
          })) as unknown as Record<string, unknown>

    // The document says which locale it was written in, and every locale's
    // read holds that; the default locale's read is the source where the
    // two are the same.
    const first = await getStoredDocument(defaultLocale, true, mode === 'fill')
    const sourceLocale = getSourceLocale(req.payload, first) as Locale
    // Only published text is sent. A document whose latest version in the
    // source locale is a draft waits: its next publish queues the job again.
    // A refresh is asked once, so it reads what is published instead.
    const source =
      sourceLocale === defaultLocale
        ? first
        : await getStoredDocument(sourceLocale, true, mode === 'fill')
    if (source._status !== undefined && source._status !== 'published') {
      return nothing
    }

    const writeUpdate = (
      locale: Locale,
      data: Record<string, unknown>,
      draft: boolean,
      written: boolean,
    ) => {
      const context = {
        disableAutoTranslate: true,
        ...(mode === 'fill' && written ? { [FILLING_CONTEXT]: true } : {}),
      }
      return kind === 'global'
        ? req.payload.updateGlobal({
            slug: slug as GlobalSlug,
            locale,
            data,
            context,
            depth: 0,
            draft,
            overrideAccess: true,
            req: isolateObjectProperty(req, [
              'context',
              'fallbackLocale',
              'locale',
            ]),
          })
        : req.payload.update({
            collection: slug as CollectionSlug,
            id: id as string,
            locale,
            data,
            context,
            depth: 0,
            draft,
            overrideAccess: true,
            req: isolateObjectProperty(req, [
              'context',
              'fallbackLocale',
              'locale',
            ]),
          })
    }

    // Whether a locale's newest version is a draft someone wrote: one over
    // a published locale, or one in a locale written before. Payload keeps
    // status per locale and starts an update from the newest version, so
    // publishing the fill would publish that draft too. A locale never
    // written has nothing to keep back.
    const hasOwnDraft = async (
      locale: Locale,
      existing: Record<string, unknown>,
    ) =>
      existing._status === 'draft' &&
      (Boolean(existing.localeUpdatedAt) ||
        (await getStoredDocument(locale, false, false))._status === 'published')

    // What one locale needs, from what it holds now: the full value of
    // each field with something to fill.
    const changesFor =
      (existing: Record<string, unknown>) => async (translate: Translate) => {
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
      }

    const translatedLocales: string[] = []
    // A locale the provider refuses keeps no other from its fill; the job
    // still fails after the others, so it is retried.
    let refused: Error | undefined

    for (const locale of locales) {
      if (locale === sourceLocale) continue
      if (input.locale && locale !== input.locale) continue

      try {
        const known = new Map<string, string>()
        const ask = (texts: string[]) =>
          provider.translate(texts, sourceLocale, locale)
        // Every text the locale needs, asked of the provider at once, with
        // no row held while it answers.
        await translateBatched(
          changesFor(await getStoredDocument(locale, false)),
          ask,
          known,
        )
        // Then the locale read again with the document's row held, so a
        // block added or a translation saved meanwhile is kept, and written.
        // Only a text added in that moment is asked for here.
        const wrote = await withTransaction(req, async () => {
          if (kind === 'collection') {
            await lockRow(req, {
              collection: slug as CollectionSlug,
              id: id as string,
            })
          }
          const existing = await getStoredDocument(locale, false)
          const data = await translateBatched(changesFor(existing), ask, known)
          if (Object.keys(data).length === 0) return false
          const draft =
            mode === 'refresh'
              ? hasDrafts(entity)
              : await hasOwnDraft(locale, existing)
          // A fill publishes its locale: Payload drops a locale that is not
          // published from the document when the default one is published.
          await writeUpdate(
            locale,
            draft || !hasDrafts(entity)
              ? data
              : { ...data, _status: 'published' },
            draft,
            Boolean(existing.localeUpdatedAt),
          )
          return true
        })
        if (wrote) translatedLocales.push(locale)
      } catch (error) {
        refused ??= error instanceof Error ? error : new Error(String(error))
      }
    }
    if (refused !== undefined) throw refused

    return { output: { translatedLocales } }
  },
})
