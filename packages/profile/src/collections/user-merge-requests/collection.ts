import {
  createCreatedByField,
  type CollectionConfig,
  type FieldAccess,
} from 'payload'

import {
  canManageUserRecords,
  canMerge,
  manageCredentialsFieldLevel,
  nobody,
} from '../../access'
import { groupLabel, tr } from '../../translations/labels'
import { confirmMergeRequestEndpoint } from './confirm-endpoint'
import { executeMergeEndpoint } from './execute-endpoint'

/**
 * The dual-confirmation state machine for merging duplicate accounts: the
 * process record for one merge attempt, from staff or the member starting
 * it through to execution (or cancellation/expiry). A member starts one
 * from their account (`requestOwnMergeEndpoint`), their account surviving;
 * it runs once both sides confirm, with no staff step. Where no live
 * account holds the address the member gave, the row names no `loser` and
 * holds no loser token, so it never runs.
 *
 * Merge is an account-takeover primitive if ownership is not proven, which
 * is why this collection exists rather than a merge being a single staff
 * button press. Both addresses must be verified within the same flow, not
 * merely verified at some point in the past. That is implemented as two
 * independent bearer tokens, one mailed to each account's own primary
 * address, each redeemable with no session (`confirmMergeRequestEndpoint`,
 * the same "holding the token is the authorization" shape as account
 * deletion and email-change revert). Execution (`executeMergeEndpoint`,
 * `mergeUsers`) is refused until both have confirmed.
 *
 * `survivor`/`loser` are not required, on purpose. Every other required
 * `relationTo: 'users'` field needs its owner cascade-deleted or repointed
 * before the referenced user can be hard-deleted, because the row would
 * otherwise be meaningless (an accounts row with no user is nothing). This
 * row is different: `mergeUsers` hard-deletes the loser as its last step,
 * and this document's whole point is to remain a legible audit record of
 * that merge afterward. Optional fields make Payload emit
 * `ON DELETE SET NULL` instead of a NOT NULL constraint, so deleting the
 * loser cleanly nulls `loser` here instead of refusing the delete, and
 * `survivorEmailSnapshot`/`loserEmailSnapshot` (captured at request time,
 * never rewritten) keep the record readable once that happens. An audit
 * trail has to live outside the users table.
 *
 * Excluded from the records registry (`records-registry.ts`): both
 * relationship fields describe the merge process, not a record belonging to
 * the person, and `mergeUsers`' generic repoint loop (which walks that
 * registry) must never try to rewrite the very row that is describing it.
 */
/** Written by the endpoints alone (`overrideAccess`), or by whoever answers for identity. */
const endpointsOnly = { update: manageCredentialsFieldLevel }

/** Staff may cancel a request that has not completed; nothing else moves its status by hand. */
const cancelOnly: FieldAccess = (args) =>
  manageCredentialsFieldLevel(args) ||
  (args.data?.status === 'cancelled' && args.doc?.status !== 'completed')

export const UserMergeRequests: CollectionConfig = {
  slug: 'user-merge-requests',
  access: {
    // Rows are made by the request endpoint alone; staff may cancel one or
    // correct its note. The accounts, tokens, expiries and confirmations
    // are written by the endpoints (`overrideAccess`), so a staff write
    // cannot forge a confirmation or swap the accounts.
    create: nobody,
    // Housekeeping only, not an audit trail (that is `user-journal`'s job,
    // via the entry `mergeUsers` writes on the survivor): admin may clear
    // out stale or mistaken requests.
    delete: canManageUserRecords,
    read: canMerge,
    update: canMerge,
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
      access: { update: cancelOnly },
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
      access: { ...endpointsOnly, read: manageCredentialsFieldLevel },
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
      access: { ...endpointsOnly, read: manageCredentialsFieldLevel },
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
