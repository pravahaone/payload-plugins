import type {
  Access,
  CollectionConfig,
  FieldAccess,
  PayloadRequest,
  Where,
} from 'payload'

import { permissionChecks } from '@pravahaone/shared/payload'

import { donationOptions, type DonationAccess } from '../options'

type Req = Pick<PayloadRequest, 'payload' | 'user'>

const checks = permissionChecks<keyof DonationAccess>(
  'donation',
  (payload) => donationOptions(payload).access,
)

/** Whether the request's person holds any of the permissions, and access by them. */
const { hasAnyPermission } = checks

/** True if the request's user reads donations that are not their own. Whoever manages donations reads them. */
export const readDonations = (req: Req): boolean =>
  hasAnyPermission(req, 'readDonations', 'manageDonations')

/** True if the request's user manages donations: enters, corrects, removes, sends receipts. */
export const manageDonations = (req: Req): boolean =>
  hasAnyPermission(req, 'manageDonations')

/**
 * The rule on donations and recurring donations: a donor reads their own
 * rows; whoever reads or manages donations reads every row, and only
 * whoever manages donations writes. The card processor's webhook
 * asks nobody.
 */
export const donationsAccess = (
  ownerField: string,
): NonNullable<CollectionConfig['access']> => {
  const read: Access = ({ req }) => {
    if (readDonations(req)) return true
    if (!req.user) return false
    const own: Where = { [ownerField]: { equals: req.user.id } }
    return own
  }
  const manage: Access = ({ req }) => manageDonations(req)
  // A row's history is staff's: an account a gift was moved away from
  // would still match its earlier versions.
  return {
    create: manage,
    delete: manage,
    read,
    readVersions: ({ req }) => readDonations(req),
    update: manage,
  }
}

/** A field beside a donation that its donor never reads: the internal note. */
export const readDonationsFieldLevel: FieldAccess = ({ req }) =>
  readDonations(req)
