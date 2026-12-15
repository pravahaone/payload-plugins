import { afterAll, beforeAll, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getAuth } from '../../src/auth'
import { buildBetterAuthSchemaOptions } from '../../src/auth/better-auth.config'

/**
 * The `/sign-in/email` limit as a site meets it: one count per request, a
 * refusal past `max`, and a fresh count once a whole window passes without
 * a request.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const rule =
  buildBetterAuthSchemaOptions().rateLimit.customRules['/sign-in/email']
if (!rule) throw new Error('no /sign-in/email rule')

const signIn = () =>
  getAuth(payload).handler(
    new Request('http://localhost:3000/api/auth/sign-in/email', {
      body: JSON.stringify({
        email: 'nobody-at-the-limit@example.test',
        password: 'not-the-password-1',
      }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    }),
  )

const rows = async () =>
  (
    await payload.find({
      collection: 'rateLimits',
      depth: 0,
      limit: 100,
      overrideAccess: true,
      where: { key: { like: 'sign-in/email' } },
    })
  ).docs as unknown as Array<{
    count: number
    id: number | string
    key: string
    lastRequest: number | string
  }>

it('counts each sign-in once, refuses past max and starts again after a quiet window', async () => {
  await payload.delete({
    collection: 'rateLimits',
    overrideAccess: true,
    where: { id: { exists: true } },
  })

  const counts: number[] = []
  let allowed = 0
  for (let i = 0; i < rule.max + 5; i++) {
    const response = await signIn()
    if (response.status === 429) break
    allowed += 1
    counts.push((await rows())[0]?.count ?? -1)
  }
  expect(allowed).toBe(rule.max)
  expect(counts).toEqual(Array.from({ length: rule.max }, (_, i) => i + 1))

  // A refused request leaves the window where it was.
  const before = (await rows())[0]!
  expect((await signIn()).status).toBe(429)
  const after = (await rows())[0]!
  expect(Number(after.lastRequest)).toBe(Number(before.lastRequest))
  expect(after.count).toBe(before.count)

  // A whole window without a request starts the count again.
  await payload.db.updateOne({
    collection: 'rateLimits',
    data: { lastRequest: Number(before.lastRequest) - rule.window * 1000 - 1 },
    id: before.id,
    returning: false,
  })
  const reset = await signIn()
  const restarted = (await rows())[0]!
  expect(reset.status).toBe(401)
  expect(restarted.count).toBe(1)
}, 120_000)

const post = (path: string, body: object) =>
  getAuth(payload).handler(
    new Request(`http://localhost:3000/api/auth${path}`, {
      body: JSON.stringify(body),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    }),
  )

const clear = () =>
  payload.delete({
    collection: 'rateLimits',
    overrideAccess: true,
    where: { id: { exists: true } },
  })

it('counts a sign-in that succeeds once too', async () => {
  const email = `limit-${Date.now().toString(36)}@example.test`
  const password = 'limit-test-password-1'
  await getAuth(payload).api.signUpEmail({
    body: { email, name: 'Limit', password },
  })
  const user = (
    await payload.find({
      collection: 'users',
      depth: 0,
      overrideAccess: true,
      where: { email: { equals: email } },
    })
  ).docs[0]!
  await payload.db.updateOne({
    collection: 'users',
    data: { emailVerified: true },
    id: user.id,
    returning: false,
  })
  await clear()
  const statuses: number[] = []
  const counts: number[] = []
  for (let i = 0; i < 5; i++) {
    statuses.push((await post('/sign-in/email', { email, password })).status)
    counts.push((await rows())[0]?.count ?? -1)
  }
  expect(statuses).toEqual([200, 200, 200, 200, 200])
  expect(counts).toEqual([1, 2, 3, 4, 5])
}, 120_000)

it('counts sign-ins sent at once, each once', async () => {
  await clear()
  await signIn()
  const statuses = (
    await Promise.all(Array.from({ length: 10 }, () => signIn()))
  ).map((response) => response.status)
  expect(statuses).toEqual(Array.from({ length: 10 }, () => 401))
  expect((await rows())[0]?.count).toBe(11)
}, 120_000)
