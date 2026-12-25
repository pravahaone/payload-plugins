import { describe, expect, it } from 'vitest'

import { buildBetterAuthSchemaOptions } from '../src/auth/better-auth.config'
import { resolveProfileOptions } from '../src/options'

/** How long the phone plugin keeps a texted code, in seconds, for `sms`. */
const getCodeLife = (sms?: { codeExpiresIn?: number }): unknown => {
  const plugin = (
    buildBetterAuthSchemaOptions(resolveProfileOptions({ sms } as never))
      .plugins ?? []
  ).find((each) => each.id === 'phone-number') as
    | { options?: { expiresIn?: number } }
    | undefined
  return plugin?.options?.expiresIn
}

describe('a texted code for verifying a number', () => {
  it('lasts five minutes where the site says nothing', () => {
    expect(getCodeLife()).toBe(300)
  }, 60_000)

  it('lasts as long as `sms.codeExpiresIn` says', () => {
    expect(getCodeLife({ codeExpiresIn: 600 })).toBe(600)
  }, 60_000)

  it('refuses a life that is not a whole number of seconds from 60 to 3600', () => {
    for (const codeExpiresIn of [0, 59, 3601, 90.5, Number.NaN]) {
      expect(
        () => resolveProfileOptions({ sms: { codeExpiresIn } } as never),
        String(codeExpiresIn),
      ).toThrow('sms.codeExpiresIn')
    }
  })
})
