import { describe, expect, it } from 'vitest'

import type { PayloadRequest } from 'payload'

import { donationLetterEndpoints } from '../src/endpoints/letter'

type Gift = Record<string, unknown>

/** A signed-in account asking for its 2026 letter, over the gifts given. */
const requestOver = (gifts: Gift[]) =>
  ({
    payload: {
      config: { custom: {} },
      find: async () => ({ docs: gifts }),
      findOne: async () => null,
      secret: 'a secret',
    },
    searchParams: new URLSearchParams({ type: 'annual', year: '2026' }),
    user: { id: 7 },
  }) as unknown as PayloadRequest

const gift = (over: Gift = {}): Gift => ({
  donatedAt: '2026-06-01T12:00:00.000Z',
  donor: 7,
  status: 'completed',
  timeZone: 'America/New_York',
  ...over,
})

const codeOf = async (gifts: Gift[]): Promise<Response> =>
  donationLetterEndpoints
    .find(({ path }) => path === '/donation-letters/code')!
    .handler(requestOver(gifts))

describe('an annual letter', () => {
  const noGift = {
    message: 'No completed donation that year.',
    status: 404,
  }

  it('is refused to an account that donated nothing that year', async () => {
    await expect(codeOf([])).rejects.toMatchObject(noGift)
  })

  it('is refused when the only gift is of another year where it was given', async () => {
    // 1 January in UTC, still 31 December 2025 in New York.
    const eve = gift({ donatedAt: '2026-01-01T03:00:00.000Z' })
    await expect(codeOf([eve])).rejects.toMatchObject(noGift)
  })

  it('is refused when somebody else receipts the gift', async () => {
    await expect(
      codeOf([gift({ receiptedBy: 'platform' })]),
    ).rejects.toMatchObject(noGift)
  })

  it('gets its code when the account donated that year', async () => {
    const answer = await codeOf([gift()])
    expect(answer.status).toBe(200)
    expect(await answer.json()).toEqual({ code: expect.any(String) })
  })
})

describe('a receipt’s code', () => {
  const codeFor = (findByID: () => Promise<unknown>) =>
    donationLetterEndpoints
      .find(({ path }) => path === '/donation-letters/code')!
      .handler({
        payload: { config: { custom: {} }, findByID, secret: 'a secret' },
        searchParams: new URLSearchParams({ id: '1', type: 'donation' }),
        user: { id: 7 },
      } as unknown as PayloadRequest)

  it('is refused for a donation that does not exist', async () => {
    await expect(codeFor(async () => null)).rejects.toMatchObject({
      message: 'Donation not found.',
      status: 404,
    })
  })

  it('fails with the database rather than saying the donation is not there', async () => {
    const fault = new Error('the connection was lost')
    await expect(
      codeFor(async () => {
        throw fault
      }),
    ).rejects.toBe(fault)
  })
})
