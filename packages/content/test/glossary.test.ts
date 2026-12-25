import { describe, expect, it } from 'vitest'

import type { Config } from 'payload'

import {
  content,
  getGlossaryPath,
  type ContentAccess,
  type ContentOptions,
} from '../src'
import { CONTENT_PERMISSIONS } from '../src/permissions'

const access = Object.fromEntries(
  Object.keys(CONTENT_PERMISSIONS).map((key) => [key, () => true]),
) as unknown as ContentAccess

/** Runs the plugins in their order, as `buildConfig` does. */
const buildApp = async (
  options: Partial<ContentOptions> = {},
): Promise<Config> => {
  const plugins = content({ access, notify: { legal: () => [] }, ...options })
  let config = {
    collections: [
      { slug: 'users', auth: true, fields: [] },
      { slug: 'media', fields: [], upload: true },
    ],
    plugins,
    secret: 'glossary',
  } as unknown as Config
  for (const plugin of [...plugins].sort(
    (one, other) => (one.order ?? 0) - (other.order ?? 0),
  )) {
    config = await plugin(config)
  }
  return config
}

const getSlugs = ({ collections = [] }: Config): string[] =>
  collections.map(({ slug }) => slug)

describe('the glossary option', () => {
  it('is off by default, and its page is free for the app', async () => {
    const config = await buildApp()
    expect(getSlugs(config)).not.toContain('glossary')
    expect(getGlossaryPath(config)).toBe(false)
  })

  it('adds the collection and takes its page', async () => {
    const config = await buildApp({ glossary: true })
    expect(getSlugs(config)).toContain('glossary')
    expect(getGlossaryPath(config)).toBe('/glossary')
  })

  it('puts the page at the app’s path', async () => {
    const config = await buildApp({ glossary: { path: '/words/' } })
    expect(getSlugs(config)).toContain('glossary')
    expect(getGlossaryPath(config)).toBe('/words')
  })

  it('takes the app’s slug and its own fields', async () => {
    const config = await buildApp({
      glossary: true,
      overrides: {
        glossary: ({ defaultCollection }) => ({
          ...defaultCollection,
          fields: [
            ...defaultCollection.fields,
            { name: 'pronunciation', type: 'text' },
          ],
        }),
      },
      slugMap: { glossary: 'terms' },
    })
    expect(
      config.collections?.find(({ slug }) => slug === 'terms')?.fields,
    ).toContainEqual({ name: 'pronunciation', type: 'text' })
  })
})
