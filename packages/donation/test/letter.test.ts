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
  it('is refused to an account that donated nothing that year', async () => {
    expect((await codeOf([])).status).toBe(404)
  })

  it('is refused when the only gift is of another year where it was given', async () => {
    // 1 January in UTC, still 31 December 2025 in New York.
    const eve = gift({ donatedAt: '2026-01-01T03:00:00.000Z' })
    expect((await codeOf([eve])).status).toBe(404)
  })

  it('is refused when somebody else receipts the gift', async () => {
    expect((await codeOf([gift({ receiptedBy: 'platform' })])).status).toBe(404)
  })

  it('gets its code when the account donated that year', async () => {
    const answer = await codeOf([gift()])
    expect(answer.status).toBe(200)
    expect(await answer.json()).toEqual({ code: expect.any(String) })
  })
})
