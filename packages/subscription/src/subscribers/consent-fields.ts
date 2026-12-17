import type {
  CollectionSlug,
  Field,
  Payload,
  PayloadRequest,
  TypedLocale,
} from 'payload'

import { canFieldLevel } from '../access'
import { getSubscriptionOptions } from '../options'
import { tr } from '../translations/labels'

/**
 * The access of a consent field no request writes; the subscriber endpoints
 * write it with access overridden.
 */
const writtenByEndpoints = { create: () => false, update: () => false }

/**
 * The access of a field that records what a consent was given for: set when
 * the subscription is made, never changed by a request.
 */
const keptFromCreation = { update: () => false }

/**
 * The `subscriptions` field, one row per tag, since consent is given per tag:
 * unsubscribing from one must not drop the others, and which tag someone
 * agreed to, and when, is answered per tag.
 */
const subscriptions = (tags: CollectionSlug): Field => ({
  name: 'subscriptions',
  type: 'array',
  labels: {
    plural: tr('subscription:subscribers.subscriptions'),
    singular: tr('subscription:subscribers.subscription'),
  },
  admin: {
    description: tr('subscription:subscribers.subscriptionsDescription'),
  },
  fields: [
    {
      // A confirmed row moved to another tag would mail on consent given
      // for this one; a request keeps the tag it was made with.
      name: 'tag',
      type: 'relationship',
      relationTo: tags,
      required: true,
      access: keptFromCreation,
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      options: [
        {
          label: tr('subscription:subscribers.statusPending'),
          value: 'pending',
        },
        {
          label: tr('subscription:subscribers.statusSubscribed'),
          value: 'subscribed',
        },
        {
          label: tr('subscription:subscribers.statusUnsubscribed'),
          value: 'unsubscribed',
        },
      ],
      // Written only by the endpoints, with access overridden: a row marked
      // subscribed by hand would skip the confirmation the consent rests on.
      access: writtenByEndpoints,
      admin: {
        description: tr('subscription:subscribers.statusDescription'),
      },
    },
    {
      // When and where the person asked: the rest of the consent evidence,
      // written by the endpoints the person asked through. The collection
      // keeps no versions.
      name: 'requestedAt',
      type: 'date',
      access: writtenByEndpoints,
      admin: { date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      // The consent evidence: the moment the person proved they control
      // the mailbox, which is what a complaint or a regulator asks about.
      // Never overwritten on a later save.
      name: 'confirmedAt',
      type: 'date',
      access: writtenByEndpoints,
      admin: { date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      name: 'unsubscribedAt',
      type: 'date',
      access: writtenByEndpoints,
      admin: { date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      name: 'source',
      type: 'text',
      access: writtenByEndpoints,
      admin: {
        description: tr('subscription:subscribers.sourceDescription'),
      },
    },
    // What the person was shown when they asked: the privacy notice's
    // version and the language of the page.
    {
      type: 'row',
      fields: [
        {
          name: 'noticeVersion',
          type: 'text',
          access: writtenByEndpoints,
          admin: {
            description: tr(
              'subscription:subscribers.noticeVersionDescription',
            ),
            readOnly: true,
          },
        },
        {
          name: 'locale',
          type: 'text',
          access: writtenByEndpoints,
          admin: {
            description: tr('subscription:subscribers.localeDescription'),
            readOnly: true,
          },
        },
      ],
    },
  ],
})

/**
 * The read access of the confirmation token's fields: only with
 * `manageIssueRecords`. The token is a bearer credential, since a subscriber
 * may have no account: random, stored as its SHA-256 and hidden, as Payload
 * hides its own reset tokens. Only the endpoints that mail it write it, and
 * the one that redeems it reads it, each with `overrideAccess`, so no request
 * can set a token it knows and confirm an address that never asked. An
 * unsubscribe link is signed instead, and not stored.
 */
const canReadTokens = canFieldLevel('manageIssueRecords')

const tokens: Field[] = [
  {
    type: 'row',
    fields: [
      {
        name: 'confirmationTokenHash',
        type: 'text',
        hidden: true,
        index: true,
        access: { ...writtenByEndpoints, read: canReadTokens },
      },
      {
        name: 'confirmationExpiresAt',
        type: 'date',
        access: { ...writtenByEndpoints, read: canReadTokens },
        admin: {
          date: { pickerAppearance: 'dayAndTime' },
          readOnly: true,
        },
      },
    ],
  },
]

/** A subscriber's consent record and its tokens. */
export const consentFields = (tags: CollectionSlug): Field[] => [
  subscriptions(tags),
  ...tokens,
]

/** A tag as the subscriber pages and endpoints read it. */
export type SubscribableTag = {
  id: number | string
  newsletter?: { description?: string | null; frequency?: string | null } | null
  slug: string
  title: string
}

/**
 * Returns the tags people may subscribe to, by slug or all, in `locale`;
 * none while the plugin is disabled, so a page shows no signup form.
 * A tag with no title in `locale` and none to fall back to, as on an app
 * that sets `localization.fallback` to false, is named by its slug.
 */
export const getSubscribableTags = async ({
  locale,
  payload,
  req,
  slugs,
}: {
  locale?: string
  payload: Payload
  req?: PayloadRequest
  slugs?: readonly string[]
}): Promise<SubscribableTag[]> => {
  if (slugs?.length === 0 || getSubscriptionOptions(payload).disabled) return []

  const found = await payload.find({
    collection: getSubscriptionOptions(payload).slugMap.tags,
    where: {
      and: [
        { 'newsletter.subscribable': { equals: true } },
        ...(slugs ? [{ slug: { in: [...slugs] } }] : []),
      ],
    },
    depth: 0,
    limit: 0,
    pagination: false,
    ...(locale ? { locale: locale as TypedLocale } : {}),
    sort: 'title',
    overrideAccess: true,
    req,
  })

  return (found.docs as unknown as SubscribableTag[]).map((tag) => ({
    ...tag,
    title: tag.title || tag.slug,
  }))
}
