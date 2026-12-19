import type {
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  GlobalAfterChangeHook,
  GlobalBeforeChangeHook,
  Payload,
  PayloadRequest,
  TypeWithID,
} from 'payload'

import {
  getDefaultLocale,
  getSourceLocale,
  hasSideEffectsDisabled,
  isSiteLocale,
} from '@pravahaone/shared/payload'

import { buildTranslationSchema } from './derive'
import { resolveField } from './resolve-field'
import type { FieldSchema } from './schema'

/** A translatable document, as far as the sync stamps read it. */
type Translatable = TypeWithID & {
  _status?: unknown
  localeUpdatedAt?: string
  sourceLocale?: null | string
  sourceUpdatedAt?: string
}

export const TRANSLATE_CONTENT_TASK = 'translateContent'

type QueueArgs = Parameters<Payload['jobs']['queue']>[0]

/**
 * Queues the `translateContent` job on the request's transaction, so a save
 * that rolls back queues nothing. `queue()` is typed against the app's
 * generated job list, which this package cannot see; the plugin registers
 * the task itself, so the slug is cast.
 */
export const queueTask = (
  req: PayloadRequest,
  input: {
    kind: 'collection' | 'global'
    slug: string
    id?: string
    locale?: string
    mode?: 'refresh'
  },
) =>
  req.payload.jobs.queue({
    input,
    overrideAccess: true,
    req,
    task: TRANSLATE_CONTENT_TASK,
  } as unknown as QueueArgs)

/**
 * Set by the job on a write that only fills empty fields of a locale
 * written before. The job reads that from the locale itself: a global's
 * `originalDoc` falls back to the default locale's date.
 */
export const FILLING_CONTEXT = 'pravahaTranslateFilling'

/**
 * Returns every text the job would translate in `keys` of a document, in
 * order: what a change to the source is measured by.
 */
const getTexts = async (
  schema: Record<string, FieldSchema>,
  doc: Record<string, unknown>,
  keys: readonly string[],
): Promise<string[]> => {
  const texts: string[] = []
  const collect = (text: string) => {
    texts.push(text)
    return Promise.resolve(text)
  }
  for (const key of keys) {
    const field = schema[key]
    if (field) await resolveField(field, doc[key], doc[key], collect, 'refresh')
  }
  return texts
}

/**
 * Sets `sourceLocale` once, and stamps `sourceUpdatedAt` on a save in that
 * locale that changes a text the job translates, and `localeUpdatedAt` on a
 * save in any other locale. A save that changes no such text (a publish as
 * it stands, a new date) leaves the source's stamp, so no locale is flagged
 * for nothing. A person's save in a locale, or a refresh, clears its stale
 * flag; the job's fill of empty fields stamps only a locale never written
 * before. Drafts and autosaves stamp too. The source locale itself keeps no
 * `localeUpdatedAt`.
 *
 * A new document in a collection takes the locale of the save that creates
 * it, unless that save names one. A document saved before it had a
 * `sourceLocale`, and a global, take the default locale. A save never
 * changes one the document already has.
 */
export const setTranslationTimestamps: CollectionBeforeChangeHook<Translatable> &
  GlobalBeforeChangeHook = async (args) => {
  const { context, originalDoc, req } = args
  const creating = 'operation' in args && args.operation === 'create'
  // What the document already keeps, else what the save names (a copy
  // keeps its original's), else the locale a new document is written in.
  const sourceLocale =
    originalDoc?.sourceLocale ||
    (isSiteLocale(req.payload, args.data.sourceLocale)
      ? args.data.sourceLocale
      : creating && isSiteLocale(req.payload, req.locale)
        ? req.locale
        : getDefaultLocale(req.payload))
  if (
    req.locale &&
    req.locale !== getSourceLocale(req.payload, { sourceLocale })
  ) {
    const data = { ...args.data, sourceLocale }
    if (context[FILLING_CONTEXT]) return data
    return { ...data, localeUpdatedAt: new Date().toISOString() }
  }
  // A global's data comes with the default locale's date where the source
  // has none of its own; the source is the one locale that keeps none.
  const data = { ...args.data, localeUpdatedAt: null, sourceLocale }

  if (originalDoc) {
    const entity = 'global' in args ? args.global : args.collection
    const schema = buildTranslationSchema(entity.fields, req.payload.config)
    const keys = Object.keys(schema).filter((key) => key in data)
    const [before, after] = await Promise.all([
      getTexts(schema, originalDoc as Record<string, unknown>, keys),
      getTexts(schema, data as Record<string, unknown>, keys),
    ])
    if (JSON.stringify(before) === JSON.stringify(after)) return data
  }
  return { ...data, sourceUpdatedAt: new Date().toISOString() }
}

/**
 * Queues the translation job after a save in the document's source locale.
 * A save in any other locale is a person writing that locale directly and
 * is never translated over. `requiresPublished` waits for a publish on
 * collections with drafts, because autosave would otherwise queue a billed
 * call on every keystroke.
 */
export const queueAutoTranslate = ({
  collection,
  requiresPublished = false,
}: {
  collection: string
  requiresPublished?: boolean
}): CollectionAfterChangeHook<Translatable> => {
  return async ({ doc, req }) => {
    const { payload, context, locale } = req
    if (
      hasSideEffectsDisabled(context, 'disableAutoTranslate') ||
      locale !== getSourceLocale(req.payload, doc)
    ) {
      return doc
    }
    if (requiresPublished && doc._status !== 'published') {
      return doc
    }

    payload.logger.info({ collection, id: doc.id }, 'queuing auto-translate')

    await queueTask(req, {
      kind: 'collection',
      slug: collection,
      id: String(doc.id),
    })

    return doc
  }
}

/**
 * Queues the translation job after every save of a global in its source
 * locale, a draft's included; the job itself sends only published text.
 */
export const queueAutoTranslateGlobal = ({
  global,
}: {
  global: string
}): GlobalAfterChangeHook => {
  return async ({ doc, req }) => {
    const { payload, context, locale } = req
    if (
      hasSideEffectsDisabled(context, 'disableAutoTranslate') ||
      locale !== getSourceLocale(req.payload, doc)
    ) {
      return
    }

    payload.logger.info({ global }, 'queuing auto-translate')

    await queueTask(req, { kind: 'global', slug: global })
  }
}
