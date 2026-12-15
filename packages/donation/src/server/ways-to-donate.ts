import { isolateObjectProperty } from 'payload'
import type { Endpoint, Payload, PayloadRequest } from 'payload'

import { formatMessage } from '@pravahaone/payload-messaging/server'
import {
  getPaymentInstructions,
  getLocalizedText,
} from '@pravahaone/payload-payment'
import { getDefaultLocale, isSiteLocale } from '@pravahaone/shared/payload'

import type { ProcessingFeeRates } from '../lib/processing-fee'
import type { PaypalByLocationRow, WayToDonateRow } from '../lib/ways-to-donate'
import { getDonationMessages } from '../messages'
import { getDonationOptions } from '../options'
import { LOCATIONS_SLUG } from '../slugs'
import type { LegalEntity, Location } from '../types.fallback'
import { getIssuer } from './issuer'
import { getMainLocation, getLocalizedTaxStatement } from './locations'

/**
 * One way to donate, as the donate page shows it: its sentences and, where it
 * has them, a link, a QR code and a note.
 */
type WayToDonate = {
  /** A payment plugin method, or one of `WAY_TO_DONATE_KINDS`. */
  kind: string
  label: string
  lines: string[]
  link?: string
  note?: string
  qr?: string
}

/** What the donate page shows around its card form. */
export type WaysToDonate = {
  introduction: null | string
  /**
   * The rates a donor donating by card may cover the processor's fee at, as
   * the plugin's `processingFee` option sets them; `null` where it is `false`.
   */
  processingFee: null | ProcessingFeeRates
  /** What the chosen location's legal entity says of its tax status. */
  statement: null | string
  ways: WayToDonate[]
}

type Words = (typeof import('../../messages/en.json'))['donation']['ways']

const said = (value: null | string | undefined): string | undefined =>
  value?.trim() || undefined

/**
 * Returns what a donor with a donor-advised fund is told: to recommend a
 * grant to the legal entity, by its name and tax ID, from a fund at the
 * sponsor where the row names one. `null` where there is no entity to name.
 */
const formatDonorAdvisedFund = (
  name: string | undefined,
  entity: LegalEntity | null,
  words: Words,
  locale: string,
): null | string => {
  const legalName = said(entity?.legalName)
  if (!legalName) return null
  const taxId = said(entity?.taxId)
  const message = name
    ? taxId
      ? words.donorAdvisedFundAt
      : words.donorAdvisedFundAtNoTaxId
    : taxId
      ? words.donorAdvisedFund
      : words.donorAdvisedFundNoTaxId
  return formatMessage(locale, message, {
    legalName,
    ...(name ? { name } : {}),
    ...(taxId ? { taxId } : {}),
  })
}

/**
 * Returns a `waysToDonate` row as the donate page shows it; `null` for a row
 * that gives a donor nothing to act on.
 */
const formatWayToDonate = (
  row: WayToDonateRow,
  words: Words,
  locale: string,
  entity: LegalEntity | null,
  payload: Payload,
): null | WayToDonate => {
  const say = (message: string, values: Record<string, string>) =>
    formatMessage(locale, message, values)
  const label = words.kinds[row.kind]
  const link = said(row.link)
  const note = getLocalizedText(row.note, locale, payload)
  const contact = said(row.contact)
  const name = said(row.name)
  let lines: string[]
  if (row.kind === 'employer-matching') {
    lines = [name ? say(words.matchingOn, { platform: name }) : words.matching]
  } else if (row.kind === 'giving-platform') {
    // Both are checked at start-up.
    if (!link || !name) return null
    lines = [say(words.givingPlatform, { name })]
  } else if (row.kind === 'donor-advised-fund') {
    const line = formatDonorAdvisedFund(name, entity, words, locale)
    if (!line) return null
    lines = [line]
  } else if (row.kind === 'securities') {
    lines = [
      contact ? say(words.securitiesFrom, { contact }) : words.securities,
    ]
  } else {
    lines = [contact ? say(words.bequestFrom, { contact }) : words.bequest]
  }
  const linked =
    row.kind === 'employer-matching' ||
    row.kind === 'giving-platform' ||
    row.kind === 'donor-advised-fund'
  return {
    kind: row.kind,
    label,
    lines,
    ...(linked && link ? { link } : {}),
    ...(note ? { note } : {}),
  }
}

/** The lists of PayPal links whose slugs were checked, each once. */
const checkedLists = new WeakSet<readonly PaypalByLocationRow[]>()

/**
 * Logs each row of `paypalByLocation` whose slug no location has, the
 * first time the list is read: such a row is skipped, since no donor can
 * choose its location.
 */
