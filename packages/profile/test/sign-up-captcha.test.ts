import { describe, expect, it } from 'vitest'

import { signUpCaptcha } from '../src/auth/better-auth.config'

// The captcha holds sign-up: the email form, and a link request that carries
// the terms tick. A link that only signs in sends no token and is let by.

const plugin = signUpCaptcha({
  provider: 'cloudflare-turnstile',
  secretKey: 'test-secret',
})

const ctx = {
  logger: { error: () => {} },
  options: { basePath: '/api/auth' },
} as never

const post = (path: string, body: object) =>
  plugin.onRequest(
    new Request(`http://localhost:3000/api/auth${path}`, {
      body: JSON.stringify(body),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    }),
    ctx,
  )

const statusOf = async (answer: Promise<unknown>) =>
  ((await answer) as undefined | { response?: Response })?.response?.status

describe('the sign-up captcha', () => {
  it('asks a token of the email sign-up and of a link that carries the terms tick', async () => {
    expect(
      await statusOf(post('/sign-up/email', { acceptedTerms: true })),
    ).toBe(400)
    expect(
      await statusOf(
        post('/sign-in/magic-link', {
          acceptedTerms: true,
          email: 'new@example.test',
        }),
      ),
    ).toBe(400)
  })

  it('lets a link that only signs in by', async () => {
    expect(
      await post('/sign-in/magic-link', { email: 'known@example.test' }),
    ).toBe(undefined)
  })
})
