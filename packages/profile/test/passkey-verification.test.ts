import { describe, expect, it } from 'vitest'

import { buildBetterAuthSchemaOptions } from '../src/auth/better-auth.config'

// A passkey opens an account with no second step, so it must prove its PIN
// or fingerprint as well as the device: registering and signing in alike.

describe('a passkey', () => {
  it('requires user verification when it is registered and when it signs in', async () => {
    const plugin = (buildBetterAuthSchemaOptions().plugins ?? []).find(
      (each) => each.id === 'passkey',
    ) as
      | { options?: { authenticatorSelection?: { userVerification?: string } } }
      | undefined
    expect(plugin?.options?.authenticatorSelection?.userVerification).toBe(
      'required',
    )
  }, 60_000)
})
