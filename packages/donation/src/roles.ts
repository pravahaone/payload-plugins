import type { DonationAccess } from './options'

/**
 * What a Pravaha site passes to `fromRoles` as `access`: the capability
 * that answers each of the module's permissions.
 */
export const DONATION_PERMISSIONS = {
  manageDonations: 'donation.manageDonations',
  readDonations: 'donation.readDonations',
} as const satisfies Record<keyof DonationAccess, string>
