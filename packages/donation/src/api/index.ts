/**
 * The browser requests of the donation pages (donate, account, letters and
 * verification), as plain functions with no React. The hooks of the
 * `client/react` entry are built on them.
 * @packageDocumentation
 */
export {
  fetchDonationLocations,
  fetchDonations,
  fetchLatestDonation,
  fetchLetterCode,
  fetchIssuersByLocation,
  fetchLetterLogo,
  openPortal,
  fetchRecurringDonations,
  fetchSignatureStamp,
  fetchSiteName,
  startDonationCheckout,
  fetchWaysToDonate,
  type DonationRow,
  type LetterEntity,
  type LetterRequest,
} from './donations'
