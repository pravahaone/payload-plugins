import { createPublicKey, X509Certificate } from 'node:crypto'
import { unzipSync } from 'fflate'
import { decodeJwt, jwtVerify } from 'jose'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'

import { getReservationEmailMessages } from '../src/email/messages'
import { WALLETS } from '../src/lib/routes'
import { buildApplePass, buildApplePassJson } from '../src/server/wallet/apple'
import { getWalletBadge } from '../src/server/wallet/badges'
import {
  GOOGLE_SAVE_URL,
  computeGoogleClassSuffix,
  buildGoogleSaveUrl,
} from '../src/server/wallet/google'
import type { TicketPass } from '../src/server/wallet/ticket-pass'
import { APPLE_WWDR_G4 } from '../src/server/wallet/wwdr'
import { createTestWalletOptions } from '../src/testing'
import { verifyApplePass } from './verify-apple-pass'

const code = 'RSV-93AF2C1B19FEDCBA-93AF2C1B19'
const pass: TicketPass = {
  code,
  colors: { background: '#fbfcfd', foreground: '#1b1d1f', label: '#595b5d' },
  checkInCode: 'K7Q2MX',
  event: {
    end: '2027-10-05T02:30:00.000Z',
    id: '42',
    start: '2027-10-04T00:30:00.000Z',
    title: 'Morning walk',
  },
  guests: 3,
  holder: 'Mira Rao',
  labels: getReservationEmailMessages('en').labels,
  locale: 'en',
  organization: 'Example Organization',
  scanUrl: `https://example.org/events/check-in/${code}`,
  sessions: [
    {
      end: '2027-10-04T02:30:00.000Z',
      label: 'Morning',
      place: null,
      start: '2027-10-04T00:30:00.000Z',
      text: 'Monday, October 4, 2027 at 6:00 AM',
    },
    {
      end: '2027-10-05T02:30:00.000Z',
      label: null,
      place: 'The garden hall',
      start: '2027-10-05T00:30:00.000Z',
      text: 'Tuesday, October 5, 2027 at 6:00 AM',
    },
  ],
  ticketUrl: `https://example.org/en/events/check-in/${code}?k=a-key`,
  timezone: 'Asia/Kolkata',
  venue: { name: 'The main hall' },
}

let wallet: ReturnType<typeof createTestWalletOptions>
let icon: Buffer

beforeAll(async () => {
  wallet = createTestWalletOptions()
  icon = await sharp({
    create: { background: '#1b1d1f', channels: 4, height: 29, width: 29 },
  })
    .png()
    .toBuffer()
})

