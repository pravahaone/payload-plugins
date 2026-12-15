import { dynamicIconImports } from 'lucide-react/dynamic'
import { describe, expect, it } from 'vitest'

import type { LabelFunction, OptionObject, SelectField } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import {
  createBiographiesCollection,
  createPlacesCollection,
  createQuotesCollection,
} from '../src/records/collections'
import { FACILITY_KINDS, findKindIcon, PLACE_KINDS } from '../src/records/kinds'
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
    expect(findKindIcon(PLACE_KINDS, 'city')).toBe('building-2')
    expect(findKindIcon(PLACE_KINDS, 'retired')).toBeNull()
    expect(findKindIcon(PLACE_KINDS, null)).toBeNull()
  })
})

describe('the options', () => {
  it('keep drafts from a signed-in reader who may not write the records', async () => {
    const write = ({ req }: { req: { user?: { staff?: boolean } | null } }) =>
      Boolean(req.user?.staff)
    const { read } = sanitizeOptions({ access: { write } as never }).access
    const args = (user: unknown) =>
      ({ req: { locale: 'en', payload: { config: {} }, user } }) as never
    expect(await read(args({ staff: true }))).toBe(true)
    expect(await read(args({ staff: false }))).not.toBe(true)
  })

  it('apply every default, and take an app’s slugs over them', () => {
    const write = () => false
    const bare = sanitizeOptions({ access: { write } })
    expect(bare.slugMap).toEqual({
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
      slugMap: { media: 'uploads', places: 'sites' },
    })
    expect(own.slugMap.places).toBe('sites')
    expect(own.slugMap.media).toBe('uploads')
    expect(own.slugMap.biographies).toBe('biographies')
  })

  it('offer the plugin’s kinds, or the app’s in their place', () => {
    const write = () => false
    expect(sanitizeOptions({ access: { write } }).kinds).toEqual({
      facilities: FACILITY_KINDS,
      places: PLACE_KINDS,
    })
    const museum = { icon: 'landmark', label: 'Museum', value: 'museum' }
    const own = sanitizeOptions({
      access: { write },
      kinds: { places: [...PLACE_KINDS, museum] },
    })
    expect(own.kinds.places).toContain(museum)
    expect(own.kinds.facilities).toBe(FACILITY_KINDS)
    const kind = createPlacesCollection(own).fields.find(
      (field) => fieldAffectsData(field) && field.name === 'kind',
    )
    expect(kind).toMatchObject({
      options: expect.arrayContaining([{ label: 'Museum', value: 'museum' }]),
    })
  })

  it('label an app’s kind by a plain string, or by a key the app words', () => {
    const { fields } = createPlacesCollection(
      sanitizeOptions({
        access: { write: () => false },
        kinds: {
          places: [
            { icon: 'landmark', label: 'Museum', value: 'museum' },
            { icon: 'trees', label: 'content:kinds.park', value: 'park' },
          ],
        },
      }),
    )
    const kind = fields.find(
      (field) => fieldAffectsData(field) && field.name === 'kind',
    ) as SelectField
    const [museum, park] = (kind.options as OptionObject[]).map(
      ({ label }) => label,
    )
    expect(museum).toBe('Museum')
    // Read through the panel's `t`, where the site's `i18n.translations` win.
    expect(
      (park as LabelFunction)({
        i18n: {} as never,
        t: ((key: string) => `worded ${key}`) as never,
      }),
    ).toBe('worded content:kinds.park')
  })

  it('refuses options without the rule for who writes', () => {
    expect(() =>
      sanitizeOptions({ access: {} } as unknown as Parameters<
        typeof sanitizeOptions
      >[0]),
    ).toThrow('`access.write` is required')
  })
})

describe('the marked-language fields', () => {
  const names = (fields: unknown) =>
    JSON.stringify(fields).match(/"name":"\w+"/g) ?? []
  const write = () => false

  it('are added only where the site lists languages', () => {
    const none = sanitizeOptions({ access: { write } })
    expect(names(createBiographiesCollection(none).fields)).not.toContain(
      '"name":"nameInScript"',
    )
    expect(names(createQuotesCollection(none).fields)).not.toContain(
      '"name":"original"',
    )

    const listed = sanitizeOptions({
      access: { write },
      languages: [{ label: 'Français', value: 'fr' }],
    })
    expect(names(createBiographiesCollection(listed).fields)).toEqual(
      expect.arrayContaining([
        '"name":"nameInScript"',
        '"name":"nameLanguage"',
      ]),
    )
    expect(names(createQuotesCollection(listed).fields)).toEqual(
      expect.arrayContaining([
        '"name":"original"',
        '"name":"originalLanguage"',
      ]),
    )
  })
})
