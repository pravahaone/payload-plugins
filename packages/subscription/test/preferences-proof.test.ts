import { describe, expect, it } from 'vitest'

import type { PayloadRequest } from 'payload'

import {
  savePreferencesEndpoint,
  preferencesReadEndpoint,
} from '../src/subscribers/endpoints/preferences'

// A row at the member's address, linked to no account: made by the public
// form before the account existed, or by a save the address did not yet
// prove.
const ROW = {
  email: 'member@real.tld',
  id: 7,
  subscriptions: [{ status: 'subscribed', tag: 3 }],
}

/** A signed-in `user`'s request over a store holding `ROW`, keeping what it writes. */
const getRequest = (user: Record<string, unknown>) => {
  const written: Record<string, unknown>[] = []
  const req = {
    data: { tags: [] },
    payload: {
      config: {},
      db: {},
      find: async () => ({ docs: [ROW] }),
      findOne: async () => null,
      update: async ({ data }: { data: Record<string, unknown> }) => {
        written.push(data)
        return { ...ROW, ...data }
      },
    },
    user: { email: 'member@real.tld', id: 1, ...user },
  } as unknown as PayloadRequest
  return { req, written }
}

/** What the preference page lists for `user`. */
const read = async (user: Record<string, unknown>) => {
  const response = await preferencesReadEndpoint.handler(getRequest(user).req)
  return ((await response.json()) as { subscriptions: unknown[] }).subscriptions
}

/** The account a save that drops every topic links the row to, if any. */
const linkedOnSave = async (user: Record<string, unknown>) => {
  const { req, written } = getRequest(user)
  await savePreferencesEndpoint.handler(req)
  return written[0]?.account
}

describe('the preference page takes the row at a proven address', () => {
  it('takes Payload’s own verification as proof', async () => {
    // A site with `auth: { verify: true }` and no `emailVerified` field.
    expect(await read({ _verified: true })).toEqual([
      { status: 'subscribed', tag: 3 },
    ])
    expect(await linkedOnSave({ _verified: true })).toBe(1)
  })

  it('takes the accounts module’s flag as proof', async () => {
    expect(await read({ emailVerified: true })).toEqual([
      { status: 'subscribed', tag: 3 },
    ])
    expect(await linkedOnSave({ emailVerified: true })).toBe(1)
  })

  it('holds the row from an account that proved nothing', async () => {
    // A site without verification, and an address not yet confirmed.
    for (const user of [{}, { _verified: false }, { emailVerified: false }]) {
      expect(await read(user)).toEqual([])
    }
  })
})