describe('the Apple pass', () => {
  it('is the classic event ticket, with the QR the desk scans', () => {
    const json = buildApplePassJson(pass, wallet.apple) as {
      barcodes: { altText: string; format: string; message: string }[]
      eventTicket: Record<string, { key: string; value: string }[]>
      expirationDate: string
      relevantDates: { endDate: string; startDate: string }[]
      semantics: Record<string, string>
      serialNumber: string
    } & Record<string, unknown>
    expect(json.serialNumber).toBe(code)
    expect(json.passTypeIdentifier).toBe('pass.test.pravaha.ticket')
    expect(json).not.toHaveProperty('preferredStyleSchemes')
    expect(json.barcodes).toEqual([
      {
        altText: 'K7Q2MX',
        format: 'PKBarcodeFormatQR',
        message: pass.scanUrl,
        messageEncoding: 'iso-8859-1',
      },
    ])
    expect(json.eventTicket.primaryFields![0]!.value).toBe('Morning walk')
    expect(json.eventTicket.secondaryFields).toEqual([
      {
        key: 'when',
        label: 'When',
        value: 'Morning · Monday, October 4, 2027 at 6:00 AM',
      },
      { key: 'where', label: 'Where', value: 'The main hall' },
    ])
    expect(json.eventTicket.auxiliaryFields![0]!.value).toBe(
      'Mira Rao · 3 guests',
    )
    const back = Object.fromEntries(
      json.eventTicket.backFields!.map((field) => [field.key, field.value]),
    )
    expect(back.sessions).toContain('The garden hall')
    expect(back.checkInCode).toBe('K7Q2MX')
    expect(back.ticket).toBe(pass.ticketUrl)
    // It rises for each session, from two hours before, and grays after the last.
    expect(json.relevantDates).toEqual([
      {
        endDate: '2027-10-04T02:30:00.000Z',
        startDate: '2027-10-03T22:30:00.000Z',
      },
      {
        endDate: '2027-10-05T02:30:00.000Z',
        startDate: '2027-10-04T22:30:00.000Z',
      },
    ])
    expect(json.expirationDate).toBe('2027-10-05T02:30:00.000Z')
    expect(json.semantics).toMatchObject({
      attendeeName: 'Mira Rao',
      eventEndDate: '2027-10-05T02:30:00.000Z',
      eventName: 'Morning walk',
      eventStartDate: '2027-10-04T00:30:00.000Z',
      venueName: 'The main hall',
    })
    expect(json.backgroundColor).toBe('rgb(251, 252, 253)')
  })

  it('is signed by the pass type’s certificate, with the intermediate it carries', () => {
    const files = unzipSync(
      new Uint8Array(buildApplePass(pass, wallet.apple, { 'icon.png': icon })),
    )
    expect(Object.keys(files).sort()).toEqual([
      'icon.png',
      'manifest.json',
      'pass.json',
      'signature',
    ])
    expect(verifyApplePass(files, wallet.apple.wwdr)).toBe(true)
    // Changed after signing, or checked against another authority: refused.
    const changed = {
      ...files,
      'pass.json': new TextEncoder().encode('{"formatVersion":1}'),
    }
    expect(verifyApplePass(changed, wallet.apple.wwdr)).toBe(false)
    expect(verifyApplePass(files, createTestWalletOptions().apple.wwdr)).toBe(
      false,
    )
  })
})

describe('the Google save link', () => {
  it('carries the event as a class and the ticket as its object, signed by the service account', async () => {
    const url = await buildGoogleSaveUrl(pass, wallet.google, {
      logoUrl: 'https://example.org/api/registrations/wallet/icon',
      origin: 'https://example.org',
      secret: 'a-payload-secret',
    })
    expect(url.startsWith(GOOGLE_SAVE_URL)).toBe(true)
    const jwt = url.slice(GOOGLE_SAVE_URL.length)
    const { payload: claims } = await jwtVerify(
      jwt,
      createPublicKey(wallet.google.serviceAccount.privateKey),
      { audience: 'google', issuer: wallet.google.serviceAccount.clientEmail },
    )
    expect(claims.typ).toBe('savetowallet')
    expect(claims.origins).toEqual(['https://example.org'])
    const { eventTicketClasses, eventTicketObjects } = claims.payload as {
      eventTicketClasses: Record<string, unknown>[]
      eventTicketObjects: Record<string, unknown>[]
    }
    const [eventClass] = eventTicketClasses
    const [ticket] = eventTicketObjects
    const classId = `${wallet.google.issuerId}.${computeGoogleClassSuffix('a-payload-secret', '42', 'en')}`
    expect(eventClass).toMatchObject({
      dateTime: {
        end: '2027-10-05T08:00:00.000+05:30',
        start: '2027-10-04T06:00:00.000+05:30',
      },
      eventName: { defaultValue: { language: 'en', value: 'Morning walk' } },
      id: classId,
      issuerName: 'Example Organization',
      logo: {
        sourceUri: { uri: 'https://example.org/api/registrations/wallet/icon' },
      },
      venue: {
        name: { defaultValue: { language: 'en', value: 'The main hall' } },
      },
    })
    expect(ticket).toMatchObject({
      barcode: {
        alternateText: 'K7Q2MX',
        type: 'QR_CODE',
        value: pass.scanUrl,
      },
      classId,
      id: `${wallet.google.issuerId}.${code}`,
      state: 'ACTIVE',
      ticketHolderName: 'Mira Rao',
    })
  })

  it('names the event’s class by a key of its own, never by its id, one per language', () => {
    const suffix = computeGoogleClassSuffix('a-payload-secret', '42', 'en')
    expect(suffix).toMatch(/^event-[0-9a-f]{24}$/)
    expect(suffix).not.toContain('42')
    expect(computeGoogleClassSuffix('a-payload-secret', '42', 'hi')).not.toBe(
      suffix,
    )
    expect(computeGoogleClassSuffix('another-secret', '42', 'en')).not.toBe(
      suffix,
    )
  })

  it('has no logo where the site is not public HTTPS', async () => {
    const url = await buildGoogleSaveUrl(pass, wallet.google, {
      origin: 'http://localhost:3000',
      secret: 'a-payload-secret',
    })
    const claims = decodeJwt(url.slice(GOOGLE_SAVE_URL.length)) as {
      payload: { eventTicketClasses: Record<string, unknown>[] }
    }
    expect(claims.payload.eventTicketClasses[0]).not.toHaveProperty('logo')
  })

  it('gives the event on the venue’s clock with its offset, and UTC’s with UTC', async () => {
    const getClass = async (timezone: string) => {
      const url = await buildGoogleSaveUrl(
        { ...pass, timezone },
        wallet.google,
        {
          origin: 'https://example.org',
          secret: 'a-payload-secret',
        },
      )
      return (
        decodeJwt(url.slice(GOOGLE_SAVE_URL.length)) as {
          payload: { eventTicketClasses: { dateTime: unknown }[] }
        }
      ).payload.eventTicketClasses[0]!.dateTime
    }
    expect(await getClass('America/Chicago')).toEqual({
      end: '2027-10-04T21:30:00.000-05:00',
      start: '2027-10-03T19:30:00.000-05:00',
    })
    expect(await getClass('UTC')).toEqual({
      end: '2027-10-05T02:30:00.000+00:00',
      start: '2027-10-04T00:30:00.000+00:00',
    })
  })
})

