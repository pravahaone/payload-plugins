import type {
  Access,
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  Config,
  Field,
  TypeWithID,
  Where,
} from 'payload'

import {
  sideEffectsDisabled,
  throwOnBulkErrors,
} from '@pravahaone/shared/payload'

import {
  createIssue,
  subscribableTagsOf,
  titleOf,
} from '../issues/create-issue'
import { MAIL_READ } from '../issues/recipients'
import type { ResolvedSubscriptionOptions } from '../options'
import { tr } from '../translations/labels'

/** A document a newsletter is sent from, as far as the send reads it. */
type Source = TypeWithID & {
  _status?: unknown
  newsletter?: unknown
  tags?: unknown
}

/** The values of a listed document's `visibility`: where it appears. */
export const VISIBILITIES = [
  { label: tr('subscription:sources.visibilityBoth'), value: 'both' },
  { label: tr('subscription:sources.visibilityWeb'), value: 'web' },
  { label: tr('subscription:sources.visibilityEmail'), value: 'email' },
] as const

/**
 * The `newsletter` group the plugin adds to a listed collection: whether
 * publishing mails, where the document appears, and when it was first
 * published, which makes the send happen once: later edits change the page
 * and no inbox. Nothing is written back to the document after a send, since
 * a write to a versioned document would publish its draft.
 */
const newsletterGroup: Field = {
  name: 'newsletter',
  type: 'group',
  admin: { position: 'sidebar' },
  fields: [
    {
      name: 'sendOnPublish',
      type: 'checkbox',
      defaultValue: true,
      label: tr('subscription:sources.sendOnPublish'),
      admin: {
        description: tr('subscription:sources.sendOnPublishDescription'),
      },
    },
    {
      name: 'visibility',
      type: 'select',
      defaultValue: 'both',
      options: [...VISIBILITIES],
      admin: {
        description: tr('subscription:sources.visibilityDescription'),
      },
    },
    {
      name: 'firstPublishedAt',
      type: 'date',
      admin: {
        date: { pickerAppearance: 'dayAndTime' },
        description: tr('subscription:sources.firstPublishedAtDescription'),
        readOnly: true,
      },
    },
    {
      name: 'status',
      type: 'ui',
      admin: {
        components: {
          Field: '@pravahaone/payload-subscription/rsc#NewsletterStatusField',
        },
      },
    },
  ],
}

type NewsletterData = {
  firstPublishedAt?: string | null
  sendOnPublish?: boolean | null
  visibility?: string | null
}

const newsletterOf = (doc: unknown): NewsletterData =>
  (doc as { newsletter?: NewsletterData } | null)?.newsletter ?? {}

/**
 * Stamp the first transition to published, in the same write. The stamp
 * is what the send keys on, so it is set here, where the transition is
 * visible, rather than after the fact.
 */
const stampFirstPublish: CollectionBeforeChangeHook<Source> = ({
  data,
  originalDoc,
}) => {
  const before = newsletterOf(originalDoc)
  const after = { ...before, ...newsletterOf(data) }

  const becomesPublished =
    data._status === 'published' && originalDoc?._status !== 'published'
  const mails = after.sendOnPublish !== false && after.visibility !== 'web'

  if (becomesPublished && mails && !before.firstPublishedAt) {
    data.newsletter = { ...after, firstPublishedAt: new Date().toISOString() }
  }

  return data
}

/**
 * The send, once: when the stamp appears, an issue is recorded for the
 * document's subscribable tags that mail immediately and its job is
 * queued behind the cancel window. Tags that digest collect it later.
 */
