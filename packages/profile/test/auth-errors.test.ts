import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BASE_ERROR_CODES } from 'better-auth'
import { beforeAll, describe, expect, it } from 'vitest'

import { formatAuthErrorMessage } from '../src/lib'
import { AUTH_ERROR_CODES_NOT_WORDED } from '../src/lib/auth-errors'
import { resolveProfileOptions } from '../src/options'

const messagesDir = join(__dirname, '..', 'messages')

const wordedIn = (file: string): string[] =>
  Object.keys(
    JSON.parse(readFileSync(join(messagesDir, file), 'utf8')).profile.authErrors
      .codes,
  )

describe('the codes Better Auth can refuse with', () => {
  let codes: Set<string>

  /*
    The whole Better Auth configuration is imported here, every plugin with
    it, and transforming it for the first time is slow: close to eight
    seconds on a quiet run, past ten on a busy one. Vitest's default ten
    seconds for a hook is too close; the import gets a minute.
  */
  beforeAll(async () => {
    const { buildBetterAuthSchemaOptions } =
      await import('../src/auth/better-auth.config')

    codes = new Set(Object.keys(BASE_ERROR_CODES))

    // The captcha plugin, and so its codes, exists only with a secret.
    const options = resolveProfileOptions({
      captcha: { provider: 'cloudflare-turnstile', secretKey: 'test-secret' },
    })
    for (const plugin of buildBetterAuthSchemaOptions(options).plugins ?? []) {
      const declared = (plugin as { $ERROR_CODES?: Record<string, unknown> })
        .$ERROR_CODES

      for (const code of Object.keys(declared ?? {})) codes.add(code)
    }
  }, 60_000)

  it('are each worded, or listed as never reaching a member', () => {
    const worded = new Set(wordedIn('en.json'))
    const undecided = [...codes].filter(
      (code) =>
        !worded.has(code) && !AUTH_ERROR_CODES_NOT_WORDED.includes(code),
    )

    expect(undecided).toEqual([])
  })

  it('are never both worded and listed as not worded', () => {
    const worded = new Set(wordedIn('en.json'))

    expect(
      AUTH_ERROR_CODES_NOT_WORDED.filter((code) => worded.has(code)),
    ).toEqual([])
  })

  it('are the only codes worded or listed', () => {
    const stale = [
      ...wordedIn('en.json'),
      ...AUTH_ERROR_CODES_NOT_WORDED,
    ].filter((code) => !codes.has(code))

    expect(stale).toEqual([])
  })

  it('are worded in every locale', () => {
    const english = wordedIn('en.json').sort()

    for (const file of readdirSync(messagesDir).filter((name) =>
      name.endsWith('.json'),
    )) {
      expect(wordedIn(file).sort(), file).toEqual(english)
    }
  })
})

describe('formatAuthErrorMessage', () => {
  const messages: Record<string, string> = {
    'codes.INVALID_CODE': 'That code was not accepted.',
    tooManyRequests: 'Too many attempts.',
  }
  const translate = (key: string) => messages[key] ?? key
  const has = (key: string) => key in messages

  it('words a code that has a message', () => {
    expect(
      formatAuthErrorMessage(
        { code: 'INVALID_CODE' },
        'Failed.',
        translate,
        has,
      ),
    ).toBe('That code was not accepted.')
  })

  it('shows the caller’s sentence for a code with none, never the server’s', () => {
    const error = { code: 'UNKNOWN_ERROR', message: 'Something went wrong' }

    expect(formatAuthErrorMessage(error, 'Failed.', translate, has)).toBe(
      'Failed.',
    )
    expect(formatAuthErrorMessage(null, 'Failed.', translate, has)).toBe(
      'Failed.',
    )
  })

  it('words the rate limiter, which answers with no code', () => {
    expect(
      formatAuthErrorMessage({ status: 429 }, 'Failed.', translate, has),
    ).toBe('Too many attempts.')
  })
})
