import { describe, expect, it } from 'vitest'

import { resolveProfileOptions } from '../src/options'

const countryOf = (code: string | undefined) =>
  resolveProfileOptions({ site: { defaultCountry: code } }).site.defaultCountry

describe('the default country', () => {
  it('takes an ISO code in any case, and reads one the phone library does not know as US', () => {
    expect(countryOf(' in ')).toBe('IN')
    expect(countryOf('GB')).toBe('GB')
    for (const code of [undefined, '', 'AQ', 'XX', 'usa']) {
      expect(countryOf(code), code).toBe('US')
    }
  })
})
