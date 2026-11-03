/**
 * The browser requests of the donation pages (donate, account, letters and
 * verification), as plain functions with no React. The hooks of the
 * `client/react` entry are built on them.
 * @packageDocumentation
 */
export {
  donationPlaces,
  donationsOf,
  latestDonation,
  letterCode,
  letterIdentities,
  letterLogo,
  openPortal,
  recurringDonations,
  signatureStamp,
  siteName,
  startCheckout,
  verifyLetterCode,
  waysToDonate,
  type DonationRow,
  type LetterEntity,
  type LetterRequest,
} from './donations'
