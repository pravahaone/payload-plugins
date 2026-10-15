import { describe, expect, it } from 'vitest'

import { createLinkKey, verifyLinkKey } from '../src/payload/link-key'

const SECRET = 'a-payload-secret'
const LABEL = 'pravaha:test-link:v1'

describe('a link key', () => {
  it('opens its one subject, under its secret and label only', () => {
    const key = createLinkKey(SECRET, LABEL, 'one')
    expect(key).toMatch(/^[A-Za-z0-9_-]{22}$/)
    expect(verifyLinkKey(SECRET, LABEL, 'one', key)).toBe(true)
    expect(verifyLinkKey(SECRET, LABEL, 'two', key)).toBe(false)
    expect(verifyLinkKey('another-secret', LABEL, 'one', key)).toBe(false)
    expect(verifyLinkKey(SECRET, 'pravaha:other-link:v1', 'one', key)).toBe(
      false,
    )
  })

  it('takes a numeric id as its string', () => {
    expect(createLinkKey(SECRET, LABEL, 7)).toBe(
      createLinkKey(SECRET, LABEL, '7'),
    )
  })

  it.each([
    ['nothing', undefined],
    ['a number', 7],
    ['an empty string', ''],
  ])('is refused when the link carries %s', (_case, key) => {
    expect(verifyLinkKey(SECRET, LABEL, 'one', key)).toBe(false)
  })
})
