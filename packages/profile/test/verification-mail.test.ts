import { signJWT } from 'better-auth/crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { BasePayload } from 'payload'

import {
  describeEmailVerification,
  sendVerificationMail,
} from '../src/auth/verification-mail'

// A verification mail opens a page of ours that waits for a press: Better
// Auth's own link verifies when anything fetches it, a mail scanner included.

const SECRET = 'a-test-secret-of-at-least-32-characters'

const sent: {
  email: string
  kind: string
  locale?: string
  url: string
  values?: Record<string, string>
}[] = []

vi.mock('../src/auth/auth-mail', () => ({
  sendAuthMessage: async (
    _payload: unknown,
    message: (typeof sent)[number],
  ) => {
    sent.push(message)
  },
}))

vi.mock('../src/auth/instance', () => ({
  getAuth: () => ({ $context: Promise.resolve({ secret: SECRET }) }),
}))

const member = { id: 'member-1', email: 'sam.r@example.test', name: 'Sam R.' }

const payload = {
  config: {
    localization: { defaultLocale: 'en', localeCodes: ['en', 'es'] },
    routes: { api: '/api' },
    serverURL: 'https://site.test',
  },
  findOne: vi.fn(async ({ where }: { where: { email: { equals: string } } }) =>
    where.email.equals === member.email ? member : null,
  ),
} as unknown as BasePayload

const linkFor = (token: string) =>
  `https://site.test/api/auth/verify-email?token=${token}&callbackURL=${encodeURIComponent('https://site.test/es/account')}`

describe('a verification mail', () => {
  beforeEach(() => {
    sent.length = 0
  })

  it('links a new account’s address to the page that asks first, never to the route that acts', async () => {
    const token = await signJWT({ email: 'pat@example.test' }, SECRET)

    await sendVerificationMail(payload, {
      token,
      url: linkFor(token),
      user: { email: 'pat@example.test' },
    })

    expect(sent).toEqual([
      {
        email: 'pat@example.test',
        kind: 'verifySignup',
        locale: 'es',
        url: `https://site.test/es/auth/verify-email?token=${token}&callbackURL=${encodeURIComponent('https://site.test/es/account')}`,
        values: { email: 'pat@example.test' },
      },
    ])
    expect(sent[0]?.url).not.toContain('/api/auth/')
  })

  it('says a sign-in is waiting when it is sent because one was refused', async () => {
    const token = await signJWT({ email: 'pat@example.test' }, SECRET)

    await sendVerificationMail(
      payload,
      { token, url: linkFor(token), user: { email: 'pat@example.test' } },
      { atSignIn: true },
    )

    expect(sent[0]).toMatchObject({
      email: 'pat@example.test',
      kind: 'verifySignIn',
      values: { email: 'pat@example.test' },
    })
    expect(sent[0]?.url).toMatch(
      /^https:\/\/site\.test\/es\/auth\/verify-email\?token=/,
    )
  })

  it('shows who asked for a change of address by their masked address alone', async () => {
    const token = await signJWT(
      { email: member.email, updateTo: 'pat@example.test' },
      SECRET,
    )

    await sendVerificationMail(payload, {
      token,
      url: linkFor(token),
      // Better Auth passes the account with the new address in place.
      user: { ...member, email: 'pat@example.test' },
    })

    expect(sent[0]).toMatchObject({
      email: 'pat@example.test',
      kind: 'verifyChange',
      values: {
        email: 'pat@example.test',
        requester: 's•••@example.test',
      },
    })
    expect(sent[0]?.url).toMatch(
      /^https:\/\/site\.test\/es\/auth\/verify-email\?token=/,
    )
  })
})

describe('what a verification link would do', () => {
  it('says whose address a new account’s link confirms, and where the press goes', async () => {
    const token = await signJWT({ email: 'pat@example.test' }, SECRET)

    expect(await describeEmailVerification(payload, token)).toEqual({
      action: 'https://site.test/api/auth/verify-email',
      email: 'pat@example.test',
    })
  })

  it('shows who asked for a change by their masked address alone', async () => {
    const token = await signJWT(
      { email: member.email, updateTo: 'pat@example.test' },
      SECRET,
    )

    expect(await describeEmailVerification(payload, token)).toEqual({
      action: 'https://site.test/api/auth/verify-email',
      email: 'pat@example.test',
      requester: 's•••@example.test',
    })
  })

  it('says nothing for a token Better Auth did not sign, or one that has run out', async () => {
    const forged = await signJWT(
      { email: member.email, updateTo: 'pat@example.test' },
      'some-other-secret-of-at-least-32-chars',
    )
    const expired = await signJWT({ email: 'pat@example.test' }, SECRET, -60)

    expect(await describeEmailVerification(payload, forged)).toBeUndefined()
    expect(await describeEmailVerification(payload, expired)).toBeUndefined()
    expect(
      await describeEmailVerification(payload, 'not-a-token'),
    ).toBeUndefined()
  })
})
