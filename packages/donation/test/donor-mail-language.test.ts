import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Payload, PayloadRequest } from 'payload'

import { resolveEmailTheme } from '@pravahaone/payload-messaging/email'
import { deliverEmail } from '@pravahaone/payload-messaging/server'

import { sendDonationRefundEmail } from '../src/email/refund'
import { donationOptionsStore, resolveDonationOptions } from '../src/options'
import { donationStripeWebhooks } from '../src/stripe/webhooks'

vi.mock('@pravahaone/payload-messaging/server', async (original) => ({
  ...(await original<typeof import('@pravahaone/payload-messaging/server')>()),
  deliverEmail: vi.fn(),
  buildSiteEmailContext: async (_payload: unknown, locale: string) => ({
    site: {
      locale,
      name: 'Example Organization',
      url: 'https://example.com',
    },
    theme: resolveEmailTheme(),
  }),
}))

/**
 * The mails a donor reads besides the receipt, in the donor's language:
 * the words, and the amount and the date as that language writes them in
 * the site's country.
 */

const GIVEN = '2026-12-29T20:00:00.000Z'

/** A site in Spain, in English and Spanish, that takes euros. */
const config = {
  admin: { custom: { country: 'ES' } },
  custom: {},
  localization: { defaultLocale: 'en', localeCodes: ['en', 'es'] },
  routes: { admin: '/admin' },
  serverURL: 'https://example.com',
}
donationOptionsStore.remember(
  config as never,
  resolveDonationOptions({
    access: { manageDonations: () => false, readDonations: () => false },
    currency: 'eur',
  }),
)

/** How Spanish writes an amount in euros, and a day, in Spain. */
const amountInSpanish = (cents: number) =>
  new Intl.NumberFormat('es-ES', { currency: 'EUR', style: 'currency' }).format(
    cents / 100,
  )
const dayInSpanish = new Intl.DateTimeFormat('es-ES', {
  dateStyle: 'long',
  timeZone: 'UTC',
}).format(new Date(GIVEN))

const sent = () => vi.mocked(deliverEmail).mock.calls.map(([, mail]) => mail)

beforeEach(() => {
  vi.mocked(deliverEmail).mockReset()
})

describe('the refund mail, for a reader of Spanish', () => {
  const payload = { config } as unknown as Payload
  const refund = (refundedAmount: number, donor: null | string = null) =>
    sendDonationRefundEmail({
      donation: {
        amount: 123_450,
        currency: 'eur',
        donatedAt: GIVEN,
        donor,
        refundedAmount,
        timezone: 'UTC',
      },
      donorEmail: 'donor@example.org',
      donorMailLocale: 'es',
      donorName: 'A Donor',
      payload,
    })

  it('is written in Spanish, with its amount and day as Spanish writes them', async () => {
    await refund(123_450, '7')
    const [mail] = sent()
    expect(mail!.subject).toBe(
      'Se reembolsó su donación a Example Organization',
    )
    expect(mail!.text).toContain('Estimado/a A Donor:')
    expect(mail!.text).toContain(amountInSpanish(123_450))
    expect(mail!.text).toContain(dayInSpanish)
    expect(mail!.text).toContain('Sus donaciones aparecen en todo momento en')
    expect(mail!.text).toContain('https://example.com/es/account')
  })

  it('says in Spanish what went back of a part, and what stands', async () => {
    await refund(23_450)
    const [mail] = sent()
    expect(mail!.subject).toBe(
      'Se reembolsó parte de su donación a Example Organization',
    )
    expect(mail!.text).toContain(amountInSpanish(23_450))
    expect(mail!.text).toContain(amountInSpanish(100_000))
    expect(mail!.text).toContain(dayInSpanish)
  })
})

describe('the mail of a payment that did not go through, for a reader of Spanish', () => {
  it('is written in Spanish, with its amount as Spanish writes it', async () => {
    const req = {
      payload: {
        config,
        count: async () => ({ totalDocs: 0 }),
        create: async ({ data }: { data: object }) => ({ id: 1, ...data }),
        db: {},
        find: async () => ({ docs: [] }),
        findOne: async () => null,
        kv: { get: async () => null, set: async () => undefined },
        logger: { error: vi.fn(), warn: vi.fn() },
      },
    } as unknown as PayloadRequest
    await donationStripeWebhooks['checkout.session.async_payment_failed']!({
      event: {
        created: Date.parse(GIVEN) / 1000,
        data: {
          object: {
            amount_total: 123_450,
            created: Date.parse(GIVEN) / 1000,
            currency: 'eur',
            customer_details: { email: 'donor@example.org', name: 'A Donor' },
            id: 'cs_1',
            metadata: { locale: 'es', paymentType: 'donation' },
            mode: 'payment',
            payment_intent: 'pi_1',
            payment_status: 'unpaid',
          },
        },
      },
      req,
    } as never)
    const [mail] = sent()
    expect(mail).toMatchObject({ to: 'donor@example.org' })
    expect(mail!.subject).toBe(
      'Su donación a Example Organization no se completó',
    )
    expect(mail!.text).toContain('Estimado/a A Donor:')
    expect(mail!.text).toContain('Su banco devolvió el pago de su donación')
    expect(mail!.text).toContain(amountInSpanish(123_450))
    expect(mail!.text).toContain('https://example.com/es/')
  })
})
