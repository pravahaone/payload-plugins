import type { ProcessingFeeRates } from '@pravahaone/payload-donation/lib'
import {
  getApiRoute,
  getBrowserZone,
  fetchDocuments,
  fetchJson,
  postJson,
  type Outcome,
} from '@pravahaone/shared'

/** Returns the redirect the server answered with, or its refusal. */
const getRedirect = (
  sent: Outcome<Refused>,
): { ok: boolean; refused?: Refused; url?: string } =>
  sent.ok && sent.result?.url
    ? { ok: true, url: sent.result.url }
    : { ok: false, refused: (sent.ok ? sent.result : sent.refused) as Refused }

/** What a refused request answered with, as the refusal helpers read it. */
export type Refused = { url?: string } & Record<string, unknown>

/** A location a donation can be for, as the public list gives it. */
export type DonationLocation = {
  main?: boolean | null
  name: string
  slug: string
}

/** One way to donate, as the ways-to-donate endpoint words it. */
type WayToDonate = {
  kind: string
  label: string
  lines: string[]
  link?: string
  note?: string
  qr?: string
}

export type WaysToDonate = {
  introduction: null | string
  /** The fee rates a donor may cover; `null` where the fee is not offered. */
  processingFee: null | ProcessingFeeRates
  statement: null | string
  ways: WayToDonate[]
}

/** A donation as the account's list reads it, at depth 0. */
export type DonationRow = {
  amount: number
  /** Of the amount, what the donor added to cover the processor's fee. */
  coveredFee?: null | number
  currency: string
  donatedAt: string
  /** What the donation came with; `givenWithValue` is its estimated value. */
  givenWith?: null | string
  givenWithValue?: null | number
  id: number | string
  /** The location the donation is for, as its id. */
  location?: null | number | string
  method: string
  /** Who gives the donor the tax receipt; absent means the organization. */
  receiptedBy?: 'donor-advised-fund' | 'giving-platform' | 'organization' | null
  receiptedByName?: null | string
  /** The id of the legal entity entered; empty means the location's. */
  receiptingEntity?: null | number | string
  /** Of the amount, what went back to the donor. */
  refundedAmount?: null | number
  status: 'completed' | 'disputed' | 'failed' | 'refunded'
  /** Where it was made, an IANA zone, which its day is read in. */
  timezone?: null | string
}

/** A recurring donation as the account reads it, at depth 0. */
export type RecurringDonationRow = {
  amount: number
  /** When its cancelling was asked; it may run to the end of its period. */
  canceledAt?: null | string
  currency: string
  id: number | string
  interval: 'month' | 'year'
  processor: string
  status: string
}

/** A legal entity as the letter identities give it. */
export type LetterEntity = {
  acknowledgment: null | string
  taxId: null | string
  id: string
  legalName: string
  mailingAddress?: {
    country?: null | string
    extendedAddress?: null | string
    locality?: null | string
    postalCode?: null | string
    region?: null | string
    streetAddress?: null | string
  } | null
  signatoryName: null | string
  signatoryTitle: null | string
}

/**
 * Whose letterhead a donation's letter carries: each location's legal entity,
 * worked out on the server, and the one a donation with no location falls to.
 * An app with no legal entity on file has none, and its letters go out under
 * the app's name.
 */
export type LetterIdentities = {
  entities: LetterEntity[]
  fallbackEntity: null | string
  locations: { entity: null | string; id: string; name: string }[]
}

/**
 * Which letter a code or a stamp is for; an annual letter is per legal entity
 * per year.
 */
export type LetterRequest =
  | { donationId: string; type: 'donation' }
  | { entityId: null | string; type: 'annual'; year: number }

const letterParams = (request: LetterRequest): URLSearchParams =>
  request.type === 'donation'
    ? new URLSearchParams({ id: request.donationId, type: 'donation' })
    : new URLSearchParams({
        ...(request.entityId ? { entity: request.entityId } : {}),
        type: 'annual',
        year: String(request.year),
      })

/** The logo as the letterhead prints it, rasterized by the server. */
export type LetterLogo = { dataUrl: string; height: number; width: number }

/**
 * Fetches the active locations a donation may be for, in the panel's order,
 * named in the page's language.
 */
export const fetchDonationLocations = async ({
  locale,
}: {
  locale: string
}): Promise<DonationLocation[]> => {
  const params = new URLSearchParams({
    depth: '0',
    limit: '0',
    locale,
    'select[main]': 'true',
    'select[name]': 'true',
    'select[slug]': 'true',
    sort: '_order',
    'where[active][equals]': 'true',
  })
  const places = await fetchDocuments<DonationLocation>(
    `/locations?${params.toString()}`,
  )
  return (places ?? []).filter((place) => place.slug)
}

/**
 * Fetches what the organization says of donating, for the chosen location, in
 * the page's language.
 */
export const fetchWaysToDonate = async ({
  locale,
  location,
}: {
  locale: string
  location?: null | string
}): Promise<null | WaysToDonate> => {
  const params = new URLSearchParams({ locale })
  if (location) params.set('for', location)
  return fetchJson<WaysToDonate>(
    `/donations/ways-to-donate?${params.toString()}`,
  )
}

/**
 * Starts a card donation at Stripe's hosted checkout and answers its URL,
 * sending the browser's time zone, which the donation's day is read in. A
 * refusal comes back as Payload's error body, for the page to word.
 */
