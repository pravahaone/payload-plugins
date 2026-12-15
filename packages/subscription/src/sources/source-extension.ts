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
  hasSideEffectsDisabled,
  throwOnBulkErrors,
} from '@pravahaone/shared/payload'

import {
  createIssue,
  hasIssue,
  getIssueTags,
  getDocumentTitle,
} from '../issues/create-issue'
import { MAIL_READ } from '../issues/recipients'
import type { ResolvedSubscriptionOptions } from '../options'
import { disableUiFields } from '../panels'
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

const getNewsletter = (doc: unknown): NewsletterData =>
  (doc as { newsletter?: NewsletterData } | null)?.newsletter ?? {}

/**
 * Sets `firstPublishedAt` on a document's first publish when it is to be
 * mailed, in the same write, where the change to published is visible; the
 * send keys on it.
 */
const setFirstPublishedAt: CollectionBeforeChangeHook<Source> = ({
  data,
  originalDoc,
}) => {
  const before = getNewsletter(originalDoc)
  const after = { ...before, ...getNewsletter(data) }

  const becomesPublished =
    data._status === 'published' && originalDoc?._status !== 'published'
  const mails = after.sendOnPublish !== false && after.visibility !== 'web'

  if (becomesPublished && mails && !before.firstPublishedAt) {
    data.newsletter = { ...after, firstPublishedAt: new Date().toISOString() }
  }

  return data
}

/**
 * Creates an issue when `firstPublishedAt` is first set, for the document's
 * subscribable tags that mail at once, and queues its send after the cancel
 * window. Daily and weekly tags collect the document in a digest later.
 */
const createIssueOnFirstPublish =
  (
    options: ResolvedSubscriptionOptions,
    collection: string,
  ): CollectionAfterChangeHook<Source> =>
  async ({ doc, previousDoc, req }) => {
    const stamped = getNewsletter(doc).firstPublishedAt
    if (!stamped || getNewsletter(previousDoc).firstPublishedAt) return doc
    if (hasSideEffectsDisabled(req.context, 'newsletterSkip')) return doc

    const field =
      options.collections.find((entry) => entry.slug === collection)
        ?.tagsField ?? 'tags'
    const tags = await getIssueTags({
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
      await hasIssue({ kind: 'publish', payload: req.payload, req, source })
    ) {
      return doc
    }

    await createIssue({
      kind: 'publish',
      options,
      payload: req.payload,
      req,
      source,
      title: await getDocumentTitle({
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
 * documents that have a page, and returns whether there was one; that plugin
 * indexes a document only where `publicWhere` holds. Read from
 * `config.custom` by its key, since this plugin does not depend on the
 * content plugin, whose search runs after it.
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
 * Deletes an email-only document's entry in the `search` collection, where
 * the app installs Payload's search plugin itself. That plugin has no
 * `order`, so its hook runs first and has already written the entry.
 */
const dropFromSearch =
  (collection: string): CollectionAfterChangeHook<Source> =>
  async ({ doc, req }) => {
    if (getNewsletter(doc).visibility !== 'email') return doc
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
 * Returns the collection's read access with email-only documents hidden from
 * anyone its `update` access refuses, so they are absent from lists and their
 * page is not found. Whoever may change a document still sees one composed
 * for email. The collection's own read access still applies underneath.
 */
const hideEmailOnly = (
  base: Access | undefined,
  update: Access | undefined,
): Access => {
  const canReadListedDocuments: Access = async (args) => {
    const underlying = base ? await base(args) : true
    if (underlying === false || args.req.context?.[MAIL_READ]) return underlying
    const worksOnIt =
      Boolean(args.req.user) && update ? (await update(args)) !== false : false
    if (worksOnIt) return underlying

    return underlying === true ? ON_WEB : { and: [underlying, ON_WEB] }
  }
  // The properties the app attached to the collection's read access stay
  // with the narrowed one.
  if (base) {
    for (const key of Reflect.ownKeys(base)) {
      if (key === 'length' || key === 'name' || key === 'prototype') continue
      Object.defineProperty(
        canReadListedDocuments,
        key,
        Object.getOwnPropertyDescriptor(base, key)!,
      )
    }
  }
  return canReadListedDocuments
}

/**
 * Returns a config change that adds the `newsletter` group and its hooks to
 * one listed collection and hides its email-only documents; throws when the
 * collection is not in the config. `contentSearch` is whether the app
 * installs the content plugin's `searchIndex`.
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
                ? disableUiFields([newsletterGroup])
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
                  : [createIssueOnFirstPublish(options, slug)]),
                ...(searchedByContent ? [] : [dropFromSearch(slug)]),
              ],
              beforeChange: [
                ...(collection.hooks?.beforeChange ?? []),
                ...(options.disabled ? [] : [setFirstPublishedAt]),
              ],
            },
          }
        : entry,
    )
    return config
  }
