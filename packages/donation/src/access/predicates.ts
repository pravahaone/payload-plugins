import type {
  Access,
  CollectionConfig,
  FieldAccess,
  PayloadRequest,
  Where,
} from 'payload'

import { donationOptions, type DonationAccess } from '../options'

type Req = Pick<PayloadRequest, 'payload' | 'user'>

/**
 * Whether the site answers yes for the request's person to any of the
 * permissions, read from the request's own config. A
 * permission answers at once: a promise or a `Where` would read as yes, so
 * either is refused.
 */
const hasAnyPermission = (
  req: Req,
  ...permissions: (keyof DonationAccess)[]
): boolean => {
  const { access } = donationOptions(req.payload)
  return permissions.some((name) => {
    const answer: unknown = access[name]({ req })
    if (typeof answer === 'boolean') return answer
    throw new Error(
      `donation: the permission \`${name}\` answered ${answer instanceof Promise ? 'a promise' : typeof answer}; a permission answers true or false at once.`,
    )
  })
}

/** True if the request's user reads donations that are not their own. Whoever manages donations reads them. */
export const readDonations = (req: Req): boolean =>
  hasAnyPermission(req, 'readDonations', 'manageDonations')

/** True if the request's user manages donations: enters, corrects, removes, sends receipts. */
export const manageDonations = (req: Req): boolean =>
  hasAnyPermission(req, 'manageDonations')

/**
 * The ledger's rule on donations and recurring donations: a donor reads
 * their own rows; whoever reads donations or keeps the ledger reads every
 * row, and only the ledger's keeper writes. The card processor's webhook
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
