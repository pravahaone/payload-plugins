import { describe, expect, it } from 'vitest'

import type { Config } from 'payload'

import { fitWriteReport } from '../src/plugin'

const configWith = (Field: unknown): Config =>
  ({
    collections: [
      {
        slug: 'posts',
        custom: { kinds: [{ value: 'report' }] },
        fields: [{ name: 'location', type: 'relationship' }],
      },
      {
        slug: 'events',
        fields: [
          { name: 'writeReport', type: 'ui', admin: { components: { Field } } },
        ],
      },
    ],
  }) as unknown as Config

const fieldOf = (config: Config) =>
  (
    config.collections!.find(({ slug }) => slug === 'events')!.fields[0] as {
      admin: { components: { Field: { clientProps?: unknown; path: string } } }
    }
  ).admin.components.Field

const OPTIONS = { slugs: { posts: 'posts' } } as never

describe('"Write the report" on an event', () => {
  it('keeps a component the site’s override set', () => {
    const own = { path: '/components/my-report#MyReport' }
    const config = configWith(own)
    fitWriteReport(config, OPTIONS, true)
    expect(fieldOf(config)).toEqual(own)
  })

  it('fits the plugin’s own component to the posts', () => {
    const config = configWith({
      clientProps: { posts: 'posts' },
      path: '@pravahaone/payload-reservation/client#WriteReport',
    })
    fitWriteReport(config, OPTIONS, true)
    expect(fieldOf(config).clientProps).toEqual({
      location: true,
      posts: 'posts',
    })
  })
})
