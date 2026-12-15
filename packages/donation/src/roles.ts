import type { DonationAccess } from './options'

/**
 * The capability name for each of the plugin's permissions, for an app that
 * grants access by role.
 */
export const DONATION_PERMISSIONS = {
  manageDonations: 'donation.manageDonations',
  readDonations: 'donation.readDonations',
} as const satisfies Record<keyof DonationAccess, string>
