import { describe, expect, it } from 'vitest'

import { buildVCard, buildVCardFilename } from '../src/lib/vcard'

const url = 'https://example.test/en/locations/community-center'

describe('buildVCard', () => {
  it('writes an organization card with the phones, the address and the page', () => {
    const card = buildVCard({
      address: {
        locality: 'Eastfield',
        country: 'US',
        extendedAddress: 'Suite 2',
        postalCode: '43004',
        region: 'OH',
        streetAddress: '1 Main St',
      },
      name: 'Community Center',
      phones: [
        { isPrimary: false, number: '+16145550100' },
        { isPrimary: true, number: '+16145550101' },
      ],
      url,
    })
    const lines = card.split('\r\n')
    expect(lines[0]).toBe('BEGIN:VCARD')
    expect(lines).toContain('VERSION:3.0')
    expect(lines).toContain('N:;;;;')
    expect(lines).toContain('FN:Community Center')
    expect(lines).toContain('ORG:Community Center')
    expect(lines).toContain('TEL;TYPE=WORK,VOICE:+16145550100')
    expect(lines).toContain('TEL;TYPE=WORK,VOICE,PREF:+16145550101')
    expect(lines).toContain(
      'ADR;TYPE=WORK:;Suite 2;1 Main St;Eastfield;OH;43004;US',
    )
    expect(lines).toContain(`URL:${url}`)
    expect(card.endsWith('END:VCARD\r\n')).toBe(true)
  })

  it('escapes delimiters in values and omits an empty address and blank numbers', () => {
    const card = buildVCard({
      address: { country: 'US' },
      name: 'Smith, Jones; & Co',
      phones: [{ number: '' }],
      url,
    })
    expect(card).toContain('FN:Smith\\, Jones\\; & Co')
    expect(card).not.toContain('ADR')
    expect(card).not.toContain('TEL')
  })

  it('escapes a carriage return, alone or before a newline, as a newline', () => {
    const card = buildVCard({ name: 'Community\r\nCenter\rEast', url })
    expect(card.split('\r\n')).toContain('FN:Community\\nCenter\\nEast')
  })

  it('folds a line longer than 75 octets on a code point', () => {
    const name = 'Ünïcødé '.repeat(12)
    const card = buildVCard({ name, url })
    for (const physical of card.split('\r\n')) {
      expect(new TextEncoder().encode(physical).length).toBeLessThanOrEqual(75)
    }
    const unfolded = card.replace(/\r\n /g, '')
    expect(unfolded).toContain(`FN:${name}`)
  })
})

describe('buildVCardFilename', () => {
  it('keeps ASCII letters, digits, space, dash and underscore', () => {
    expect(buildVCardFilename('Community Center (North)!')).toBe(
      'Community Center North.vcf',
    )
    expect(buildVCardFilename('北京')).toBe('location.vcf')
  })
})
