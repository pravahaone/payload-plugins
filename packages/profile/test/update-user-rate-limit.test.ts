import { describe, expect, it } from 'vitest'

import { buildBetterAuthSchemaOptions } from '../src/auth/better-auth.config'

describe("/update-user's rate limit", () => {
  it('leaves a profile save to the general limit', () => {
    expect(
      Object.keys(buildBetterAuthSchemaOptions().rateLimit?.customRules ?? {}),
    ).not.toContain('/update-user')
  })
})

describe("/two-factor/send-otp's rate limit", () => {
  it('holds the second-factor codes sent to five a minute', () => {
    expect(
      buildBetterAuthSchemaOptions().rateLimit?.customRules?.[
        '/two-factor/send-otp'
      ],
    ).toEqual({ max: 5, window: 60 })
  })
})