const issueOnFirstPublish =
  (
    options: ResolvedSubscriptionOptions,
    collection: string,
  ): CollectionAfterChangeHook<Source> =>
  async ({ doc, previousDoc, req }) => {
    const stamped = newsletterOf(doc).firstPublishedAt
    if (!stamped || newsletterOf(previousDoc).firstPublishedAt) return doc
    if (sideEffectsDisabled(req.context, 'newsletterSkip')) return doc

    const field =
      options.collections.find((entry) => entry.slug === collection)
        ?.tagsField ?? 'tags'
    const tags = await subscribableTagsOf({
      options,
      payload: req.payload,
      req,
      tags: (doc as Record<string, unknown>)[field],
    })
    const immediate = tags
      .filter((tag) => tag.frequency === 'immediate')
      .map((tag) => tag.id)

    if (immediate.length === 0) return doc

    await createIssue({
      kind: 'publish',
      options,
      payload: req.payload,
      req,
      source: { collection, id: doc.id },
      title: await titleOf({
        collection,
        id: doc.id,
        payload: req.payload,
        req,
      }),
      tagIds: immediate,
    })

    return doc
  }

/**
 * An email-only document has no page, so it has no search result either.
 * The search index syncs on every change before this runs; the row it
 * wrote is removed here.
 */
const dropFromSearch =
  (collection: string): CollectionAfterChangeHook<Source> =>
  async ({ doc, req }) => {
    if (newsletterOf(doc).visibility !== 'email') return doc
    if (!('search' in req.payload.collections)) return doc

    throwOnBulkErrors(
      await req.payload.delete({
        collection: 'search' as never,
        where: {
          and: [
            { 'doc.relationTo': { equals: collection } },
            { 'doc.value': { equals: doc.id } },
          ],
        },
        overrideAccess: true,
        req,
      }),
    )

    return doc
  }

/**
 * Readers who do not work on the collection never see an email-only
 * document: it is absent from lists, its page is not found, and the sitemap
 * skips it. "Works on it" is the collection's own `update` rule answering
 * anything but no: whoever may change a post sees the one they
 * are composing for email, and no role is named here, nor the module a
 * listed collection comes from. The collection's own read rule still
 * applies underneath.
 */
const hideEmailOnly = (
  base: Access | undefined,
  update: Access | undefined,
): Access => {
  const narrowed: Access = async (args) => {
    const underlying = base ? await base(args) : true
    if (underlying === false || args.req.context?.[MAIL_READ]) return underlying
    const worksOnIt =
      Boolean(args.req.user) && update ? (await update(args)) !== false : false
    if (worksOnIt) return underlying

    const onWeb: Where = { 'newsletter.visibility': { not_equals: 'email' } }
    return underlying === true ? onWeb : { and: [underlying, onWeb] }
  }
  // The rule narrows the collection's own, so whatever the site attached to
  // that rule (a platform's declaration of who may read) stays with it.
  if (base) {
    for (const key of Reflect.ownKeys(base)) {
      if (key === 'length' || key === 'name' || key === 'prototype') continue
      Object.defineProperty(
        narrowed,
        key,
        Object.getOwnPropertyDescriptor(base, key)!,
      )
    }
  }
  return narrowed
}

/** The newsletter's part of one listed collection. */
export const sourceExtension =
  (options: ResolvedSubscriptionOptions, slug: string) =>
  (config: Config): Config => {
    const collection = config.collections?.find((entry) => entry.slug === slug)
    if (!collection) {
      throw new Error(
        `subscription(): no collection with slug "${slug}". List the plugin that adds it before subscriptionPlugin().`,
      )
    }

    config.collections = config.collections?.map((entry) =>
      entry === collection
        ? {
            ...collection,
            access: {
              ...collection.access,
              read: hideEmailOnly(
                collection.access?.read,
                collection.access?.update,
              ),
            },
            fields: [...collection.fields, newsletterGroup],
            hooks: {
              ...collection.hooks,
              afterChange: [
                ...(collection.hooks?.afterChange ?? []),
                issueOnFirstPublish(options, slug),
                dropFromSearch(slug),
              ],
              beforeChange: [
                ...(collection.hooks?.beforeChange ?? []),
                stampFirstPublish,
              ],
            },
          }
        : entry,
    )
    return config
  }
