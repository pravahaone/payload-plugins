import { describe, expect, it } from 'vitest'

import { betterAuthSchemaOptions } from '../src/auth/better-auth.config'

describe("/update-user's rate limit", () => {
  it('holds every call, a profile save among them, to five an hour', () => {
    expect(
      betterAuthSchemaOptions().rateLimit?.customRules?.['/update-user'],
    ).toEqual({ max: 5, window: 3600 })
  })
})

describe("/two-factor/send-otp's rate limit", () => {
  it('holds the second-factor codes sent to five a minute', () => {
    expect(
      betterAuthSchemaOptions().rateLimit?.customRules?.[
        '/two-factor/send-otp'
      ],
    ).toEqual({ max: 5, window: 60 })
  })
})
