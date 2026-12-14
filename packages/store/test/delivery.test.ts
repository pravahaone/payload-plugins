import { describe, expect, it } from 'vitest'

import { deliveryPhrase } from '../src/lib/delivery'

const shipped = (to: Record<string, string>) =>
  ({ fulfillmentMethod: 'shipping', shippingAddress: to }) as never

describe("an order's delivery, in one phrase", () => {
  it('names where it is collected, or a fallback', () => {
    const pickup = { fulfillmentMethod: 'pickup' } as never
    expect(deliveryPhrase(pickup, 'North Branch')).toBe(
      'Collect at North Branch',
    )
    expect(deliveryPhrase(pickup, null)).toBe('Collect at the chosen location')
  })

  it('names where it is shipped, with the street only when asked', () => {
    const to = {
      addressLine1: '1 State St',
      city: 'Springfield',
      country: 'US',
    }
    expect(deliveryPhrase(shipped(to), null)).toBe('Ship to Springfield, US')
    expect(deliveryPhrase(shipped(to), null, { street: true })).toBe(
      'Ship to 1 State St, Springfield, US',
    )
  })

  it('never ends in nothing', () => {
    expect(deliveryPhrase(shipped({}), null, { street: true })).toBe(
      'Ship to the address on the order',
    )
  })
})

describe("an order's delivery, in the reader's language", () => {
  it('names where it is collected or shipped in Spanish', () => {
    const pickup = { fulfillmentMethod: 'pickup' } as never
    expect(deliveryPhrase(pickup, 'North Branch', { locale: 'es' })).toBe(
      'Recoger en North Branch',
    )
    expect(deliveryPhrase(pickup, null, { locale: 'es' })).toBe(
      'Recoger en el lugar elegido',
    )
    expect(
      deliveryPhrase(shipped({ city: 'Springfield', country: 'US' }), null, {
        locale: 'es',
      }),
    ).toBe('Enviar a Springfield, US')
    expect(deliveryPhrase(shipped({}), null, { locale: 'es' })).toBe(
      'Enviar a la dirección del pedido',
    )
  })
})
