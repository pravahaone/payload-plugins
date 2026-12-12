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

describe('the countries texts go to', () => {
  it("are the site's own country unless named, and a name that is no country is refused", () => {
    expect(
      resolveProfileOptions({ site: { defaultCountry: 'gb' } }).sms.countries,
    ).toEqual(['GB'])
    expect(
      resolveProfileOptions({ sms: { countries: ['us', 'CA'] } }).sms.countries,
    ).toEqual(['US', 'CA'])
    expect(() => resolveProfileOptions({ sms: { countries: ['XX'] } })).toThrow(
      'sms.countries',
    )
  })
})
