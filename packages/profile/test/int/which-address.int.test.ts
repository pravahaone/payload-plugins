import { afterAll, beforeAll, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getAuth } from '../../src/auth'
import { buildBetterAuthSchemaOptions } from '../../src/auth/better-auth.config'

/**
 * "Which address did I use?" as a caller meets it: one count per request
 * from an address, a refusal past `max`, and another caller unaffected.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const rule =
  buildBetterAuthSchemaOptions().rateLimit.customRules['/which-address']
if (!rule) throw new Error('no /which-address rule')
const { max } = rule

const ask = (ip: string, email: string) =>
  getAuth(payload).handler(
    new Request('http://localhost:3000/api/auth/which-address', {
      body: JSON.stringify({ email }),
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
        'x-forwarded-for': ip,
      },
      method: 'POST',
    }),
  )

it('refuses a caller past the limit, and answers another', async () => {
  await payload.delete({
    collection: 'rateLimits',
    overrideAccess: true,
    where: { id: { exists: true } },
  })
  const statuses: number[] = []
  for (let i = 0; i <= max; i++) {
    const response = await ask('203.0.113.7', `nobody-${i}@example.test`)
    statuses.push(response.status)
  }
  expect(statuses).toEqual([...Array.from({ length: max }, () => 200), 429])
  expect((await ask('203.0.113.8', 'nobody@example.test')).status).toBe(200)
}, 120_000)

it('refuses what is not an address in the shape the account pages read', async () => {
  const response = await ask('203.0.113.9', 'not an address')
  expect(response.status).toBe(400)
  expect(await response.json()).toMatchObject({
    refusal: { key: 'profile.refusals.fields.invalidEmail' },
  })
}, 60_000)
