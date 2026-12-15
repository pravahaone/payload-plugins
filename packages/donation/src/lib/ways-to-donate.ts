import type { LocalizedLabel } from '@pravahaone/shared'

/**
 * The kinds of ways to donate that are not ways to pay. None is a donation's
 * `method`: a matched donation arrives as its payer's check or transfer.
 */
export const WAY_TO_DONATE_KINDS = [
  'employer-matching',
  'giving-platform',
  'securities',
  'bequest',
  'donor-advised-fund',
] as const

/** A kind of `WAY_TO_DONATE_KINDS`. */
export type WayToDonateKind = (typeof WAY_TO_DONATE_KINDS)[number]

/**
 * One row of the `waysToDonate` option. `contact` (an email address or a
 * phone) is for `securities` and `bequest`; `name` and `link` for the
 * others: the program, the platform (such as Benevity or PayPal Giving Fund;
 * both required for `giving-platform`) or the fund's sponsor. A `link` starts
 * with `https://`; `note` is a string or a record by locale.
 */
export type WayToDonateRow = {
  contact?: string
  kind: WayToDonateKind
  link?: string
  name?: string
  note?: LocalizedLabel
}

/** A location's own PayPal link, the location named by its slug. */
export type PaypalByLocationRow = { link: string; location: string }

const trimText = (value: string | undefined): string =>
  typeof value === 'string' ? value.trim() : ''

const assertHttpsLink = (at: string, link: string): void => {
  if (link && !/^https:\/\//i.test(link)) {
    throw new Error(`${at}.link must start with https://, not ${link}.`)
  }
}

/** Returns the `waysToDonate` option, each row checked; throws on a bad row. */
export const resolveWaysToDonate = (
  rows: readonly WayToDonateRow[] | undefined,
): WayToDonateRow[] =>
  (rows ?? []).map((row, index) => {
    const at = `donation: waysToDonate[${index}]`
    if (!WAY_TO_DONATE_KINDS.some((kind) => kind === row.kind)) {
      const kinds = WAY_TO_DONATE_KINDS.join(', ')
      throw new Error(`${at}.kind must be one of ${kinds}, not ${row.kind}.`)
    }
    const link = trimText(row.link)
    assertHttpsLink(at, link)
    if (row.kind === 'giving-platform' && !trimText(row.name)) {
      throw new Error(`${at}.name is required for a giving platform.`)
    }
    if (row.kind === 'giving-platform' && !link) {
      throw new Error(`${at}.link is required for a giving platform.`)
    }
    return { ...row }
  })

/**
 * Returns the `paypalByLocation` option with each row checked; throws on a bad
 * row. Whether its slugs name a location is known only once the database is
 * read.
 */
export const resolvePaypalByLocation = (
  rows: readonly PaypalByLocationRow[] | undefined,
): PaypalByLocationRow[] =>
  (rows ?? []).map((row, index) => {
    const at = `donation: paypalByLocation[${index}]`
    if (!trimText(row.location)) {
      throw new Error(`${at}.location must name a location by its slug.`)
    }
    const link = trimText(row.link)
    if (!link) throw new Error(`${at}.link is required.`)
    assertHttpsLink(at, link)
    return { link, location: row.location.trim() }
  })
