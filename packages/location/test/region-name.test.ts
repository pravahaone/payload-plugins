import { describe, expect, it } from 'vitest'

import {
  formatPostalAddressLines,
  getAddressRules,
} from '@pravahaone/payload-fields/address'

import { buildPlaceJsonLd } from '../src/lib/json-ld'
import { buildVCard } from '../src/lib/vcard'

/**
 * A location in Japan stores its prefecture as a code ("13" is Tokyo). The
 * printed address (`formatPostalAddressLines`) writes the name, and so do
 * the vCard and the schema.org data.
 */

const address = {
  country: 'JP',
  locality: 'Chiyoda',
  postalCode: '100-0001',
  region: '13',
  streetAddress: '1-1 Chiyoda',
}

const tokyo = getAddressRules('JP').subdivisions.find(
  ({ key }) => key === '13',
)?.name

describe('a subdivision code printed as the place name', () => {
  it('the printed address knows the name of JP 13 (control)', () => {
    expect(tokyo, 'fields knows a name for JP 13').toBeTruthy()
    expect(formatPostalAddressLines(address).join('\n')).toContain(tokyo)
  })

  it('the vCard ADR region is not the bare code', () => {
    const card = buildVCard({
      address,
      name: 'Tokyo Office',
      url: 'https://example.test/en/locations/tokyo',
    })
    const adr = card.split('\r\n').find((line) => line.startsWith('ADR'))
    const region = adr?.split(':')[1]?.split(';')[4]
    expect.soft(region, `vCard line was: ${adr}`).not.toBe('13')
    expect
      .soft([tokyo, 'Tokyo', 'JP-13'], `vCard line was: ${adr}`)
      .toContain(region)
  })

  it('the schema.org addressRegion is a name or an ISO 3166-2 code, not "13"', () => {
    const data = buildPlaceJsonLd({
      address,
      name: 'Tokyo Office',
      url: 'https://example.test/en/locations/tokyo',
    })
    const region = (data.address as Record<string, string>).addressRegion
    expect
      .soft(
        [tokyo, 'Tokyo', 'JP-13'],
        `schema.org addressRegion was ${JSON.stringify(region)}`,
      )
      .toContain(region)
  })
})
