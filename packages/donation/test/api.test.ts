import { afterEach, describe, expect, it, vi } from 'vitest'

import { fetchLetterVerification } from '../src/api/donations'

/**
 * The plugin's requests (`./api`): what each makes of the answer, with the
 * browser's `fetch` stood in for.
 */

const respond = (status: number, body: unknown) =>
  vi.fn(
    async (_url: string) =>
      ({ json: async () => body, ok: status < 400, status }) as Response,
  )

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchLetterVerification', () => {
  it('reads a code nobody issued, refused in Payload’s error shape, as not valid', async () => {
    vi.stubGlobal(
      'fetch',
      respond(404, {
        errors: [{ message: 'Not a recognized verification code.' }],
      }),
    )
    expect(await fetchLetterVerification('nonsense')).toEqual({ valid: false })
  })

  it('reads a withdrawn receipt as the server answered it', async () => {
    const withdrawn = {
      legalName: 'Example Organization',
      type: 'donation',
      valid: false,
      withdrawn: true,
    }
    vi.stubGlobal('fetch', respond(200, withdrawn))
    expect(await fetchLetterVerification('a code')).toEqual(withdrawn)
  })
})