describe('the wallets’ own badges', () => {
  it('are each maker’s art in the reader’s language where the pack draws it, else English', () => {
    const english = getWalletBadge('apple', 'en')
    expect(getWalletBadge('apple', 'hi').svg).not.toBe(english.svg)
    expect(getWalletBadge('apple', 'ta').svg).toBe(english.svg)
    expect(getWalletBadge('apple', 'bn').svg).toBe(english.svg)
    expect(getWalletBadge('google', 'bn').svg).not.toBe(
      getWalletBadge('google', 'en').svg,
    )
    expect(getWalletBadge('google', 'te').svg).toBe(
      getWalletBadge('google', 'en').svg,
    )
    for (const which of WALLETS) {
      for (const locale of ['bn', 'en', 'es', 'fr', 'hi', 'ta', 'te']) {
        const badge = getWalletBadge(which, locale)
        expect(badge.svg.startsWith('<svg')).toBe(true)
        expect(badge.svg).not.toMatch(/<script|<foreignObject|href="http/i)
        expect(badge.width).toBeGreaterThan(badge.height)
      }
    }
  })
})

describe('Apple’s WWDR intermediate the module ships', () => {
  it('is G4 under Apple Root CA, and is renewed here a year before it runs out', () => {
    const cert = new X509Certificate(APPLE_WWDR_G4)
    expect(cert.subject).toContain(
      'CN=Apple Worldwide Developer Relations Certification Authority',
    )
    expect(cert.subject).toContain('OU=G4')
    expect(cert.issuer).toContain('CN=Apple Root CA')
    expect(cert.fingerprint256).toBe(
      'EA:47:57:88:55:38:DD:8C:B5:9F:F4:55:6F:67:60:87:D8:3C:85:E7:09:02:C1:22:E4:2C:08:08:B5:BC:E1:4C',
    )
    // Fails a year before it expires, so the next one ships before passes stop.
    const yearAhead = Date.now() + 365 * 24 * 60 * 60 * 1000
    expect(new Date(cert.validTo).getTime()).toBeGreaterThan(yearAhead)
  })

  it('is what a pass signed with no intermediate of the app’s carries', () => {
    const files = unzipSync(
      new Uint8Array(
        buildApplePass(
          pass,
          { ...wallet.apple, wwdr: undefined },
          { 'icon.png': icon },
        ),
      ),
    )
    expect(files.signature).toBeDefined()
  })
})
