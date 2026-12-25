import { createCreatedByField, type CollectionConfig } from 'payload'

import { canWriteUserRecords, nobody } from '../access'
import { groupLabel, tr } from '../translations/labels'

/**
 * The `user-journal` collection, the append-only record of a member's
 * account-lifecycle events, and of why
 * a reversible state changed. No one updates or deletes an entry; a mistake
 * is corrected by a second entry. Mutable commentary is `user-notes`.
 */
export const UserJournal: CollectionConfig = {
  slug: 'user-journal',
  access: {
    create: canWriteUserRecords,
    // Nobody may rewrite an entry.
    delete: nobody,
    read: canWriteUserRecords,
    update: nobody,
  },
  admin: {
    defaultColumns: ['user', 'event', 'createdAt', 'createdBy'],
    description: tr('profile:journalDescription'),
    group: groupLabel,
    useAsTitle: 'event',
  },
  fields: [
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
      admin: { description: tr('profile:journalUserDescription') },
    },
    {
      name: 'event',
      type: 'select',
      required: true,
      options: [
        {
          label: tr('profile:journalEventClosureRequested'),
          value: 'closure-requested',
        },
        { label: tr('profile:journalEventClosed'), value: 'closed' },
        { label: tr('profile:journalEventRestored'), value: 'restored' },
        {
          label: tr('profile:journalEventErasureRequested'),
          value: 'erasure-requested',
        },
        {
          label: tr('profile:journalEventErasureWarned'),
          value: 'erasure-warned',
        },
        { label: tr('profile:journalEventErased'), value: 'erased' },
        {
          label: tr('profile:journalEventEmailChanged'),
          value: 'email-changed',
        },
        { label: tr('profile:journalEventEmailAdded'), value: 'email-added' },
        {
          label: tr('profile:journalEventPhoneVerified'),
          value: 'phone-verified',
        },
        {
          label: tr('profile:journalEventPhoneChanged'),
          value: 'phone-changed',
        },
        {
          label: tr('profile:journalEventRolesChanged'),
          value: 'roles-changed',
        },
        {
          label: tr('profile:journalEventRelationshipChanged'),
          value: 'relationship-changed',
        },
        {
          label: tr('profile:journalEventMemorialized'),
          value: 'memorialized',
        },
        // One entry on each of the two profiles involved.
        {
          label: tr('profile:journalEventRecordsReassigned'),
          value: 'records-reassigned',
        },
        // Its detail never carries the birthdate.
        {
          label: tr('profile:journalEventAgeRestricted'),
          value: 'age-restricted',
        },
        // The daily purge, once the account reaches the age threshold.
        {
          label: tr('profile:journalEventAgeRestrictionLifted'),
          value: 'age-restriction-lifted',
        },
        // A birthdate under `memberPolicy.minimumAge`, refused and not stored.
        {
          label: tr('profile:journalEventAgeRefused'),
          value: 'age-refused',
        },
        { label: tr('profile:journalEventSarAnswered'), value: 'sar-answered' },
        // One entry per acceptance, its detail the version, text, language and
        // age.
        {
          label: tr('profile:journalEventTermsAccepted'),
          value: 'terms-accepted',
        },
        // One entry for each consent to texts given, and for each one ended.
        {
          label: tr('profile:journalEventSmsConsentGiven'),
          value: 'sms-consent-given',
        },
        {
          label: tr('profile:journalEventSmsConsentEnded'),
          value: 'sms-consent-ended',
        },
        {
          label: tr('profile:journalEventTiersChanged'),
          value: 'tiers-changed',
        },
        {
          label: tr('profile:journalEventTwoFactorReset'),
          value: 'two-factor-reset',
        },
        { label: tr('profile:journalEventOther'), value: 'other' },
      ],
      // Staff write only `other`; every other event is the system's, which
      // writes with access overridden.
      access: { create: ({ data }) => data?.event === 'other' },
      admin: {
        description: tr('profile:journalEventDescription'),
      },
    },
    {
      name: 'detail',
      type: 'textarea',
      admin: {
        description: tr('profile:journalDetailDescription'),
      },
    },
    // Who acted: Payload's authorship stamp, set from the request. An entry
    // written from an emailed link leaves it empty, and erasure keeps it.
    createCreatedByField({
      overrides: {
        admin: {
          description: tr('profile:journalCreatedByDescription'),
          hidden: false,
          readOnly: true,
        },
      },
    }),
    {
      // Erasure clears `detail` and sets this; the event and its date stay.
      // It is the one write to an existing row, made by the erase path with
      // access overridden.
      name: 'detailErased',
      type: 'checkbox',
      access: { create: () => false },
      defaultValue: false,
      admin: {
        description: tr('profile:journalDetailErasedDescription'),
        readOnly: true,
      },
    },
  ],
  timestamps: true,
  versions: false,
}
