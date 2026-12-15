import { describe, expect, it } from 'vitest'

import type { Config } from 'payload'

import { paymentPlugin } from '../src'
import { resolvePaymentOptions, type PaymentOptions } from '../src/options'

const access = {
  managePaymentInstructions: () => false,
  reconcilePayments: () => false,
}

/** The options with these ways to pay, resolved as the plugin resolves them. */
const resolve = (waysToPay: unknown[], defaultLocale?: string) =>
  resolvePaymentOptions(
    { access, waysToPay } as unknown as PaymentOptions,
    defaultLocale,
  )

describe('the ways to pay, an option of the plugin', () => {
  it('are none unless the site lists some', () => {
    expect(resolvePaymentOptions({ access }).waysToPay).toEqual([])
  })

  it('are kept in the order the site lists them', () => {
    const ways = [
      { method: 'check', payee: 'Example Organization' },
      {
        link: 'https://paypal.example/donate',
        method: 'paypal',
        offeredFor: ['donations'],
      },
      { method: 'other', name: { en: 'Bill pay', es: 'Pago de facturas' } },
      { method: 'other', name: 'Stock' },
    ]
    expect(resolve(ways).waysToPay).toEqual(ways)
  })

  it('keep no bank account details unless the site publishes them', () => {
    const bank = {
      accountName: 'Example Organization',
      accountNumber: '000123456789',
      bankName: 'Example Bank',
      method: 'bank-transfer',
      routingNumber: '011000015',
      swift: 'EXAMPLEXX',
    }
    for (const bankDetails of [undefined, 'on-request']) {
      expect(resolve([{ ...bank, bankDetails }]).waysToPay[0]).toEqual({
        method: 'bank-transfer',
        ...(bankDetails ? { bankDetails } : {}),
      })
    }
    expect(
      resolve([{ ...bank, bankDetails: 'published' }]).waysToPay[0],
    ).toEqual({ ...bank, bankDetails: 'published' })
  })

  it.each([
    [
      'a method the plugin does not know',
      [{ method: 'barter' }],
      /waysToPay\[0\]\.method/,
    ],
    [
      'a card, which is the processor',
      [{ method: 'card' }],
      /waysToPay\[0\]\.method/,
    ],
    [
      'a purpose the plugin does not know',
      [{ method: 'cash', offeredFor: ['rent'] }],
      /waysToPay\[0\]\.offeredFor/,
    ],
    [
      'a second row for a named method',
      [{ method: 'check' }, { method: 'check', payee: 'Another' }],
      /waysToPay\[1\]/,
    ],
    [
      'a link that is not https',
      [{ link: 'http://paypal.example/x', method: 'paypal' }],
      /waysToPay\[0\]\.link/,
    ],
    [
      'a code to scan that is neither https nor a path of the site',
      [{ handle: 'pay@example.org', method: 'zelle', qr: 'zelle.png' }],
      /waysToPay\[0\]\.qr/,
    ],
    [
      'a way of giving bank details the plugin does not know',
      [{ bankDetails: 'secret', method: 'bank-transfer' }],
      /waysToPay\[0\]\.bankDetails/,
    ],
    [
      'a Zelle row with no address and no code',
      [{ method: 'zelle' }],
      /waysToPay\[0\]/,
    ],
    ['a PayPal row with no link', [{ method: 'paypal' }], /waysToPay\[0\]/],
    [
      'an own method with no name in the default language',
      [{ method: 'other', name: { es: 'Pago de facturas' } }],
      /waysToPay\[0\]\.name/,
    ],
  ])('refuse %s at start-up', (_, ways, message) => {
    expect(() => resolve(ways)).toThrow(message)
  })

  it('allow several own methods and a check row with nothing typed', () => {
    expect(() =>
      resolve([
        { method: 'check' },
        { method: 'other', name: 'Bill pay' },
        { method: 'other', name: 'Stock' },
        { method: 'zelle', qr: '/zelle.png' },
      ]),
    ).not.toThrow()
  })

  it('read the default language from the site when the plugin runs', async () => {
    const plugin = paymentPlugin({
      access,
      waysToPay: [{ method: 'other', name: { en: 'Bill pay' } }],
    } as unknown as PaymentOptions)
    const app = (defaultLocale: string) =>
      ({
        collections: [{ slug: 'users', auth: true, fields: [] }],
        localization: { defaultLocale, locales: ['en', 'es'] },
      }) as unknown as Config
    await expect(plugin(app('en'))).resolves.toBeDefined()
    await expect(plugin(app('es'))).rejects.toThrow(/waysToPay\[0\]\.name/)
  })
})

describe('the payment plugin', () => {
  it('adds no global, and needs no upload collection', async () => {
    const config = await paymentPlugin({ access })({
      collections: [{ slug: 'users', auth: true, fields: [] }],
    } as unknown as Config)
    expect((config.globals ?? []).map(({ slug }) => slug)).toEqual([])
  })
})
