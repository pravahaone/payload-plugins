import type {
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  GlobalAfterChangeHook,
  GlobalBeforeChangeHook,
  Payload,
  PayloadRequest,
  TypeWithID,
} from 'payload'

import { sideEffectsDisabled } from '@pravahaone/shared/payload'

import { deriveSchema } from './derive'
import { resolveField } from './resolve'
import type { FieldSchema } from './schema'

/** A translatable document, as far as the sync stamps read it. */
type Translatable = TypeWithID & {
  _status?: unknown
  localeSyncedAt?: string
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

const defaultLocaleOf = (req: PayloadRequest): string | undefined =>
  req.payload.config.localization
    ? req.payload.config.localization.defaultLocale
    : undefined

/** Set by the job on a write that only fills empty fields. */
export const FILLING_CONTEXT = 'pravahaTranslateFilling'

/** Every text a value holds for the job, in order: what a change to the source is measured by. */
const textsOf = async (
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
 * Stamps `sourceUpdatedAt` on a default-locale save that changes a text
 * the job translates, and `localeSyncedAt` on a save in any other locale.
 * A save that changes no such text (a publish as it stands, a new date)
 * leaves the source's stamp, so no locale is flagged for nothing. A save to
 * another locale by a person, or the job's refresh, means that locale now
 * matches the source as of this moment, which is what clears a stale flag.
 * The job's fill of empty fields stamps only a locale that has never been
 * written: the rest of the locale is as old as it was. Drafts and autosaves
 * stamp too: a draft edit to the source is exactly what a reviewer wants
 * flagged.
 */
export const trackTranslationSync: CollectionBeforeChangeHook<Translatable> &
  GlobalBeforeChangeHook = async (args) => {
  const { context, data, originalDoc, req } = args
  if (req.locale && req.locale !== defaultLocaleOf(req)) {
    if (context[FILLING_CONTEXT] && originalDoc?.localeSyncedAt) return data
    return { ...data, localeSyncedAt: new Date().toISOString() }
  }

  if (originalDoc) {
    const entity = 'global' in args ? args.global : args.collection
    const schema = deriveSchema(entity.fields, req.payload.config)
    const keys = Object.keys(schema).filter((key) => key in data)
    const [before, after] = await Promise.all([
      textsOf(schema, originalDoc as Record<string, unknown>, keys),
      textsOf(schema, data as Record<string, unknown>, keys),
    ])
    if (JSON.stringify(before) === JSON.stringify(after)) return data
  }
  return { ...data, sourceUpdatedAt: new Date().toISOString() }
}

/**
 * Queues the translation job after a default-locale save. A save in any
 * other locale is a person writing that locale directly and is never
 * translated over. `requiresPublished` waits for a publish on collections
 * with drafts, because autosave would otherwise queue a billed call on
 * every keystroke.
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
      sideEffectsDisabled(context, 'disableAutoTranslate') ||
      locale !== defaultLocaleOf(req)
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
 * Queues the translation job after every default-locale save of a global,
 * a draft's included; the job itself sends only published text.
 */
export const queueAutoTranslateGlobal = ({
  global,
}: {
  global: string
}): GlobalAfterChangeHook => {
  return async ({ req }) => {
    const { payload, context, locale } = req
    if (
      sideEffectsDisabled(context, 'disableAutoTranslate') ||
      locale !== defaultLocaleOf(req)
    ) {
      return
    }

    payload.logger.info({ global }, 'queuing auto-translate')

    await queueTask(req, { kind: 'global', slug: global })
  }
}
