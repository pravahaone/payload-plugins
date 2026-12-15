import { describe, expect, it, vi } from 'vitest'

import { getStripeClient } from '@pravahaone/payload-payment/stripe'

import { getCheckoutState } from '../src/server/checkout-state'

vi.mock('@pravahaone/payload-payment/stripe', async (original) => ({
  ...(await original<typeof import('@pravahaone/payload-payment/stripe')>()),
  getStripeClient: vi.fn(),
}))

// The thank-you page says a receipt is near only where the money is.

const getState = async (session: object | Error, id = 'cs_test_1') => {
  vi.mocked(getStripeClient).mockReturnValue({
    checkout: {
      sessions: {
        retrieve: async () => {
          if (session instanceof Error) throw session
          return session
        },
      },
    },
  } as never)
  return getCheckoutState({ logger: { warn: vi.fn() } } as never, id)
}

describe("a checkout's state on the thank-you page", () => {
  it('is paid for a card and processing for a bank debit', async () => {
    expect(await getState({ payment_status: 'paid', status: 'complete' })).toBe(
      'paid',
    )
    expect(
      await getState({ payment_status: 'unpaid', status: 'complete' }),
    ).toBe('processing')
  })

  it('is unknown for an open session, a failed read or an id that is none', async () => {
    expect(
      await getState({ payment_status: 'unpaid', status: 'open' }),
    ).toBeUndefined()
    expect(await getState(new Error('No such session'))).toBeUndefined()
    expect(
      await getState({ payment_status: 'paid', status: 'complete' }, 'nope'),
    ).toBeUndefined()
  })
})
