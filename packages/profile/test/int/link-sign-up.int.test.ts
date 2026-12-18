import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import { getMessagingOptions } from '@pravahaone/payload-messaging/server'

import config from '../../dev/payload.config'
import { getAuth } from '../../src/auth'

/**
 * A sign-up by emailed link carries the terms tick as `acceptedTerms` in the
 * request's `metadata`, which the link route's own schema declares, so any
 * client can send it: an unknown address is mailed a link only when it is
 * there.
 */

let payload: Payload
let sink: string

beforeAll(async () => {
  payload = await getPayload({ config })
  sink = mkdtempSync(join(tmpdir(), 'link-sign-up-'))
  ;(getMessagingOptions(payload).mail as { sink?: string }).sink = sink
})

beforeEach(async () => {
  await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const stamp = Date.now().toString(36)

const requestLink = (body: object): Promise<Response> =>
  getAuth(payload).handler(
    new Request('http://localhost:3000/api/auth/sign-in/magic-link', {
      body: JSON.stringify(body),
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
      },
      method: 'POST',
    }),
  )

const mailTo = (to: string): unknown[] =>
  readdirSync(sink)
    .map((file) => JSON.parse(readFileSync(join(sink, file), 'utf8')))
    .filter((mail: { to: string }) => mail.to === to)

describe('a sign-up by emailed link', () => {
  it('mails an unknown address only when the request carries the terms tick', async () => {
    const unticked = `link-sign-up-${stamp}-1@example.test`
    const ticked = `link-sign-up-${stamp}-2@example.test`

    const without = await requestLink({ email: unticked })
    const withTick = await requestLink({
      email: ticked,
      metadata: { acceptedTerms: true },
    })

    expect([without.status, withTick.status]).toEqual([200, 200])
    expect(await without.json()).toEqual(await withTick.json())
    expect(mailTo(unticked)).toHaveLength(0)
    expect(mailTo(ticked)).toHaveLength(1)
  })

  it('takes no tick from a key beside the metadata', async () => {
    const beside = `link-sign-up-${stamp}-3@example.test`

    const answer = await requestLink({ acceptedTerms: true, email: beside })

    expect(answer.status).toBe(200)
    expect(mailTo(beside)).toHaveLength(0)
  })
})
