import {
  createCreatedByField,
  type CollectionConfig,
  type Field,
} from 'payload'

import { can } from '../access'
import { cancelIssueEndpoint } from '../issues/cancel-endpoint'
import {
  previewResendEndpoint,
  resendEndpoint,
} from '../issues/resend-endpoint'
import { resumeIssueEndpoint } from '../issues/resume-endpoint'
import { testIssueEndpoint } from '../issues/test-endpoint'
import type { ResolvedSubscriptionOptions } from '../options'
import { ISSUES_SLUG } from '../slugs'
import type { SubscriptionTranslationKeys } from '../translations'
import { groupLabel, tr } from '../translations/labels'

/** The kinds of issue, by what created it. */
export const ISSUE_KINDS = [
  { label: tr('subscription:issues.kindPublish'), value: 'publish' },
  { label: tr('subscription:issues.kindResend'), value: 'resend' },
  { label: tr('subscription:issues.kindDigest'), value: 'digest' },
  { label: tr('subscription:issues.kindReminder'), value: 'reminder' },
] as const

/**
 * The statuses of an issue: `scheduled` (waiting out the cancel window;
 * cancelling moves it to the trash), `sending` (the job is working through
 * the recipients), `sent` (every recipient attempted) and `failed` (stopped
 * with an error for a person to look at; resuming sets it to `sending`).
 */
export const ISSUE_STATUSES = [
  { label: tr('subscription:issues.statusScheduled'), value: 'scheduled' },
  { label: tr('subscription:issues.statusSending'), value: 'sending' },
  { label: tr('subscription:issues.statusSent'), value: 'sent' },
  { label: tr('subscription:issues.statusFailed'), value: 'failed' },
] as const

const readOnly = (description: SubscriptionTranslationKeys) => ({
  admin: { description: tr(description), readOnly: true },
})

/**
 * The `issues` collection: one document per send, with what went out, to
 * whom and how far it got. The plugin creates one on a first publish, a
 * resend, a digest or a call to `scheduleIssue`. Its content is taken from
 * the source document when the send job starts and kept as sent, so the
 * archive and the mailbox agree whatever happens to the source later.
 */
