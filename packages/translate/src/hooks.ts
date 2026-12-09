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

/**
 * Stamps `sourceUpdatedAt` on a default-locale save and `localeSyncedAt` on
 * any other. Locale-driven, not author-driven: a save to another locale by
 * a person or by the job both mean that locale now matches the source as of
 * this moment, which is what lets the job's own writes clear a stale flag.
 * Drafts and autosaves stamp too: a timestamp costs nothing, and a draft
 * edit to the source is exactly what a reviewer wants flagged.
 */
export const trackTranslationSync: CollectionBeforeChangeHook<Translatable> &
  GlobalBeforeChangeHook = ({ data, req }) => {
  if (req.locale && req.locale !== defaultLocaleOf(req)) {
    return { ...data, localeSyncedAt: new Date().toISOString() }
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
