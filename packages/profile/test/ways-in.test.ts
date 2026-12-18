import { describe, expect, it } from 'vitest'

import {
  getWaysIn,
  isMailboxRefusedTo,
  type SignInFacts,
} from '../src/lib/ways-in'

const EITHER = [false, true]

/** Every combination of what an account has, the fallback on and off. */
const combinations: SignInFacts[] = EITHER.flatMap((password) =>
  EITHER.flatMap((app) =>
    EITHER.flatMap((passkey) =>
      EITHER.flatMap((provider) =>
        EITHER.map((fallback) => ({
          app,
          fallback,
          passkey,
          password,
          provider,
        })),
      ),
    ),
  ),
)

const none: SignInFacts = {
  app: false,
  fallback: false,
  passkey: false,
  password: false,
  provider: false,
}

describe('the ways into an account', () => {
  it.each(combinations)(
    'are never none: password $password, app $app, passkey $passkey, provider $provider, fallback $fallback',
    (facts) => {
      expect(getWaysIn(facts).length).toBeGreaterThan(0)
    },
  )

  it('never include the mailbox alone for an account with a passkey, or with a password and an app, the fallback off', () => {
    for (const facts of combinations) {
      if (facts.fallback) continue
      if (!facts.passkey && !(facts.password && facts.app)) continue
      expect(getWaysIn(facts)).not.toContain('link')
    }
  })

  it('are, for each account, what it has', () => {
    expect(getWaysIn(none)).toEqual(['link'])
    expect(getWaysIn({ ...none, password: true })).toEqual(['password', 'link'])
    expect(getWaysIn({ ...none, app: true })).toEqual(['link'])
    expect(getWaysIn({ ...none, app: true, password: true })).toEqual([
      'password+app',
    ])
    expect(getWaysIn({ ...none, app: true, provider: true })).toEqual([
      'provider',
    ])
    expect(getWaysIn({ ...none, passkey: true })).toEqual(['passkey'])
    expect(getWaysIn({ ...none, app: true, passkey: true })).toEqual([
      'passkey',
    ])
    expect(
      getWaysIn({ ...none, app: true, passkey: true, password: true }),
    ).toEqual(['passkey', 'password+passkey', 'password+app'])
    expect(getWaysIn({ ...none, app: true, fallback: true })).toEqual(['link'])
  })
})

describe('the mailbox alone', () => {
  it('is refused only to an account with another complete way in', () => {
    for (const facts of combinations) {
      if (!isMailboxRefusedTo(facts)) continue
      expect(
        getWaysIn(facts).filter((way) => way !== 'link').length,
      ).toBeGreaterThan(0)
    }
  })

  it('opens an account with an app whose one first step it is', () => {
    expect(isMailboxRefusedTo({ ...none, app: true })).toBe(false)
  })
})
