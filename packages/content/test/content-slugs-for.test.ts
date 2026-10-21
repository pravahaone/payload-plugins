import { describe, expect, it } from 'vitest'

import {
  CONTENT_OPTIONS_KEY,
  CONTENT_PLUGIN_SLUG,
  CONTENT_SLUGS,
  contentSlugsFor,
} from '../src/slugs'

describe('contentSlugsFor', () => {
  it('reads the map content kept once it has run', () => {
    const config = {
      custom: { [CONTENT_OPTIONS_KEY]: { slugs: { pages: 'sections' } } },
    }
    expect(
      contentSlugsFor(config, { [CONTENT_PLUGIN_SLUG]: {} }, 'reader').pages,
    ).toBe('sections')
  })

  it('takes the defaults where content is not installed', () => {
    expect(contentSlugsFor({}, {}, 'reader')).toEqual(CONTENT_SLUGS)
  })

  it('refuses to boot where content is installed but has not run yet', () => {
    expect(() =>
      contentSlugsFor({}, { [CONTENT_PLUGIN_SLUG]: {} }, 'locationPlugin'),
    ).toThrow(/locationPlugin reads content's slugs at its run/)
  })
})
