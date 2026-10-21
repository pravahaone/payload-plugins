import { dynamicIconImports } from 'lucide-react/dynamic'
import { describe, expect, it } from 'vitest'

import { FACILITY_KINDS, iconOfKind, PLACE_KINDS } from '../src/records/kinds'
import { sanitizeOptions } from '../src/records/plugin'
import { enTranslations } from '../src/translations/languages/en'

describe('the kinds of place and facility', () => {
  it('name icons Lucide ships, and labels the namespace carries', () => {
    for (const kind of [...PLACE_KINDS, ...FACILITY_KINDS]) {
      expect(dynamicIconImports, kind.icon).toHaveProperty(kind.icon)
      const key = kind.label.replace('content:', '')
      expect(enTranslations.content, kind.label).toHaveProperty([key])
    }
  })

  it('answers the icon of a stored kind, and nothing for one no longer offered', () => {
    expect(iconOfKind(PLACE_KINDS, 'city')).toBe('building-2')
    expect(iconOfKind(PLACE_KINDS, 'retired')).toBeNull()
    expect(iconOfKind(PLACE_KINDS, null)).toBeNull()
  })
})

describe('the options', () => {
  it('apply every default, and take an app’s slugs over them', () => {
    const write = () => false
    const bare = sanitizeOptions({ access: { write } })
    expect(bare.slugs).toEqual({
      biographies: 'biographies',
      facilities: 'facilities',
      media: 'media',
      pages: 'pages',
      places: 'places',
      quotes: 'quotes',
      timelineEntries: 'timeline-entries',
    })

    const own = sanitizeOptions({
      access: { write },
      slugs: { media: 'uploads', places: 'sites' },
    })
    expect(own.slugs.places).toBe('sites')
    expect(own.slugs.media).toBe('uploads')
    expect(own.slugs.biographies).toBe('biographies')
  })

  it('refuses options without the rule for who writes', () => {
    expect(() =>
      sanitizeOptions({ access: {} } as unknown as Parameters<
        typeof sanitizeOptions
      >[0]),
    ).toThrow('`access.write` is required')
  })
})
