import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Payload } from 'payload'

import type { AppMessages } from '@pravahaone/payload-messaging'
import { resolveEmailTheme } from '@pravahaone/payload-messaging/email'
import { deliverEmail } from '@pravahaone/payload-messaging/server'

import english from '../messages/receipt/en.json' with { type: 'json' }
import { sendDonationReceiptEmail } from '../src/email/receipt'
import { donationOptionsStore, resolveDonationOptions } from '../src/options'

/** The app's own strings, as the messaging plugin's `messages` holds them. */
let appMessages: AppMessages = {}

vi.mock('@pravahaone/payload-messaging/server', async (original) => ({
  ...(await original<typeof import('@pravahaone/payload-messaging/server')>()),
  deliverEmail: vi.fn(),
  buildSiteEmailContext: async (_payload: unknown, locale: string) => ({
    messages: appMessages,
    site: {
      locale,
      name: 'Example Organization',
      url: 'https://example.com',
    },
    theme: resolveEmailTheme(),
  }),
}))

/**
 * The receipt is a tax document: it is written whole in one language. The
 * plugin ships its words in English only; an app adds a language whose
 * wording it has had checked, and a language with none, or with some
 * missing, gets the receipt in English.
 */

const GIVEN = '2026-12-10T18:00:00.000Z'

/** A site in the United States, in English and Spanish. */
const config = {
  admin: { custom: { country: 'US' } },
  custom: {},
  localization: { defaultLocale: 'en', localeCodes: ['en', 'es'] },
  routes: { admin: '/admin' },
  serverURL: 'https://example.com',
}
donationOptionsStore.remember(config as never, {
  ...resolveDonationOptions({
    access: { manageDonations: () => false, readDonations: () => false },
    currency: 'usd',
    receipt: {
      issuer: {
        legalName: 'Example Organization, Inc.',
        religiousBenefitsOnly: true,
        taxId: '12-3456789',
        taxStatus: 'us-501c3',
      },
    },
  }),
  // A site without the location plugin: the issuer above receipts.
  places: false,
})
const payload = { config } as unknown as Payload

type Words = { [key: string]: string | Words }

/** Every message of a set, each with what it becomes. */
const mapWords = (words: Words, change: (message: string) => string): Words =>
  Object.fromEntries(
    Object.entries(words).map(([key, value]) => [
      key,
      typeof value === 'string' ? change(value) : mapWords(value, change),
    ]),
  )

/** Every message of a set. */
const getMessagesFor = (words: Words): string[] =>
  Object.values(words).flatMap((value) =>
    typeof value === 'string' ? [value] : getMessagesFor(value),
  )

/** A message's words, outside its `{arguments}`. */
const getWords = (message: string): string[] =>
  message
    .split(/\{[^}]*\}/)
    .map((piece) => piece.trim())
    .filter((piece) => /[a-z]{3}/i.test(piece))

/**
 * A complete set for Spanish as an app would give it. It is the English set
 * in capitals, so that a word the receipt took from anywhere else shows.
 */
const spanish = mapWords(english, (message) =>
  message.replace(
    /(^|\})([^{]*)/g,
    (_, brace: string, text: string) => `${brace}${text.toUpperCase()}`,
  ),
)

/** The same set with one message missing. */
const { heading: _heading, ...incompleteSpanish } = spanish

const receipt = async (donation: Record<string, unknown> = {}) => {
  vi.mocked(deliverEmail).mockReset()
  await sendDonationReceiptEmail({
    donation: {
      amount: 2500,
      coveredFee: 100,
      currency: 'usd',
      donatedAt: GIVEN,
      donor: '7',
      givenWith: 'Stay',
      givenWithValue: 8000,
      timezone: 'UTC',
      ...donation,
    } as never,
    donorEmail: 'donor@example.org',
    donorMailLocale: 'es',
    donorName: 'A Donor',
    payload,
  })
  const [, mail] = vi.mocked(deliverEmail).mock.calls[0]!
  return mail as { html: string; subject: string; text: string }
}

/** Each English word of the set that a mail holds. */
const englishIn = (text: string): string[] =>
  getMessagesFor(english)
    .flatMap(getWords)
    .filter((words) => text.includes(words))

const inEnglish = async () => {
  const mail = await receipt()
  expect(mail.subject).toBe(
    'Thank you for your donation to Example Organization',
  )
  expect(mail.text).toContain(
    'Thank you for your generous donation of $25.00 on December 10, 2026.',
  )
  expect(mail.text).toContain(
    'Example Organization, Inc. is a 501(c)(3) tax-exempt organization (EIN 12-3456789).',
  )
  expect(mail.text).toContain(
    'No goods or services were provided in exchange for these contributions, except for intangible religious benefits, if any.',
  )
  expect(mail.html).toMatch(/<html[^>]* lang="en"/)
  // Nothing of the app's own Spanish (the text part prints the heading
  // in capitals itself).
  expect(mail.text).not.toMatch(/GENEROUS|TAX-EXEMPT|NO GOODS/)
}

beforeEach(() => {
  appMessages = {}
})

describe('the receipt, for a reader of Spanish', () => {
  it('is written whole in English when the app has no Spanish receipt', async () => {
    await inEnglish()
  })

  it('is written whole in Spanish when the app gives all of its words', async () => {
    appMessages = { email: { es: { donation: { receipt: spanish } } } }
    const mail = await receipt()
    expect(englishIn(mail.text)).toEqual([])
    expect(englishIn(mail.subject)).toEqual([])
    expect(mail.subject).toBe(
      'THANK YOU FOR YOUR DONATION TO Example Organization',
    )
    // Its tax lines are the app's, not the page's Spanish.
    expect(mail.text).toContain(
      'Example Organization, Inc. IS A 501(C)(3) TAX-EXEMPT ORGANIZATION (EIN 12-3456789).',
    )
    expect(mail.text).toContain('NO GOODS OR SERVICES WERE PROVIDED')
    expect(mail.text).not.toContain('sección 501(c)(3)')
    // Its day and amounts as Spanish writes them in the site's country.
    const day = new Intl.DateTimeFormat('es-US', {
      dateStyle: 'long',
      timeZone: 'UTC',
    }).format(new Date(GIVEN))
    const amount = new Intl.NumberFormat('es-US', {
      currency: 'USD',
      style: 'currency',
    }).format(25)
    expect(mail.text).toContain(`${amount} ON ${day}`)
    expect(mail.html).toMatch(/<html[^>]* lang="es"/)
    // The account link stays in the reader's language.
    expect(mail.text).toContain('https://example.com/es/account')
  })

  it('names a fund that receipts a donation in the app’s words too', async () => {
    appMessages = { email: { es: { donation: { receipt: spanish } } } }
    const mail = await receipt({ receiptedBy: 'donor-advised-fund' })
    expect(englishIn(mail.text)).toEqual([])
    expect(mail.text).toContain('A DONOR-ADVISED FUND')
  })

  it('is written whole in English when the app’s Spanish lacks a word', async () => {
    appMessages = {
      email: { es: { donation: { receipt: incompleteSpanish } } },
    }
    await inEnglish()
  })
})
