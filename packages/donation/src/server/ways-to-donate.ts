import { isolateObjectProperty } from 'payload'
import type { Endpoint, Payload, PayloadRequest } from 'payload'

import { formatMessage } from '@pravahaone/payload-messaging/server'
import {
  PAYMENT_INSTRUCTIONS_SLUG,
  paymentInstructionsFor,
} from '@pravahaone/payload-payment'
import { idOf } from '@pravahaone/shared'
import { defaultLocaleOf, isSiteLocale } from '@pravahaone/shared/payload'

import type { GivingKind } from '../globals/giving'
import type { ProcessingFeeRates } from '../lib/processing-fee'
import { donationMessages } from '../messages'
import { donationOptions } from '../options'
import { LOCATIONS_SLUG } from '../slugs'
import type { Location } from '../types.fallback'
import { readIssuer } from './issuer'
import { readMainLocation, readTaxStatement } from './places'
import {
  processingFeeRatesOf,
  type ProcessingFeeSettings,
} from './processing-fee'

/** One way to donate, as the donate page shows it: sentences, and where they have them a link, a code and a note. */
type WayToDonate = {
  /** A payment method of core's, or one of this module's kinds. */
  kind: string
  label: string
  lines: string[]
  link?: string
  note?: string
  qr?: string
}

/** What the donate page says round its card form. */
export type WaysToDonate = {
  introduction: null | string
  /**
   * The rates a donor giving by card may cover the processor's fee at;
   * `null` where the organization does not offer it.
   */
  processingFee: null | ProcessingFeeRates
  /** What the legal entity behind the chosen location says of its tax status. */
  statement: null | string
  ways: WayToDonate[]
}

type GivingRow = {
  contact?: null | string
  kind?: GivingKind | null
  link?: null | string
  name?: null | string
  note?: null | string
}

type GivingGlobal = {
  givingIntroduction?: null | string
  givingWays?: GivingRow[] | null
  paypalByLocation?: { link?: null | string; location?: unknown }[] | null
  processingFee?: ProcessingFeeSettings
}

type Words = (typeof import('../../messages/en.json'))['donation']['ways']

const said = (value: null | string | undefined): string | undefined =>
  value?.trim() || undefined

/** One of this module's kinds, worded; `null` for a row that says nothing a donor could act on. */
const wordGivingWay = (
  row: GivingRow,
  words: Words,
  locale: string,
): null | WayToDonate => {
  if (!row.kind) return null
  const say = (message: string, values: Record<string, string>) =>
    formatMessage(locale, message, values)
  const label = words.kinds[row.kind]
  const link = said(row.link)
  const note = said(row.note)
  const contact = said(row.contact)
  const name = said(row.name)
  let lines: string[]
  if (row.kind === 'employer-matching') {
    lines = [name ? say(words.matchingOn, { platform: name }) : words.matching]
  } else if (row.kind === 'giving-platform') {
    if (!link) return null
    lines = [say(words.givingPlatform, { name: name ?? 'PayPal Giving Fund' })]
  } else if (row.kind === 'securities') {
    lines = [
      contact ? say(words.securitiesFrom, { contact }) : words.securities,
    ]
  } else {
    lines = [contact ? say(words.bequestFrom, { contact }) : words.bequest]
  }
  const linked =
    row.kind === 'employer-matching' || row.kind === 'giving-platform'
  return {
    kind: row.kind,
    label,
    lines,
    ...(linked && link ? { link } : {}),
    ...(note ? { note } : {}),
  }
}

/**
 * Everything the donate page says round its card form, for a reader and the
 * location their donation is for: the organization's few
 * words, core's ways to pay that are offered for donations, this module's ways
 * to give after them, and what the legal entity behind the location says of
 * its tax status, so the page cannot disagree with the receipt that
 * follows. Two things a donation's page adds to core's rows: where a way to
 * give cannot carry the donor's choice of location, it says how the choice
 * is made (a check's memo) or that there is none to make (Zelle, whose memo
 * is on no bank statement); and a location with a
 * PayPal button of its own gets it.
 */
export const waysToDonate = async (
  payload: Payload,
  locale: string,
  locationSlug?: null | string,
  req?: PayloadRequest,
): Promise<WaysToDonate> => {
  const words = (
    (await donationMessages(locale)) as { donation: { ways: Words } }
  ).donation.ways

  // A site without locations has one place to donate to, and no choice.
  const hasPlaces = donationOptions(payload).places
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
  const main = hasPlaces ? await readMainLocation(payload, req) : null
  const chosen =
    (places as Location[]).find((place) => place.slug === locationSlug) ??
    main ??
    null
  const severalPlaces = places.length > 1
  const mainName =
    (places as Location[]).find(
      (place) => String(place.id) === String(main?.id),
    )?.name ?? main?.name

  const global = (await payload.findGlobal({
    slug: PAYMENT_INSTRUCTIONS_SLUG as never,
    depth: 0,
    locale: locale as never,
    overrideAccess: true,
    req: req && isolateObjectProperty(req, ['fallbackLocale', 'locale']),
  })) as GivingGlobal
  const ownPaypal = said(
    (global.paypalByLocation ?? []).find(
      (row) => chosen && idOf(row.location)?.toString() === String(chosen.id),
    )?.link,
  )

  const toPay = (
    await paymentInstructionsFor(payload, locale, req, 'donations')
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
  const toGive = (global.givingWays ?? []).flatMap((row) => {
    const worded = wordGivingWay(row, words, locale)
    return worded ? [worded] : []
  })

  const entity = await readIssuer(payload, chosen?.id ?? null, { locale, req })
  return {
    introduction: said(global.givingIntroduction) ?? null,
    processingFee: processingFeeRatesOf(global.processingFee),
    statement: await readTaxStatement(entity, locale),
    ways: [...toPay, ...toGive],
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
      : defaultLocaleOf(req.payload)
    // answer: what the organization publishes about donating, built field by field (`WaysToDonate`)
    return Response.json(
      await waysToDonate(req.payload, locale, req.searchParams.get('for'), req),
      { headers: { 'Cache-Control': 'public, max-age=60' } },
    )
  },
  method: 'get',
  path: '/ways-to-donate',
}
