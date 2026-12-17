import { describe, expect, it, vi } from 'vitest'

import { authDatabaseHooks } from '../src/auth/database-hooks'
import { syntheticTermsPlugin } from '../src/auth/synthetic-user'

vi.mock('../src/account/address-claim', () => ({
  releaseExpiredAddressClaim: async () => false,
}))

/** An app in English and Spanish whose members may choose from `choices`. */
const getSite = (choices: string[] = ['en', 'es']) =>
  ({
    collections: {
      users: {
        config: {
          flattenedFields: [
            { name: 'preferredLocale', type: 'select', options: choices },
          ],
        },
      },
    },
    config: { localization: { localeCodes: ['en', 'es'] } },
    logger: { error: vi.fn(), warn: vi.fn() },
  }) as never

const payload = getSite()

const create = (
  user: Record<string, unknown>,
  path: string,
  headers: Record<string, string>,
  site = payload,
) =>
  authDatabaseHooks({
    currentTermsVersion: async () => null,
    getPayload: () => site,
    options: { signup: {} } as never,
  }).user.create.before(
    { email: 'new@example.test', name: 'Pat Doe', ...user },
    { headers: new Headers(headers), path } as never,
  ) as Promise<{ data: Record<string, unknown> }>

// A new account takes the page's language, which the app's auth client
// sends as `Content-Language`, for its emails.
describe('the language of a new account', () => {
  it('is the page’s, on every way to sign up', async () => {
    for (const path of [
      '/sign-up/email',
      '/magic-link/verify',
      '/callback/:id',
    ]) {
      const { data } = await create({}, path, { 'content-language': 'es' })
      expect(data.preferredLocale, path).toBe('es')
    }
  })

  it('is the browser’s where the request names no page, as the terms stamp reads it', async () => {
    const { data } = await create({}, '/callback/:id', {
      'accept-language': 'es-MX,es;q=0.9',
    })
    expect(data.preferredLocale).toBe('es')
  })

  it('is left unset where the page’s language is not one of the site’s', async () => {
    const { data } = await create({}, '/sign-up/email', {
      'content-language': 'fr',
    })
    expect(data.preferredLocale).toBeUndefined()
  })

  it('is left unset where the page’s language is not one a member may choose', async () => {
    const { data } = await create(
      {},
      '/sign-up/email',
      { 'content-language': 'es' },
      getSite(['en']),
    )
    expect(data.preferredLocale).toBeUndefined()
  })

  it('keeps a language the sign-up named itself', async () => {
    const { data } = await create({ preferredLocale: 'en' }, '/sign-up/email', {
      'content-language': 'es',
    })
    expect(data.preferredLocale).toBeUndefined()
  })

  it('is on the answer to a sign-up with a taken address too, so the two answers match', async () => {
    const [hook] = syntheticTermsPlugin({
      currentTermsVersion: async () => null,
      getPayload: () => payload,
    }).hooks!.after!
    const json = vi.fn((body: unknown) => body)
    const answer = await (
      hook!.handler as unknown as (ctx: unknown) => Promise<unknown>
    )({
      context: { returned: { token: null, user: { email: 'x@example.test' } } },
      headers: new Headers({ 'content-language': 'es' }),
      json,
      path: '/sign-up/email',
    })
    expect(answer).toEqual({
      token: null,
      user: { email: 'x@example.test', preferredLocale: 'es' },
    })
  })
})
