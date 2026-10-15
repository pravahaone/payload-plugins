import { describe, expect, it } from 'vitest'

import type { Payload } from 'payload'

import { publishedWhere } from '../src/payload/published-where'

const site = (
  localization: false | { defaultLocale: string },
  collections: Record<string, { localizeStatus?: boolean } | false>,
) =>
  ({
    collections: Object.fromEntries(
      Object.entries(collections).map(([slug, drafts]) => [
        slug,
        { config: { versions: drafts === false ? undefined : { drafts } } },
      ]),
    ),
    config: { localization },
  }) as unknown as Payload

const plain = { _status: { equals: 'published' } }

describe('publishedWhere', () => {
  const payload = site(
    { defaultLocale: 'en' },
    { pages: { localizeStatus: true }, orders: { localizeStatus: false } },
  )

  it('is published in the language asked for, or in the default one', () => {
    expect(publishedWhere(payload, 'pages', 'hi')).toEqual({
      or: [plain, { '_status.en': { equals: 'published' } }],
    })
    // No language named: whatever the request's turns out to be.
    expect(publishedWhere(payload, 'pages')).toEqual({
      or: [plain, { '_status.en': { equals: 'published' } }],
    })
  })

  it('asks once in the default language', () => {
    expect(publishedWhere(payload, 'pages', 'en')).toEqual(plain)
  })

  it('asks plainly where status is not kept per language', () => {
    expect(publishedWhere(payload, 'orders', 'hi')).toEqual(plain)
    expect(publishedWhere(payload, 'unknown', 'hi')).toEqual(plain)
    expect(
      publishedWhere(
        site(false, { pages: { localizeStatus: false } }),
        'pages',
      ),
    ).toEqual(plain)
  })
})
