import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { PayloadRequest } from 'payload'

import { getStripeClient } from '@pravahaone/payload-payment/stripe'

import { createPortalEndpoint } from '../src/endpoints/create-portal'

vi.mock('@pravahaone/payload-payment/stripe', async (original) => ({
  ...(await original<typeof import('@pravahaone/payload-payment/stripe')>()),
  getStripeClient: vi.fn(),
}))

const create = vi.fn(
  async (_: { customer: string; locale?: string; return_url: string }) => ({
    url: 'https://billing.example/session',
  }),
)

/** A member whose account has its own customer, asking over these plans. */
const requestOver = (docs: Record<string, unknown>[], body: object = {}) =>
  ({
    data: { locale: 'en', ...body },
    payload: {
      config: {
        custom: {},
        localization: { defaultLocale: 'en', localeCodes: ['en', 'es', 'bn'] },
        serverURL: 'https://site.example',
      },
      find: vi.fn(async () => ({ docs })),
      logger: { error: vi.fn() },
    },
    user: { collection: 'users', id: 7, stripeCustomerId: 'cus_account' },
  }) as unknown as PayloadRequest

describe('the billing portal', () => {
  beforeEach(() => {
    create.mockClear()
    vi.mocked(getStripeClient).mockReturnValue({
      billingPortal: { sessions: { create } },
      subscriptions: { retrieve: async () => ({ customer: 'cus_guest' }) },
    } as never)
  })

  it('opens on the customer of a donation begun as a guest, and comes back to the donations page', async () => {
    const answer = await createPortalEndpoint.handler(
      requestOver([{ status: 'active', processorReference: 'sub_1' }]),
    )
    expect(await answer.json()).toEqual({
      url: 'https://billing.example/session',
    })
    expect(create).toHaveBeenCalledWith({
      customer: 'cus_guest',
      locale: 'en',
      return_url: 'https://site.example/en/account/donations',
    })
  })

  it("speaks the page's language, or the default one where Stripe lacks it", async () => {
    const plan = { status: 'active', processorReference: 'sub_1' }
    for (const locale of ['es', 'bn'])
      await createPortalEndpoint.handler(requestOver([plan], { locale }))
    expect(create.mock.calls.map(([params]) => params.locale)).toEqual([
      'es',
      'en',
    ])
  })

  it('asks for the plan the page names, among the donor’s own', async () => {
    const req = requestOver([], { id: 12 })
    await expect(createPortalEndpoint.handler(req)).rejects.toMatchObject({
      data: { refusal: { key: 'donation.refusals.noRecurringDonation' } },
      status: 404,
    })
    expect(vi.mocked(req.payload.find).mock.calls[0]?.[0].where).toEqual({
      and: [
        { donor: { equals: 7 } },
        { processor: { equals: 'stripe' } },
        { id: { equals: 12 } },
      ],
    })
    expect(create).not.toHaveBeenCalled()
  })
})
