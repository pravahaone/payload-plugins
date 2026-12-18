import { describe, expect, it } from 'vitest'

import { getAuthViewPaths, LINK_SIGN_UP_PATH } from '../src/lib'

describe('the paths of the sign-in screens', () => {
  it('hold the sign-up by emailed link, a screen of its own', () => {
    expect(getAuthViewPaths()).toContain(LINK_SIGN_UP_PATH)
  })

  it('keep the second-step page and the sign-up form', () => {
    expect(getAuthViewPaths()).toEqual(
      expect.arrayContaining(['sign-in', 'sign-up', 'two-factor']),
    )
  })

  it('name each screen once', () => {
    const paths = getAuthViewPaths()
    expect(new Set(paths).size).toBe(paths.length)
  })
})