export const startDonationCheckout = async (args: {
  amount: number
  /** A signed-out visitor's captcha token; a signed-in donor sends none. */
  captchaToken?: null | string
  /** Whether the donor adds the processor's fee; the server works it out. */
  coverFee?: boolean
  frequency: 'monthly' | 'one-time'
  locale: string
  location?: null | string
}): Promise<{ ok: boolean; refused?: Refused; url?: string }> => {
  const { captchaToken, location, ...rest } = args
  return getRedirect(
    await postJson<Refused>(
      '/donations/checkout',
      'POST',
      {
        ...rest,
        ...(location ? { location } : {}),
        timezone: getBrowserZone(),
      },
      { headers: captchaToken ? { 'x-captcha-response': captchaToken } : {} },
    ),
  )
}

/**
 * Fetches a donor's recurring donations, newest first. It asks by donor:
 * whoever reads every donation would otherwise be answered with everybody's.
 */
export const fetchRecurringDonations = async (
  donorId: string,
): Promise<RecurringDonationRow[]> => {
  const params = new URLSearchParams({
    depth: '0',
    limit: '0',
    sort: '-createdAt',
    'where[donor][equals]': donorId,
  })
  const rows = await fetchDocuments<RecurringDonationRow>(
    `/recurring-donations?${params.toString()}`,
  )
  if (!rows) throw new Error('recurring donations: request failed')
  return rows
}

/**
 * Opens Stripe's billing portal for one of the signed-in donor's recurring
 * donations.
 */
export const openPortal = async (args: {
  /** The recurring donation to manage; none is the donor's active one. */
  id?: number | string
  locale: string
}): Promise<{ ok: boolean; refused?: Refused; url?: string }> => {
  return getRedirect(
    await postJson<Refused>('/recurring-donations/portal', 'POST', args),
  )
}

/**
 * Fetches a donor's donations of every status, newest first. It asks by
 * donor, as {@link fetchRecurringDonations} does.
 */
export const fetchDonations = async (
  donorId: string,
): Promise<DonationRow[]> => {
  const params = new URLSearchParams({
    depth: '0',
    limit: '0',
    sort: '-donatedAt',
    'where[donor][equals]': donorId,
  })
  const rows = await fetchDocuments<DonationRow>(
    `/donations?${params.toString()}`,
  )
  if (!rows) throw new Error('donations: request failed')
  return rows
}

/** Fetches whether a donor has a completed donation, and the latest date. */
export const fetchLatestDonation = async (
  donorId: string,
): Promise<{ donatedAt: null | string; has: boolean }> => {
  const params = new URLSearchParams({
    depth: '0',
    limit: '1',
    'select[donatedAt]': 'true',
    sort: '-donatedAt',
    'where[donor][equals]': donorId,
    'where[status][equals]': 'completed',
  })
  const data = await fetchJson<{
    docs?: { donatedAt?: null | string }[]
    totalDocs?: number
  }>(`/donations?${params.toString()}`)
  if (!data) throw new Error('donations: request failed')
  return {
    donatedAt: data.docs?.[0]?.donatedAt ?? null,
    has: (data.totalDocs ?? 0) > 0,
  }
}

/**
 * Fetches the app's name, the `site-identity` global's `siteName`, for the
 * letters.
 */
export const fetchSiteName = async (): Promise<null | string> => {
  const siteIdentity = await fetchJson<{ siteName?: string }>(
    '/globals/site-identity?depth=0',
  )
  return siteIdentity?.siteName || null
}

/** Fetches whose letterhead each of the donor's letters carries. */
export const fetchIssuersByLocation =
  async (): Promise<null | LetterIdentities> => {
    return fetchJson<LetterIdentities>('/donation-letters/identities')
  }

/** Fetches the verification code the server issues for a letter. */
export const fetchLetterCode = async (
  request: LetterRequest,
): Promise<string> => {
  const data = await fetchJson<{ code: string }>(
    `/donation-letters/code?${letterParams(request).toString()}`,
  )
  if (!data) throw new Error('letter code: request failed')
  return data.code
}

/**
 * Fetches the signature stamp for a letter, as a data URL; `null` when the
 * letter has none.
 */
export const fetchSignatureStamp = async (
  request: LetterRequest,
): Promise<null | string> => {
  const data = await fetchJson<{ dataUrl?: string }>(
    `/donation-letters/signature-stamp?${letterParams(request).toString()}`,
  )
  return data?.dataUrl ?? null
}

/** Fetches the logo for the letterhead; `null` when there is none. */
export const fetchLetterLogo = async (): Promise<null | LetterLogo> => {
  return fetchJson<LetterLogo>('/donation-letters/logo')
}

/**
 * Fetches what the verification page shows for a printed code: valid or not,
 * and the record when valid. A refused code (a code nobody issued) is not
 * valid.
 */
export const fetchLetterVerification = async (
  code: string,
): Promise<Record<string, unknown> & { valid: boolean }> => {
  const response = await fetch(
    `${getApiRoute()}/donation-letters/verify?code=${encodeURIComponent(code)}`,
  )
  if (!response.ok) return { valid: false }
  return (await response.json()) as Record<string, unknown> & {
    valid: boolean
  }
}
