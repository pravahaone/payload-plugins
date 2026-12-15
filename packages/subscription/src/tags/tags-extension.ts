import { APIError } from 'payload'
import type { CollectionBeforeDeleteHook, Config, Field } from 'payload'

import { ISSUES_SLUG, SUBSCRIBERS_SLUG } from '../slugs'
import { tr } from '../translations/labels'
import { TAG_FREQUENCIES } from './frequencies'

// server-strings: staff — a tag is deleted from the admin panel

/**
 * The `newsletter` group the plugin adds to a tag: whether people can
 * subscribe to it, what they are told they agree to, and how often it mails.
 * Consent is recorded per tag, so repurposing a subscribable tag mails people
 * on consent they gave for something else.
 */
const newsletterGroup: Field = {
  name: 'newsletter',
  type: 'group',
  admin: {
    description: tr('subscription:tags.groupDescription'),
  },
  fields: [
    {
      name: 'subscribable',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description: tr('subscription:tags.subscribableDescription'),
      },
    },
    {
      name: 'description',
      type: 'textarea',
      localized: true,
      admin: {
        condition: (_, siblingData) => Boolean(siblingData?.subscribable),
        description: tr('subscription:tags.description'),
      },
    },
    {
      name: 'frequency',
      type: 'select',
      defaultValue: 'immediate',
      options: [...TAG_FREQUENCIES],
      admin: {
        condition: (_, siblingData) => Boolean(siblingData?.subscribable),
        description: tr('subscription:tags.frequencyDescription'),
      },
    },
  ],
}

/**
 * Refuses to delete a tag that subscriptions or issues point at. Both are
 * required relationships, which Payload creates as NOT NULL with ON DELETE
 * SET NULL, so the delete would fail on a constraint naming neither
 * collection; and deleting it must not destroy the consent record and the
 * send history. Untick "subscribable" instead.
 */
const assertNoSubscribersOrIssues: CollectionBeforeDeleteHook = async ({
  id,
  req,
}) => {
  const subscribers = await req.payload.count({
    collection: SUBSCRIBERS_SLUG,
    where: { 'subscriptions.tag': { equals: id } },
    req,
    overrideAccess: true,
  })
  const issues = await req.payload.count({
    collection: ISSUES_SLUG,
    where: { tags: { equals: id } },
    req,
    overrideAccess: true,
  })

  if (subscribers.totalDocs > 0 || issues.totalDocs > 0) {
    throw new APIError(
      `This tag cannot be deleted: ${subscribers.totalDocs} subscription record(s) and ` +
        `${issues.totalDocs} issue(s) refer to it, and deleting it would destroy the ` +
        `consent record and the send history. Untick "Subscribable" instead; that ` +
        `retires the mailing while keeping both intact.`,
      400,
    )
  }
}

/**
 * Returns a config change that adds the `newsletter` group and the delete
 * guard to the tags collection; throws when it is not in the config.
 */
export const tagsExtension =
  (slug: string) =>
  (config: Config): Config => {
    if (!config.collections?.some((entry) => entry.slug === slug)) {
      throw new Error(
        `subscription: no collection with slug "${slug}"; list the plugin that adds it before this one.`,
      )
    }
    config.collections = config.collections.map((collection) =>
      collection.slug === slug
        ? {
            ...collection,
            fields: [...collection.fields, newsletterGroup],
            hooks: {
              ...collection.hooks,
              beforeDelete: [
                ...(collection.hooks?.beforeDelete ?? []),
                assertNoSubscribersOrIssues,
              ],
            },
          }
        : collection,
    )
    return config
  }
