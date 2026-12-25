import { describe, expect, it } from 'vitest'

import { slugify } from 'payload/shared'

import { slugifyUnicode } from '../src/slugify-unicode'

const ASCII = Array.from({ length: 128 }, (_, code) =>
  String.fromCharCode(code),
)

describe('slugifyUnicode', () => {
  it('gives what Payload gives for every ASCII character and pair', () => {
    for (const first of ASCII) {
      expect(slugifyUnicode(`a${first}B`)).toBe(slugify(`a${first}B`))
      for (const second of ASCII) {
        const text = first + second
        expect(slugifyUnicode(text)).toBe(slugify(text))
      }
    }
    for (const text of [
      "  What's new, in 2026?  ",
      'Q&A -- part_two',
      '!!!',
      ' - ',
      'a\tb\nc',
    ]) {
      expect(slugifyUnicode(text)).toBe(slugify(text))
    }
  })

  it('keeps the letters, marks and numbers of every script', () => {
    expect(slugifyUnicode('Über uns')).toBe('über-uns')
    expect(slugifyUnicode('আমাদের কথা।')).toBe('আমাদের-কথা')
    expect(slugifyUnicode('من نحن؟')).toBe('من-نحن')
    expect(slugifyUnicode('第 3 章')).toBe('第-3-章')
    expect(slugifyUnicode('অধ্যায় ৩')).toBe('অধ্যায়-৩')
    expect(slugifyUnicode('— … !')).toBe('--')
  })

  it('gives a slug back as it is', () => {
    const stored = ['about-us', 'ber-uns', 'a--b', '-', '_x', 'প্রথম-অধ্যায়']
    for (const slug of stored) expect(slugifyUnicode(slug)).toBe(slug)
    for (const text of [
      'İstanbul',
      'ΟΔΟΣ',
      'Straße',
      'Über Uns',
      'संस्कृत पाठ',
      'שלום עולם',
    ]) {
      const slug = slugifyUnicode(text)
      expect(slugifyUnicode(slug)).toBe(slug)
    }
  })
})
