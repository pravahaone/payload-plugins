import {
  createCreatedByField,
  type CollectionConfig,
  type FieldAccess,
} from 'payload'

import {
  canManageUserRecords,
  canMergeUsers,
  canManageCredentialsField,
  nobody,
} from '../../access'
import { groupLabel, tr } from '../../translations/labels'
import { confirmMergeRequestEndpoint } from './confirm-endpoint'
import { executeMergeEndpoint } from './execute-endpoint'

/**
 * The `user-merge-requests` collection: one attempt to merge two accounts of
 * one person, from its start by staff or by the member to its run,
 * cancellation or expiry. A member starts one from their account
 * (`requestOwnMergeEndpoint`), which survives; it runs once both sides
 * confirm, with no staff step. Where no live account holds the address the
 * member gave, the row names no `loser` and holds no loser token, so it
 * never runs.
 *
 * A merge would let one account take over another unless both owners prove
 * it now, so each account's primary address is emailed its own token,
 * redeemed with no session (`confirmMergeRequestEndpoint`); the merge is
 * refused until both have confirmed.
 *
 * `survivor` and `loser` are optional, so Payload makes them
 * `ON DELETE SET NULL`: deleting the loser at the end of the merge clears
 * `loser` here, and the email snapshots, never rewritten, keep the record
 * readable. Both are left out of the records registry, so a merge never
 * repoints the row that describes it.
 */
/**
 * Field access for what only the endpoints write (`overrideAccess`), or a
 * holder of `manageCredentials`.
 */
const endpointsOnly = { update: canManageCredentialsField }

/**
 * Lets staff cancel a request that has not completed; nothing else changes
 * its status by hand.
 */
const canUpdateMergeRequestStatus: FieldAccess = (args) =>
  canManageCredentialsField(args) ||
  (args.data?.status === 'cancelled' && args.doc?.status !== 'completed')

export const UserMergeRequests: CollectionConfig = {
  slug: 'user-merge-requests',
  access: {
    // Rows are made by the request endpoint alone; staff may cancel one or
    // correct its note. The accounts, tokens, expiries and confirmations
    // are written by the endpoints (`overrideAccess`), so a staff write
    // cannot forge a confirmation or swap the accounts.
    create: nobody,
    // Not the audit trail, which is the journal entry on the survivor: staff
    // may delete stale or mistaken requests.
    delete: canManageUserRecords,
    read: canMergeUsers,
    update: canMergeUsers,
  },
  admin: {
    defaultColumns: [
      'survivorEmailSnapshot',
      'loserEmailSnapshot',
      'status',
      'memberStarted',
      'createdAt',
    ],
    description: tr('profile:mergeDescription'),
    group: groupLabel,
    useAsTitle: 'loserEmailSnapshot',
  },
  endpoints: [confirmMergeRequestEndpoint, executeMergeEndpoint],
  fields: [
    {
      name: 'survivor',
      access: endpointsOnly,
      type: 'relationship',
      relationTo: 'users',
      required: false,
      index: true,
      custom: { excludeFromRecordsRegistry: true },
      admin: {
        description: tr('profile:mergeSurvivorDescription'),
        readOnly: true,
      },
    },
    {
      name: 'loser',
      access: endpointsOnly,
      type: 'relationship',
      relationTo: 'users',
      required: false,
      index: true,
      custom: { excludeFromRecordsRegistry: true },
      admin: {
        description: tr('profile:mergeLoserDescription'),
        readOnly: true,
      },
    },
    {
      name: 'survivorEmailSnapshot',
      access: endpointsOnly,
      type: 'email',
      required: true,
      admin: {
        description: tr('profile:mergeSurvivorEmailSnapshotDescription'),
        readOnly: true,
      },
    },
    {
      name: 'loserEmailSnapshot',
      access: endpointsOnly,
      type: 'email',
      required: true,
      admin: {
        description: tr('profile:mergeLoserEmailSnapshotDescription'),
        readOnly: true,
      },
    },
    {
      name: 'status',
      access: { update: canUpdateMergeRequestStatus },
      type: 'select',
      required: true,
      defaultValue: 'pending',
      options: [
        // Created; waiting on one or both confirmation links.
        { label: tr('profile:mergeStatusPending'), value: 'pending' },
        // Both sides confirmed; ready for a staff member to execute.
        { label: tr('profile:mergeStatusConfirmed'), value: 'confirmed' },
        // `mergeUsers` ran; the loser is deleted.
        { label: tr('profile:mergeStatusCompleted'), value: 'completed' },
        { label: tr('profile:mergeStatusCancelled'), value: 'cancelled' },
        // Neither side confirmed before both tokens expired.
        { label: tr('profile:mergeStatusExpired'), value: 'expired' },
      ],
      admin: { readOnly: true },
    },
    // The member started it from their account: it runs once both sides
    // confirm, without the staff step.
    {
      name: 'memberStarted',
      access: endpointsOnly,
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description: tr('profile:mergeMemberStartedDescription'),
        readOnly: true,
      },
    },
    // Who asked for the merge: Payload's authorship stamp, shown, set from
    // the request that creates it.
    createCreatedByField({
      overrides: {
        admin: {
          description: tr('profile:mergeRequestedByDescription'),
          hidden: false,
          readOnly: true,
        },
      },
    }),
    {
      name: 'note',
      type: 'textarea',
      admin: {
        description: tr('profile:mergeNoteDescription'),
      },
    },
    // Staff actions for this request: execute (once both sides have
    // confirmed) or cancel.
    {
      name: 'executeMergePanel',
      type: 'ui',
      admin: {
        components: {
          Field: '@pravahaone/payload-profile/client#ExecuteMergePanel',
        },
      },
    },
    {
      name: 'survivorTokenHash',
      access: { ...endpointsOnly, read: canManageCredentialsField },
      type: 'text',
      admin: { hidden: true },
    },
    {
      name: 'survivorTokenExpiresAt',
      access: endpointsOnly,
      type: 'date',
      admin: { hidden: true },
    },
    {
      name: 'survivorConfirmedAt',
      access: endpointsOnly,
      type: 'date',
      admin: { description: tr('profile:mergeSurvivorConfirmedAtDescription') },
    },
    {
      name: 'loserTokenHash',
      access: { ...endpointsOnly, read: canManageCredentialsField },
      type: 'text',
      admin: { hidden: true },
    },
    {
      name: 'loserTokenExpiresAt',
      access: endpointsOnly,
      type: 'date',
      admin: { hidden: true },
    },
    {
      name: 'loserConfirmedAt',
      access: endpointsOnly,
      type: 'date',
      admin: { description: tr('profile:mergeLoserConfirmedAtDescription') },
    },
    {
      name: 'completedAt',
      access: endpointsOnly,
      type: 'date',
      admin: { readOnly: true },
    },
    {
      name: 'cancelledAt',
      type: 'date',
      admin: { readOnly: true },
    },
  ],
  timestamps: true,
  // A merge request is a workflow record with no draft or publish step;
  // versioning it would only add a table migrations must carry.
  versions: false,
}
