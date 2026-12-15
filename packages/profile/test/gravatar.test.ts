import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'

import { buildGravatarUrl } from '../src/lib/gravatar'

describe('a Gravatar address', () => {
  it('hashes the trimmed, lower-cased email with SHA-256', () => {
    const expected = createHash('sha256')
      .update('myemailaddress@example.com')
      .digest('hex')
    expect(buildGravatarUrl('  MyEmailAddress@example.com ')).toBe(
      `https://www.gravatar.com/avatar/${expected}?d=404&s=128`,
    )
  })

  it('is nothing without an email', () => {
    expect(buildGravatarUrl(undefined)).toBeUndefined()
    expect(buildGravatarUrl('   ')).toBeUndefined()
  })
})
