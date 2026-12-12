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
  issuedFor,
  subscribableTagsOf,
  titleOf,
} from '../issues/create-issue'
import { MAIL_READ } from '../issues/recipients'
import type { ResolvedSubscriptionOptions } from '../options'
import { hidePanels } from '../panels'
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
    // Two publishes of one draft at once both set `firstPublishedAt`; the
    // second waited on the first's row lock, so it sees the first's issue.
    const source = { collection, id: doc.id }
    if (
      await issuedFor({ kind: 'publish', payload: req.payload, req, source })
    ) {
      return doc
    }

    await createIssue({
      kind: 'publish',
      options,
      payload: req.payload,
      req,
      source,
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

/** The documents that have a page: all but the email-only ones. */
const ON_WEB: Where = { 'newsletter.visibility': { not_equals: 'email' } }

/** Where the content plugin keeps its registry on Payload's `config.custom`. */
const CONTENT_REGISTRY = 'pravaha.content.registry'

/** The slug of the content plugin's search index, `searchIndex`. */
export const CONTENT_SEARCH_SLUG = '@pravahaone/payload-content/search'

/**
 * Narrows the content plugin's search registration of `slug` to the
 * documents that have a page, and returns whether there was one. Content
 * writes a row only where the registration's `publicWhere` holds, and drops
 * it where it does not, on a save, a reindex and a save of a tag the
 * document lists alike. Read by its key: the plugin does not depend on
 * content, and content's search runs after it (`PLUGIN_ORDER.overAll`).
 */
const narrowContentSearch = (config: Config, slug: string): boolean => {
  const searchable = (
    config.custom?.[CONTENT_REGISTRY] as
      | { searchable?: Map<string, { publicWhere?: Where }> }
      | undefined
  )?.searchable
  const entry = searchable?.get(slug)
  if (!searchable || !entry) return false
  searchable.set(slug, {
    ...entry,
    publicWhere: entry.publicWhere
      ? { and: [entry.publicWhere, ON_WEB] }
      : ON_WEB,
  })
  return true
}

/**
 * Removes an email-only document's search row, which Payload's search
 * plugin wrote on this save, where the app installs that plugin itself: it
 * has no `order`, so it runs before this plugin and its hook first.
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

    return underlying === true ? ON_WEB : { and: [underlying, ON_WEB] }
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

/**
 * The newsletter's part of one listed collection. `contentSearch` is
 * whether the app installs the content plugin's `searchIndex`.
 */
export const sourceExtension =
  (
    options: ResolvedSubscriptionOptions,
    slug: string,
    contentSearch: boolean,
  ) =>
  (config: Config): Config => {
    const collection = config.collections?.find((entry) => entry.slug === slug)
    if (!collection) {
      throw new Error(
        `subscription(): no collection with slug "${slug}". List the plugin that adds it before subscriptionPlugin().`,
      )
    }

    const searchedByContent = contentSearch && narrowContentSearch(config, slug)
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
            fields: [
              ...collection.fields,
              ...(options.disabled
                ? hidePanels([newsletterGroup])
                : [newsletterGroup]),
            ],
            // Disabled, a publish neither sets `firstPublishedAt` nor mails,
            // so nothing published meanwhile mails once the plugin is enabled
            // again.
            hooks: {
              ...collection.hooks,
              afterChange: [
                ...(collection.hooks?.afterChange ?? []),
                ...(options.disabled
                  ? []
                  : [issueOnFirstPublish(options, slug)]),
                ...(searchedByContent ? [] : [dropFromSearch(slug)]),
              ],
              beforeChange: [
                ...(collection.hooks?.beforeChange ?? []),
                ...(options.disabled ? [] : [stampFirstPublish]),
              ],
            },
          }
        : entry,
    )
    return config
  }
