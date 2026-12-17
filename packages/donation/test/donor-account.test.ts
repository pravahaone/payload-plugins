import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Payload, PayloadRequest } from 'payload'

import { getStripeClient } from '@pravahaone/payload-payment/stripe'

import { createDonationsAccess } from '../src/access/predicates'
import { createPortalEndpoint } from '../src/endpoints/create-portal'
import { donationLetterEndpoints } from '../src/endpoints/letter'
import { donationOptionsStore, resolveDonationOptions } from '../src/options'

vi.mock('@pravahaone/payload-payment/stripe', async (original) => ({
  ...(await original<typeof import('@pravahaone/payload-payment/stripe')>()),
  getStripeClient: vi.fn(),
}))

/**
 * A donor is the account of the collection donors are kept in. On a site
 * with a second auth collection (`admins` beside the donors' `users`) and
 * number ids, Postgres's default, admin 3 is not donor 3.
 */

/** A site whose donors are `users`; its admins are another collection. */
const config = { custom: {}, serverURL: 'https://site.example' }
donationOptionsStore.remember(config as never, {
  ...resolveDonationOptions({
    access: { manageDonations: () => false, readDonations: () => false },
    currency: 'usd',
  }),
  places: false,
})

/** Admin 3, signed in from the `admins` collection, with no donor powers. */
const adminThree = { collection: 'admins', id: 3 }

const create = vi.fn(async () => ({ url: 'https://billing.example/session' }))

beforeEach(() => {
  create.mockClear()
  vi.mocked(getStripeClient).mockReturnValue({
    billingPortal: { sessions: { create } },
    subscriptions: { retrieve: async () => ({ customer: 'cus_donor_3' }) },
  } as never)
})

describe('a user of another auth collection with the same id as a donor', () => {
  it('does not read the donor’s donations', async () => {
    const read = createDonationsAccess('donor').read!
    const answer = await read({
      req: { payload: { config } as unknown as Payload, user: adminThree },
    } as never)
    expect(answer).toBe(false)
  })

  it('does not open the donor’s billing portal', async () => {
    // Donor 3 (in `users`) has an active monthly gift.
    const find = vi.fn(async ({ where }: { where: unknown }) => ({
      docs: JSON.stringify(where).includes('{"donor":{"equals":3}}')
        ? [{ processorReference: 'sub_donor_3', status: 'active' }]
        : [],
    }))
    const req = {
      data: { locale: 'en' },
      payload: { config, find, logger: { error: vi.fn() } },
      user: adminThree,
    } as unknown as PayloadRequest
    const opened = await Promise.resolve(
      createPortalEndpoint.handler(req),
    ).then(
      () => 'opened',
      () => 'refused',
    )
    expect({ opened, portalFor: create.mock.calls.length }).toEqual({
      opened: 'refused',
      portalFor: 0,
    })
  })

  it('does not get the donor’s annual letter', async () => {
    const req = {
      payload: {
        config,
        find: async () => ({
          docs: [
            {
              donatedAt: '2026-06-01T12:00:00.000Z',
              donor: 3,
              status: 'completed',
              timezone: 'America/New_York',
            },
          ],
        }),
        findOne: async () => null,
        secret: 'a secret',
      },
      searchParams: new URLSearchParams({ type: 'annual', year: '2026' }),
      user: adminThree,
    } as unknown as PayloadRequest
    await expect(
      donationLetterEndpoints
        .find(({ path }) => path === '/donation-letters/code')!
        .handler(req),
    ).rejects.toMatchObject({ status: 404 })
  })
})
