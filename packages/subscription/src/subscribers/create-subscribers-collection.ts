import type { CollectionConfig } from 'payload'

import { can } from '../access'
import type { ResolvedSubscriptionOptions } from '../options'
import { SUBSCRIBERS_SLUG } from '../slugs'
import { groupLabel, tr } from '../translations/labels'
import { consentFields } from './consent-fields'
import { confirmSubscriptionEndpoint } from './endpoints/confirm-subscription'
import {
  savePreferencesEndpoint,
  preferencesReadEndpoint,
} from './endpoints/preferences'
import { subscribeEndpoint } from './endpoints/subscribe'
import { unsubscribeEndpoint } from './endpoints/unsubscribe'
import { unsubscribeRedirectEndpoint } from './endpoints/unsubscribe-redirect'

/**
 * The `subscribers` collection, one document per address: the consent record
 * and the tokens, kept apart from accounts, so subscribing creates no account
 * and a subscriber needs none. `account` links it to an account where there
 * is one, for the member's own preference center. Managed with
 * `manageSubscribers`.
 */
export const createSubscribersCollection = ({
  slugMap: slugs,
}: ResolvedSubscriptionOptions): CollectionConfig => ({
  slug: SUBSCRIBERS_SLUG,
  access: {
    create: can('manageSubscribers'),
    delete: can('manageSubscribers'),
    read: can('manageSubscribers'),
    update: can('manageSubscribers'),
  },
  admin: {
    defaultColumns: ['email', 'name', 'account', 'updatedAt'],
    description: tr('subscription:subscribers.collectionDescription'),
    group: groupLabel,
    useAsTitle: 'email',
  },
  endpoints: [
    subscribeEndpoint,
    confirmSubscriptionEndpoint,
    unsubscribeEndpoint,
    // Same path, GET: one URL serves the provider's one-click POST and a
    // person clicking a link; the GET only redirects.
    unsubscribeRedirectEndpoint,
    // The preference center: authenticated, so no captcha and no token.
    preferencesReadEndpoint,
    savePreferencesEndpoint,
  ],
  fields: [
    {
      name: 'email',
      type: 'email',
      required: true,
      unique: true,
      index: true,
      admin: {
        description: tr('subscription:subscribers.emailDescription'),
      },
      // The address the consent was given from: a request never changes
      // it, or the consent would mail another mailbox. An account's new
      // address moves the subscriber with access overridden.
      access: { update: () => false },
      // One spelling per address, however it is written: two would mail
      // one person twice, and a lookup could miss the subscriber that exists.
      hooks: {
        beforeValidate: [
          ({ value }) =>
            typeof value === 'string' ? value.trim().toLowerCase() : value,
        ],
      },
    },
    { name: 'name', type: 'text' },
    {
      name: 'preferredLocale',
      type: 'text',
      admin: {
        description: tr('subscription:subscribers.preferredLocaleDescription'),
      },
    },
    {
      name: 'account',
      type: 'relationship',
      relationTo: slugs.users,
      index: true,
      admin: {
        description: tr('subscription:subscribers.accountDescription'),
      },
      // The profile plugin's account merge moves the subscriber to the kept
      // account, and its data export holds the consent record whole.
      custom: { includeWholeInExport: true },
    },
    ...consentFields(slugs.tags),
  ],
  timestamps: true,
  versions: false,
})