export const createIssuesCollection = (
  options: ResolvedSubscriptionOptions,
): CollectionConfig => {
  const sources = options.collections.map((collection) => collection.slug)

  const source: Field[] =
    sources.length > 0
      ? [
          {
            name: 'source',
            type: 'relationship',
            relationTo: sources,
            admin: {
              condition: (data) => data?.kind !== 'digest',
              description: tr('subscription:issues.sourceDescription'),
              position: 'sidebar',
              readOnly: true,
            },
          },
          {
            name: 'items',
            type: 'relationship',
            relationTo: sources,
            hasMany: true,
            admin: {
              condition: (data) => data?.kind === 'digest',
              description: tr('subscription:issues.itemsDescription'),
              position: 'sidebar',
              readOnly: true,
            },
          },
        ]
      : []

  return {
    slug: ISSUES_SLUG,
    access: {
      // The plugin creates issues with access overridden; by hand, only
      // with `manageIssueRecords`.
      create: can('manageIssueRecords'),
      // Deleting a sent issue destroys the record of what was sent to
      // whom. A scheduled one is cancelled through its own endpoint.
      delete: can('manageIssueRecords'),
      read: can('readIssues'),
      update: can('manageIssueRecords'),
    },
    admin: {
      defaultColumns: ['title', 'kind', 'status', 'sendAt', 'sentAt'],
      description: tr('subscription:issues.collectionDescription'),
      group: groupLabel,
      useAsTitle: 'title',
    },
    endpoints: [
      cancelIssueEndpoint,
      resumeIssueEndpoint,
      previewResendEndpoint(options),
      resendEndpoint(options),
      testIssueEndpoint(options),
    ],
    fields: [
      {
        name: 'postalAddressWarning',
        type: 'ui',
        admin: {
          components: {
            Field: '@pravahaone/payload-subscription/rsc#PostalAddressWarning',
          },
        },
      },
      {
        name: 'title',
        type: 'text',
        required: true,
        ...readOnly('subscription:issues.titleDescription'),
      },
      {
        name: 'kind',
        type: 'select',
        required: true,
        options: [...ISSUE_KINDS],
        admin: { position: 'sidebar', readOnly: true },
      },
      {
        name: 'reason',
        type: 'text',
        admin: {
          condition: (data) => data?.kind === 'resend',
          description: tr('subscription:issues.reasonDescription'),
          readOnly: true,
        },
      },
      ...source,
      {
        // The accounts and addresses a send leaves out, by id and in lower
        // case: whoever a reminder need not reach.
        name: 'except',
        type: 'json',
        admin: {
          condition: (data) => Boolean(data?.except),
          description: tr('subscription:issues.exceptDescription'),
          position: 'sidebar',
          readOnly: true,
        },
      },
      {
        name: 'tags',
        type: 'relationship',
        relationTo: options.slugMap.tags,
        hasMany: true,
        required: true,
        admin: {
          description: tr('subscription:issues.tagsDescription'),
          position: 'sidebar',
          readOnly: true,
        },
      },
      {
        name: 'status',
        type: 'select',
        required: true,
        defaultValue: 'scheduled',
        options: [...ISSUE_STATUSES],
        admin: {
          description: tr('subscription:issues.statusDescription'),
          position: 'sidebar',
          readOnly: true,
        },
      },
      {
        name: 'resume',
        type: 'ui',
        admin: {
          components: {
            Field: '@pravahaone/payload-subscription/rsc#ResumeIssueField',
          },
          position: 'sidebar',
        },
      },
      {
        name: 'sendAt',
        type: 'date',
        admin: {
          date: { pickerAppearance: 'dayAndTime' },
          description: tr('subscription:issues.sendAtDescription'),
          position: 'sidebar',
          readOnly: true,
        },
      },
      {
        // The message as sent, per locale: subject, preheader, the body as
        // rendered and its plain text. Taken when the job starts, so a
        // correction made inside the cancel window is what goes out.
        name: 'content',
        type: 'json',
        ...readOnly('subscription:issues.contentDescription'),
      },
      {
        type: 'row',
        fields: [
          {
            name: 'recipientCount',
            type: 'number',
            ...readOnly('subscription:issues.recipientCountDescription'),
          },
          {
            name: 'sentCount',
            type: 'number',
            defaultValue: 0,
            ...readOnly('subscription:issues.sentCountDescription'),
          },
          {
            name: 'failedCount',
            type: 'number',
            defaultValue: 0,
            ...readOnly('subscription:issues.failedCountDescription'),
          },
        ],
      },
      {
        // Keyset, not an offset: the recipient set shrinks during a send as
        // unsubscribes and complaints remove people, and an offset would
        // skip recipients. Text so it holds an integer id or a uuid.
        name: 'lastRecipientId',
        type: 'text',
        admin: {
          description: tr('subscription:issues.lastRecipientIdDescription'),
          position: 'sidebar',
          readOnly: true,
        },
      },
      {
        type: 'row',
        fields: [
          {
            name: 'startedAt',
            type: 'date',
            admin: { date: { pickerAppearance: 'dayAndTime' }, readOnly: true },
          },
          {
            name: 'sentAt',
            type: 'date',
            admin: {
              date: { pickerAppearance: 'dayAndTime' },
              description: tr('subscription:issues.sentAtDescription'),
              readOnly: true,
            },
          },
        ],
      },
      {
        name: 'lastError',
        type: 'text',
        ...readOnly('subscription:issues.lastErrorDescription'),
      },
      // Payload's `createdBy` field, shown: who published or sent the issue
      // is the account on the request that created it.
      createCreatedByField({
        overrides: {
          admin: {
            description: tr('subscription:issues.createdByDescription'),
            hidden: false,
            position: 'sidebar',
            readOnly: true,
          },
        },
      }),
    ],
    timestamps: true,
    // A cancelled issue goes here, where the digest job still sees its slot.
    trash: true,
    versions: false,
  }
}
