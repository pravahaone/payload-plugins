import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getAuth } from '../../src/auth'
import { createAuth } from '../../src/auth/better-auth.config'
import { getProfileOptions } from '../../src/options'

/**
 * A visitor learns nothing about who has an account: the answers to a
 * sign-up and to wrong emailed codes are the same for an address with an
 * account and for one without.
 */

let payload: Payload
const stamp = Date.now().toString(36)
const known = `same-answer-known-${stamp}@example.test`
const unknown = `same-answer-unknown-${stamp}@example.test`

type Auth = Pick<ReturnType<typeof getAuth>, 'handler'>

const post = (
  route: string,
  body: Record<string, unknown>,
  auth: Auth = getAuth(payload),
) =>
  auth.handler(
    new Request(`http://localhost:3000/api/auth/${route}`, {
      body: JSON.stringify(body),
      headers: {
        'content-language': 'es',
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
      },
      method: 'POST',
    }),
  )

type Answer = { body: { user: Record<string, unknown> }; status: number }

const signUp = async (email: string, auth?: Auth): Promise<Answer> => {
  const response = await post(
    'sign-up/email',
    {
      acceptedTerms: true,
      email,
      name: 'Same Answer',
      password: 'same-answer-password-1',
    },
    auth,
  )
  return {
    body: (await response.json()) as Answer['body'],
    status: response.status,
  }
}

// The same fields with the same values, but for the address, the times and
// the id, which is of the database's kind, a uuid v7.
const expectSameAnswer = (again: Answer, fresh: Answer) => {
  expect(again.status).toBe(fresh.status)
  const differ = ['createdAt', 'email', 'id', 'termsAcceptedAt', 'updatedAt']
  const rest = (user: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(user).filter(([key]) => !differ.includes(key)),
    )
  expect(rest(again.body.user)).toEqual(rest(fresh.body.user))
  for (const key of differ) {
    expect([key, typeof again.body.user[key]]).toEqual([
      key,
      typeof fresh.body.user[key],
    ])
  }
  for (const answer of [again, fresh]) {
    expect(String(answer.body.user.id)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/,
    )
  }
}

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('same answer for every address', () => {
  it('answers a sign-up with a known address as it answers a new one', async () => {
    await signUp(known)
    const again = await signUp(known)
    const fresh = await signUp(unknown)
    // The page's language, which a new account keeps for its mail.
    expect(fresh.body.user.preferredLocale).toBe('es')
    expectSameAnswer(again, fresh)
  })

  it('answers alike where the site has terms and a default zone', async () => {
    const options = getProfileOptions(payload)
    const previous = options.signup.defaultTimezone
    options.signup.defaultTimezone = 'America/Chicago'
    try {
      const auth = createAuth(payload, () =>
        Promise.resolve({ version: '3', versionId: 'terms-3' }),
      )
      const member = `same-answer-terms-${stamp}@example.test`
      const nobody = `same-answer-new-${stamp}@example.test`
      await signUp(member, auth)
      const again = await signUp(member, auth)
      const fresh = await signUp(nobody, auth)
      expect(fresh.body.user.termsAcceptedVersion).toBe('3')
      expect(fresh.body.user.timezone).toBe('America/Chicago')
      expectSameAnswer(again, fresh)
    } finally {
      options.signup.defaultTimezone = previous
    }
  })

  it('answers wrong emailed codes the same for a known and an unknown address', async () => {
    const answers = async (email: string) => {
      await post('email-otp/send-verification-otp', { email, type: 'sign-in' })
      const seen: string[] = []
      for (const otp of ['000001', '000002', '000003', '000004']) {
        const response = await post('sign-in/email-otp', { email, otp })
        seen.push(`${response.status} ${JSON.stringify(await response.json())}`)
      }
      return seen
    }

    const member = `same-answer-member-${stamp}@example.test`
    const nobody = `same-answer-nobody-${stamp}@example.test`
    await signUp(member)
    expect(await answers(member)).toEqual(await answers(nobody))
  })

  it('answers an expired emailed code as it answers a wrong one', async () => {
    const answer = async (email: string) => {
      const before = new Date(Date.now() - 1000).toISOString()
      await post('email-otp/send-verification-otp', { email, type: 'sign-in' })
      await payload.update({
        collection: 'verifications',
        data: { expiresAt: new Date(Date.now() - 60_000).toISOString() },
        overrideAccess: true,
        where: { createdAt: { greater_than_equal: before } },
      })
      const response = await post('sign-in/email-otp', { email, otp: '000001' })
      return `${response.status} ${JSON.stringify(await response.json())}`
    }

    const member = `same-answer-expired-${stamp}@example.test`
    const nobody = `same-answer-never-${stamp}@example.test`
    await signUp(member)
    expect(await answer(member)).toEqual(await answer(nobody))
  })
})
