import { describe, expect, it } from 'vitest'

import { slugifyValue } from '../src/payload/slugify-value'

const slugOf = (
  valueToSlugify: unknown,
  locale: string | undefined,
  { data = {}, localization = { defaultLocale: 'de' } as object | false } = {},
) =>
  slugifyValue({
    data,
    req: { locale, payload: { config: { localization } } } as never,
    valueToSlugify,
  })

describe('slugifyValue', () => {
  it('keeps every letter in the site’s default language', () => {
    for (const locale of ['de', 'all', undefined]) {
      expect(slugOf('Über uns', locale)).toBe('über-uns')
      expect(slugOf('আমাদের কথা', locale)).toBe('আমাদের-কথা')
    }
  })

  it('keeps every letter on a site with one language', () => {
    expect(slugOf('من نحن', undefined, { localization: false })).toBe('من-نحن')
  })

  it('makes Payload’s own slug in another language', () => {
    expect(slugOf('Über uns', 'bn')).toBe('ber-uns')
    expect(slugOf('আমাদের', 'bn')).toBe('')
  })

  it('keeps the slug a document has in another language', () => {
    const data = { slug: 'আমাদের-কথা', title: 'About us' }
    expect(slugOf('আমাদের-কথা', 'en', { data })).toBe('আমাদের-কথা')
    expect(slugOf('About us', 'en', { data })).toBe('about-us')
  })

  it('makes nothing of a value that is no text', () => {
    expect(slugOf(undefined, 'de')).toBeUndefined()
  })
})
