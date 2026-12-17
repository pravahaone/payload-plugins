import type {
  Access,
  CollectionConfig,
  FieldAccess,
  PayloadRequest,
  Where,
} from 'payload'

import { createPermissionChecks } from '@pravahaone/shared/payload'

import { getDonationOptions, type DonationAccess } from '../options'

type Req = Pick<PayloadRequest, 'payload' | 'user'>

const checks = createPermissionChecks<keyof DonationAccess>(
  'donation',
  (payload) => getDonationOptions(payload).access,
)

/** Returns whether the request's person holds any of the named permissions. */
const { hasAnyPermission } = checks

/** Returns whether the request's person may read every donation. */
export const canReadDonations = (req: Req): boolean =>
  hasAnyPermission(req, 'readDonations', 'manageDonations')

/** Returns whether the request's person may manage donations. */
export const canManageDonations = (req: Req): boolean =>
  hasAnyPermission(req, 'manageDonations')

/**
 * Returns whether the request's person signed in from the collection donors
 * are kept in (`slugMap.users`): only that person can be a donor, since an id
 * from another auth collection can equal a donor's.
 */
export const isDonorAccount = (req: Req): boolean =>
  Boolean(req.user) &&
  req.user?.collection === getDonationOptions(req.payload).slugMap.users

/**
 * Returns the access of the donations and recurring donations collections: a
 * donor reads their own, by `ownerField`; whoever reads or manages donations
 * reads all of them, and only whoever manages donations writes.
 */
export const createDonationsAccess = (
  ownerField: string,
): NonNullable<CollectionConfig['access']> => {
  const canReadDonationsOrOwn: Access = ({ req }) => {
    if (canReadDonations(req)) return true
    if (!req.user || !isDonorAccount(req)) return false
    const own: Where = { [ownerField]: { equals: req.user.id } }
    return own
  }
  const canManage: Access = ({ req }) => canManageDonations(req)
  // Only staff read versions: an account a donation was moved away from
  // would still match its earlier versions.
  return {
    create: canManage,
    delete: canManage,
    read: canReadDonationsOrOwn,
    readVersions: ({ req }) => canReadDonations(req),
    update: canManage,
  }
}

/** The read access of a staff-only donation field, such as the note. */
export const canReadDonationsField: FieldAccess = ({ req }) =>
  canReadDonations(req)
