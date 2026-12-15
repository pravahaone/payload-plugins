import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { getPayload, handleEndpoints, type Payload } from 'payload'

import config from '../../dev/content.config'
import { fetchSubscribableTags } from '../../src/api/subscriptions'

/**
 * The browser's read of the tags people may subscribe to, answered by
 * Payload's REST API, lists every one: more than one read used to hold are
 * made, and none is missed.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
  // The page's requests, answered by the app as its API route would.
  vi.stubGlobal('fetch', (input: string, init?: RequestInit) =>
    handleEndpoints({
      config,
      request: new Request(new URL(input, 'http://localhost:3000'), init),
    }),
  )
})

afterAll(async () => {
  vi.unstubAllGlobals()
  await payload.db.destroy?.()
})

const stamp = Date.now()

describe('fetchSubscribableTags() in the browser', () => {
  it('lists every subscribable tag, past 100', async () => {
    const made: string[] = []
    for (let index = 0; index < 101; index += 1) {
      const number = String(index).padStart(4, '0')
      const tag = await payload.create({
        collection: 'tags',
        data: {
          newsletter: { subscribable: true },
          slug: `listed-${stamp}-${number}`,
          title: `Listed ${stamp} ${number}`,
        } as never,
        overrideAccess: true,
      })
      made.push(String(tag.id))
    }

    const listed = new Set(
      (await fetchSubscribableTags({ locale: 'en' })).map((tag) =>
        String(tag.id),
      ),
    )

    expect(made.filter((id) => !listed.has(id))).toEqual([])
  }, 120_000)
})
