import { describe, expect, it } from 'vitest'

import { signUpCaptcha } from '../src/auth/better-auth.config'

// The captcha holds sign-up: the email form, and a link request that carries
// the terms tick. A link that only signs in sends no token and is let by.
// It holds "which address did I use?" too, which mails an address it is
// given and has no staff caller.

const plugin = signUpCaptcha({
  provider: 'cloudflare-turnstile',
  secretKey: 'test-secret',
})

const ctx = {
  baseURL: 'http://localhost:3000/api/auth',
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

const getStatus = async (answer: Promise<unknown>) =>
  ((await answer) as undefined | { response?: Response })?.response?.status

describe('the sign-up captcha', () => {
  it('asks a token of the email sign-up and of a link that carries the terms tick', async () => {
    expect(
      await getStatus(post('/sign-up/email', { acceptedTerms: true })),
    ).toBe(400)
    expect(
      await getStatus(
        post('/sign-in/magic-link', {
          email: 'new@example.test',
          metadata: { acceptedTerms: true },
        }),
      ),
    ).toBe(400)
  })

  it('reads the tick of a link from its metadata alone', async () => {
    expect(
      await post('/sign-in/magic-link', {
        acceptedTerms: true,
        email: 'new@example.test',
      }),
    ).toBe(undefined)
  })

  it('lets a link that only signs in by', async () => {
    expect(
      await post('/sign-in/magic-link', { email: 'known@example.test' }),
    ).toBe(undefined)
  })

  it('lets a request for a sign-in code by when it carries no token', async () => {
    expect(
      await post('/email-otp/send-verification-otp', {
        email: 'known@example.test',
        type: 'sign-in',
      }),
    ).toBe(undefined)
  })

  it('asks a token of "which address did I use?", whatever endpoints the site lists', async () => {
    expect(
      await getStatus(post('/which-address', { email: 'a@example.test' })),
    ).toBe(400)
    const listed = signUpCaptcha({
      endpoints: ['/sign-up/email'],
      provider: 'cloudflare-turnstile',
      secretKey: 'test-secret',
    })
    const answer = await listed.onRequest(
      new Request('http://localhost:3000/api/auth/which-address', {
        body: JSON.stringify({ email: 'a@example.test' }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      }),
      ctx,
    )
    expect(await getStatus(Promise.resolve(answer))).toBe(400)
  })
})
