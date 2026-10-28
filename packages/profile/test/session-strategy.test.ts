import { describe, expect, it } from 'vitest'

import type { AuthStrategy } from 'payload'

import { sessionStrategy } from '../src/auth/session-strategy'

const member = { collection: 'users', id: 1 }
const signedIn: AuthStrategy = {
  authenticate: () => ({ user: member as never }),
  name: 'better-auth',
}

const ask = (origin: null | string, csrf: string[]) =>
  sessionStrategy(signedIn).authenticate({
    headers: new Headers(origin ? { Origin: origin } : {}),
    payload: { config: { csrf } } as never,
  })

describe('sessionStrategy()', () => {
  const site = ['https://example.org']

  it('signs in a request from one of the site’s origins, or with no origin', async () => {
    expect((await ask('https://example.org', site)).user).toBe(member)
    expect((await ask(null, site)).user).toBe(member)
  })

  it('reads a request from another origin as signed out, unless no origin is listed', async () => {
    expect((await ask('https://shop.example.org', site)).user).toBeNull()
    expect((await ask('null', site)).user).toBeNull()
    expect((await ask('https://shop.example.org', [])).user).toBe(member)
  })
})
