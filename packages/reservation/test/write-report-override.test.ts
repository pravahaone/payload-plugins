import { describe, expect, it } from 'vitest'

import type { Config } from 'payload'

import { configureWriteReportButton } from '../src/plugin'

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

const getField = (config: Config) =>
  (
    config.collections!.find(({ slug }) => slug === 'events')!.fields[0] as {
      admin: { components: { Field: { clientProps?: unknown; path: string } } }
    }
  ).admin.components.Field

const OPTIONS = { slugMap: { posts: 'posts' } } as never

describe('"Write the report" on an event', () => {
  it('keeps a component the site’s override set', () => {
    const own = { path: '/components/my-report#MyReport' }
    const config = configWith(own)
    configureWriteReportButton(config, OPTIONS, true)
    expect(getField(config)).toEqual(own)
  })

  it('fits the plugin’s own component to the posts', () => {
    const config = configWith({
      clientProps: { posts: 'posts' },
      path: '@pravahaone/payload-reservation/client#WriteReportButton',
    })
    configureWriteReportButton(config, OPTIONS, true)
    expect(getField(config).clientProps).toEqual({
      location: true,
      posts: 'posts',
    })
  })
})
