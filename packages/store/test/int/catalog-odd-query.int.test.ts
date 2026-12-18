import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { createStoreServer } from '../../src/server'

/**
 * The shop front page passes the raw `?page=` and `?q=` of the address to
 * `getCatalog`. `?page=1e20` is an integer to `Number.isInteger`, but no
 * offset Postgres reads, and `?q=%00` is a NUL byte. An anonymous
 * visitor's odd page number or search gives a catalog page, not an error.
 */

let payload: Payload
const stamp = Date.now().toString(36)

beforeAll(async () => {
  payload = await getPayload({ config })
  await payload.create({
    collection: 'products',
    data: {
      _status: 'published',
      priceInUSD: 1000,
      priceInUSDEnabled: true,
      slug: `odd-query-${stamp}`,
      title: `Odd-query ${stamp}`,
      weight: 100,
    } as never,
    overrideAccess: true,
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('the catalog and odd query strings', () => {
  it('answers ?page=1e20 and ?q=%00 with a catalog page, not an error', async () => {
    const { getCatalog } = createStoreServer(async () => payload)
    const outcome = (asked: Promise<unknown>) =>
      asked.then(
        () => 'a catalog page',
        (error: Error) => `error: ${error.message.slice(0, 160)}`,
      )
    // Control: a plain page answers.
    expect(await outcome(getCatalog({ locale: 'en', page: '2' }))).toBe(
      'a catalog page',
    )
    expect
      .soft(
        await outcome(getCatalog({ locale: 'en', page: '1e20' })),
        '?page=1e20',
      )
      .toBe('a catalog page')
    expect
      .soft(
        await outcome(getCatalog({ locale: 'en', page: '9007199254740991' })),
        '?page=9007199254740991',
      )
      .toBe('a catalog page')
    expect
      .soft(
        await outcome(getCatalog({ locale: 'en', search: '\u0000' })),
        '?q=%00',
      )
      .toBe('a catalog page')
  })
})