const logUnknownSlugs = async (
  payload: Payload,
  rows: readonly PaypalByLocationRow[],
  req?: PayloadRequest,
): Promise<void> => {
  if (rows.length === 0 || checkedLists.has(rows)) return
  checkedLists.add(rows)
  const { docs } = await payload.find({
    collection: LOCATIONS_SLUG,
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: { slug: true },
    where: { slug: { in: rows.map((row) => row.location) } },
  })
  const known = new Set((docs as Location[]).map((place) => place.slug))
  rows.forEach((row, index) => {
    if (known.has(row.location)) return
    payload.logger.warn(
      `donation: paypalByLocation[${index}] names ${row.location}, a slug no location has; the row is skipped.`,
    )
  })
}

/**
 * Returns what the donate page shows around its card form, for a reader's
 * locale and the location their donation is for: the introduction, the
 * payment plugin's ways to pay offered for donations, then `waysToDonate`,
 * the `processingFee` rates, and the legal entity's tax statement, so the page
 * agrees with the receipt.
 *
 * With several locations, a check row says to write the location on the memo,
 * and a Zelle row that the donation counts for the main location. A
 * location's `paypalByLocation` link replaces the PayPal row's.
 */
export const waysToDonate = async (
  payload: Payload,
  locale: string,
  locationSlug?: null | string,
  req?: PayloadRequest,
): Promise<WaysToDonate> => {
  const words = (
    (await getDonationMessages(locale)) as { donation: { ways: Words } }
  ).donation.ways

  // An app without locations has one place to donate to, and no choice.
  const hasPlaces = getDonationOptions(payload).places
  const places = hasPlaces
    ? (
        await payload.find({
          collection: LOCATIONS_SLUG,
          depth: 0,
          limit: 0,
          locale: locale as never,
          overrideAccess: true,
          pagination: false,
          req: req && isolateObjectProperty(req, ['fallbackLocale', 'locale']),
          where: { active: { equals: true } },
        })
      ).docs
    : []
  const main = hasPlaces ? await getMainLocation(payload, req) : null
  const chosen =
    (places as Location[]).find((place) => place.slug === locationSlug) ??
    main ??
    null
  const severalPlaces = places.length > 1
  const mainName =
    (places as Location[]).find(
      (place) => String(place.id) === String(main?.id),
    )?.name ?? main?.name

  const options = getDonationOptions(payload)
  if (hasPlaces) await logUnknownSlugs(payload, options.paypalByLocation, req)
  const ownPaypal = said(
    options.paypalByLocation.find(
      (row) => chosen?.slug && row.location === chosen.slug,
    )?.link,
  )

  const toPay = (
    await getPaymentInstructions(payload, locale, req, 'donations')
  ).map((row): WayToDonate => {
    const lines = [...row.lines]
    if (severalPlaces && row.method === 'check') lines.push(words.memo)
    if (severalPlaces && row.method === 'zelle' && mainName) {
      lines.push(
        formatMessage(locale, words.zelleLocation, { location: mainName }),
      )
    }
    const link = row.method === 'paypal' ? (ownPaypal ?? row.link) : row.link
    return {
      kind: row.method,
      label: row.label,
      lines,
      ...(link ? { link } : {}),
      ...(row.note ? { note: row.note } : {}),
      ...(row.qr ? { qr: row.qr } : {}),
    }
  })
  const entity = await getIssuer(payload, chosen?.id ?? null, { locale, req })
  const toDonate = options.waysToDonate.flatMap((row) => {
    const worded = formatWayToDonate(row, words, locale, entity, payload)
    return worded ? [worded] : []
  })

  return {
    introduction:
      getLocalizedText(options.waysToDonateIntroduction, locale, payload) ??
      null,
    processingFee: options.processingFee,
    statement: await getLocalizedTaxStatement(entity, locale),
    ways: [...toPay, ...toDonate],
  }
}

/**
 * The public `GET /api/donations/ways-to-donate?locale=&for=<location slug>`
 * endpoint, which answers what the organization publishes so that people can
 * donate to it.
 */
export const waysToDonateEndpoint: Endpoint = {
  handler: async (req) => {
    const asked = req.searchParams.get('locale')
    const locale = isSiteLocale(req.payload, asked)
      ? asked
      : getDefaultLocale(req.payload)
    // answer: what the organization publishes about donating, built field by field (`WaysToDonate`)
    return Response.json(
      await waysToDonate(req.payload, locale, req.searchParams.get('for'), req),
      { headers: { 'Cache-Control': 'public, max-age=60' } },
    )
  },
  method: 'get',
  path: '/ways-to-donate',
}
