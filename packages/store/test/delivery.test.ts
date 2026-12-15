import { describe, expect, it } from 'vitest'

import { formatDelivery } from '../src/lib/delivery'

const shipped = (to: Record<string, string>) =>
  ({ fulfillmentMethod: 'shipping', shippingAddress: to }) as never

describe("an order's delivery, in one phrase", () => {
  it('names where it is collected, or a fallback', () => {
    const pickup = { fulfillmentMethod: 'pickup' } as never
    expect(formatDelivery(pickup, 'North Branch')).toBe(
      'Collect at North Branch',
    )
    expect(formatDelivery(pickup, null)).toBe('Collect at the chosen location')
  })

  it('names where it is shipped, with the street only when asked', () => {
    const to = {
      country: 'US',
      locality: 'Springfield',
      streetAddress: '1 State St',
    }
    expect(formatDelivery(shipped(to), null)).toBe('Ship to Springfield, US')
    expect(formatDelivery(shipped(to), null, { street: true })).toBe(
      'Ship to 1 State St, Springfield, US',
    )
  })

  it('never ends in nothing', () => {
    expect(formatDelivery(shipped({}), null, { street: true })).toBe(
      'Ship to the address on the order',
    )
  })
})

describe("an order's delivery, in the reader's language", () => {
  it('names where it is collected or shipped in Spanish', () => {
    const pickup = { fulfillmentMethod: 'pickup' } as never
    expect(formatDelivery(pickup, 'North Branch', { locale: 'es' })).toBe(
      'Recoger en North Branch',
    )
    expect(formatDelivery(pickup, null, { locale: 'es' })).toBe(
      'Recoger en el lugar elegido',
    )
    expect(
      formatDelivery(
        shipped({ country: 'US', locality: 'Springfield' }),
        null,
        {
          locale: 'es',
        },
      ),
    ).toBe('Enviar a Springfield, US')
    expect(formatDelivery(shipped({}), null, { locale: 'es' })).toBe(
      'Enviar a la dirección del pedido',
    )
  })
})
