import { describe, expect, it } from 'vitest'

import {
  CONTENT_OPTIONS_KEY,
  CONTENT_PLUGIN_SLUG,
  CONTENT_SLUGS,
  requireContentSlugMap,
} from '../src/slugs'

describe('requireContentSlugMap', () => {
  it('reads the map content kept once it has run', () => {
    const config = {
      custom: { [CONTENT_OPTIONS_KEY]: { slugMap: { pages: 'sections' } } },
    }
    expect(
      requireContentSlugMap(config, { [CONTENT_PLUGIN_SLUG]: {} }, 'reader')
        .pages,
    ).toBe('sections')
  })

  it('takes the defaults where content is not installed', () => {
    expect(requireContentSlugMap({}, {}, 'reader')).toEqual(CONTENT_SLUGS)
  })

  it('refuses to boot where content is installed but has not run yet', () => {
    expect(() =>
      requireContentSlugMap(
        {},
        { [CONTENT_PLUGIN_SLUG]: {} },
        'locationPlugin',
      ),
    ).toThrow(/locationPlugin reads content's slugs at its run/)
  })
})
