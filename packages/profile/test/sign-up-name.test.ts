import { describe, expect, it } from 'vitest'

import { getSignUpNameFallback } from '../src/auth/sign-up-name'

describe('getSignUpNameFallback', () => {
  it('keeps a name the sign-up already carries', () => {
    expect(
      getSignUpNameFallback({ email: 'a@example.org', name: 'Ada Lovelace' }),
    ).toBeUndefined()
  })

  it('starts a nameless sign-up with the local part, never the address', () => {
    expect(getSignUpNameFallback({ email: 'ada@example.org', name: '' })).toBe(
      'ada',
    )
    expect(
      getSignUpNameFallback({ email: 'ada@example.org', name: '  ' }),
    ).toBe('ada')
  })

  it('falls back when there is no usable local part', () => {
    expect(getSignUpNameFallback({ email: '@example.org', name: '' })).toBe(
      'Member',
    )
    expect(getSignUpNameFallback({ name: '' })).toBe('Member')
  })
})
