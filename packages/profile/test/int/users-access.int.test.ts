import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  getPayload,
  handleEndpoints,
  type AuthStrategy,
  type Payload,
} from 'payload'

import config, { STAFF_DOMAIN } from '../../dev/payload.config'

/**
 * The `users` collection of an app that sets no `access` on it, over REST:
 * Payload alone would open each operation to every signed-in user.
 */

let payload: Payload
const stamp = Date.now().toString(36)
type Account = { id: string; timezone?: null | string }

/** The user a request names in `x-test-user`, as a session would give it. */
const asHeader: AuthStrategy = {
  name: 'test-user',
  authenticate: async ({ headers, payload: app }) => {
    const id = headers.get('x-test-user')
    if (!id) return { user: null }
    const user = await app.findByID({
      collection: 'users',
      depth: 0,
      id,
      overrideAccess: true,
    })
    return { user: { ...user, collection: 'users' } as never }
  },
}

const createAccount = async (address: string): Promise<Account> =>
  (await payload.create({
    collection: 'users',
    data: {
      email: address,
      name: 'Users Access',
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })) as Account

const send = async (
  as: Account,
  method: string,
  path: string,
  body?: object,
): Promise<{ body: Record<string, unknown>; status: number }> => {
  const response = await handleEndpoints({
    config,
    request: new Request(`http://localhost:3000/api/users${path}`, {
      headers: { 'Content-Type': 'application/json', 'x-test-user': as.id },
      method,
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
  })
  return {
    body: (await response.json()) as Record<string, unknown>,
    status: response.status,
  }
}

const getTimezone = async ({ id }: Account) =>
  (
    (await payload.findByID({
      collection: 'users',
      depth: 0,
      id,
      overrideAccess: true,
    })) as Account
  ).timezone

let member: Account
let other: Account
let staff: Account

beforeAll(async () => {
  payload = await getPayload({ config })
  payload.authStrategies = [asHeader, ...payload.authStrategies]
  member = await createAccount(`access-member-${stamp}@example.test`)
  other = await createAccount(`access-other-${stamp}@example.test`)
  staff = await createAccount(`access-staff-${stamp}${STAFF_DOMAIN}`)
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('a signed-in member', () => {
  it("cannot update another member's account", async () => {
    const before = await getTimezone(other)
    const { status } = await send(member, 'PATCH', `/${other.id}`, {
      timezone: 'Asia/Tokyo',
    })
    expect.soft(status).toBe(403)
    expect(await getTimezone(other)).toBe(before)
  })

  it("cannot read another member's account", async () => {
    expect.soft((await send(member, 'GET', `/${other.id}`)).status).toBe(404)
    const { body } = await send(member, 'GET', '?limit=0')
    expect((body.docs as Account[]).map(({ id }) => id)).toEqual([member.id])
  })

  it('cannot add an account', async () => {
    const { status } = await send(member, 'POST', '', {
      email: `access-added-${stamp}@example.test`,
      name: 'Added',
      password: 'int-test-password-1',
    })
    expect(status).toBe(403)
  })

  it('cannot delete an account for good', async () => {
    const { status } = await send(member, 'DELETE', `/${member.id}`)
    expect(status).toBe(403)
  })

  it('reads and updates their own', async () => {
    expect((await send(member, 'GET', `/${member.id}`)).status).toBe(200)
    const { status } = await send(member, 'PATCH', `/${member.id}`, {
      timezone: 'America/Chicago',
    })
    expect(status).toBe(200)
    expect(await getTimezone(member)).toBe('America/Chicago')
  })
})

describe('staff', () => {
  it("read and update a member's account", async () => {
    expect((await send(staff, 'GET', `/${other.id}`)).status).toBe(200)
    const { status } = await send(staff, 'PATCH', `/${other.id}`, {
      timezone: 'Europe/London',
    })
    expect(status).toBe(200)
    expect(await getTimezone(other)).toBe('Europe/London')
  })
})
