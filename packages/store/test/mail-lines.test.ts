import { describe, expect, it } from 'vitest'

import { buildMailLines } from '../src/payments/lines'

const lines = {
  subtotal: 6000,
  total: 6840,
  discounts: [
    { kind: 'volume' as const, label: '10% off', amount: 600, percent: 10 },
    { kind: 'coupon' as const, label: 'SPRING', amount: 300 },
  ],
  tax: { amount: 540, included: false, rate: 7.5 },
  shipping: { label: '', amount: 900 },
}

describe("an order's lines, as its mail lists them", () => {
  it('words each row in English', () => {
    expect(buildMailLines(lines, 'en')).toEqual([
      { label: 'Subtotal', amount: 6000 },
      { label: 'Volume discount, 10% off', amount: -600 },
      { label: 'Coupon SPRING', amount: -300 },
      { label: 'Tax (7.5%)', amount: 540 },
      { label: 'Shipping', amount: 900 },
    ])
  })

  it("words each row in the reader's language, its numbers too", () => {
    expect(buildMailLines(lines, 'es')).toEqual([
      { label: 'Subtotal del pedido', amount: 6000 },
      { label: 'Descuento por volumen, 10% menos', amount: -600 },
      { label: 'Cupón SPRING', amount: -300 },
      { label: 'Impuestos (7,5%)', amount: 540 },
      { label: 'Envío', amount: 900 },
    ])
    expect(
      buildMailLines({ tax: { amount: 100, included: true } }, 'es').at(-1),
    ).toEqual({ label: 'Impuestos incluidos', amount: 100 })
  })

  it('writes a rate with every decimal it has, as the amounts are written', () => {
    const taxed = { tax: { amount: 100, included: false, rate: 8.3125 } }
    expect(buildMailLines(taxed, 'en').at(-1)?.label).toBe('Tax (8.3125%)')
    expect(buildMailLines(taxed, 'es').at(-1)?.label).toBe(
      'Impuestos (8,3125%)',
    )
    expect(
      buildMailLines(taxed, 'es', { formatting: 'es-US' }).at(-1)?.label,
    ).toBe('Impuestos (8.3125%)')
  })

  it("keeps the shipping rate's own label, which the editor wrote", () => {
    expect(
      buildMailLines(
        { shipping: { label: 'Doméstico', amount: 400 } },
        'es',
      ).at(-1),
    ).toEqual({ label: 'Doméstico', amount: 400 })
  })
})
