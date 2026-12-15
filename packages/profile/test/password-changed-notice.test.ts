import { describe, expect, it } from 'vitest'

import { setPasswordChangedFlag } from '../src/auth/password-changed-notice'

type Args = Parameters<typeof setPasswordChangedFlag>[0]

const run = (args: Partial<Args>) => {
  const req = { context: {} as Record<string, unknown> }
  setPasswordChangedFlag({
    collection: {} as Args['collection'],
    context: req.context,
    data: {},
    operation: 'update',
    req: req as unknown as Args['req'],
    ...args,
  } as Args)
  return req.context.passwordChangedNotice
}

const passwordAccount = { id: 'a1', providerId: 'credential', user: 'u1' }

describe('setPasswordChangedFlag', () => {
  it('marks a new password written to an existing password account', () => {
    expect(
      run({ data: { password: 'hash' }, originalDoc: passwordAccount }),
    ).toBe('u1')
    expect(
      run({
        data: { password: 'hash' },
        originalDoc: { ...passwordAccount, user: { id: 7 } },
      }),
    ).toBe(7)
  })

  it('leaves alone a sign-up, another provider, and a write without one', () => {
    expect(
      run({ data: { password: 'hash' }, operation: 'create' }),
    ).toBeUndefined()
    expect(
      run({
        data: { password: 'hash' },
        originalDoc: { id: 'a2', providerId: 'google', user: 'u1' },
      }),
    ).toBeUndefined()
    expect(
      run({
        data: { accessToken: 't' } as Args['data'],
        originalDoc: passwordAccount,
      }),
    ).toBeUndefined()
    expect(
      run({ data: { password: '' }, originalDoc: passwordAccount }),
    ).toBeUndefined()
  })
})
