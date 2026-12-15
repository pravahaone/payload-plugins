import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'

import {
  createLinkKey,
  createLabelledHmac,
  verifyLinkKey,
} from '../src/payload/link-key'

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

describe('a link signed before the secret was rotated', () => {
  it('opens under Payload, which keeps the earlier secret, and not under another', () => {
    const key = createLinkKey('earlier', LABEL, 'one')
    const rotated = {
      encryptionKeyring: {
        all: [{ legacyKey: 'current' }, { legacyKey: 'earlier' }],
      },
    }
    expect(verifyLinkKey(rotated, LABEL, 'one', key)).toBe(true)
    expect(verifyLinkKey(rotated, LABEL, 'two', key)).toBe(false)
    expect(
      verifyLinkKey(
        { encryptionKeyring: { all: [{ legacyKey: 'current' }] } },
        LABEL,
        'one',
        key,
      ),
    ).toBe(false)
  })
})

describe('a labelled HMAC', () => {
  it('is an HMAC under a key the label derives from the secret', () => {
    const key = createHmac('sha256', 's3cret').update('pravaha:test').digest()
    expect(createLabelledHmac('s3cret', 'pravaha:test', '42')).toEqual(
      createHmac('sha256', key).update('42').digest(),
    )
  })

  it('keeps every link key it made before', () => {
    expect(createLinkKey('s3cret', 'pravaha:test', 42)).toBe(
      'eRMOmyncBzByeOTefvRfzA',
    )
  })
})
