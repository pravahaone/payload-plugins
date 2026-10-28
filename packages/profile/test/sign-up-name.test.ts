import { describe, expect, it } from 'vitest'

import { signUpNameFallback } from '../src/auth/sign-up-name'

describe('signUpNameFallback', () => {
  it('keeps a name the sign-up already carries', () => {
    expect(
      signUpNameFallback({ email: 'a@example.org', name: 'Ada Lovelace' }),
    ).toBeUndefined()
  })

  it('starts a nameless sign-up with the local part, never the address', () => {
    expect(signUpNameFallback({ email: 'ada@example.org', name: '' })).toBe(
      'ada',
    )
    expect(signUpNameFallback({ email: 'ada@example.org', name: '  ' })).toBe(
      'ada',
    )
  })

  it('falls back when there is no usable local part', () => {
    expect(signUpNameFallback({ email: '@example.org', name: '' })).toBe(
      'Member',
    )
    expect(signUpNameFallback({ name: '' })).toBe('Member')
  })
})
