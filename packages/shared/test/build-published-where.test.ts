import { describe, expect, it } from 'vitest'

import type { Payload } from 'payload'

import {
  isPublished,
  buildPublishedWhere,
} from '../src/payload/build-published-where'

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

describe('buildPublishedWhere', () => {
  const payload = site(
    { defaultLocale: 'en' },
    { pages: { localizeStatus: true }, orders: { localizeStatus: false } },
  )

  it('is published in the language asked for, or in the default one', () => {
    expect(buildPublishedWhere(payload, 'pages', 'hi')).toEqual({
      or: [plain, { '_status.en': { equals: 'published' } }],
    })
    // No language named: whatever the request's turns out to be.
    expect(buildPublishedWhere(payload, 'pages')).toEqual({
      or: [plain, { '_status.en': { equals: 'published' } }],
    })
  })

  it('asks once in the default language', () => {
    expect(buildPublishedWhere(payload, 'pages', 'en')).toEqual(plain)
  })

  it('asks plainly where status is not kept per language', () => {
    expect(buildPublishedWhere(payload, 'orders', 'hi')).toEqual(plain)
    expect(buildPublishedWhere(payload, 'unknown', 'hi')).toEqual(plain)
    expect(
      buildPublishedWhere(
        site(false, { pages: { localizeStatus: false } }),
        'pages',
      ),
    ).toEqual(plain)
  })
})

describe("a document's stored status", () => {
  it('says published in one language or in any of several', () => {
    expect(isPublished('published')).toBe(true)
    expect(isPublished({ en: 'draft', es: 'published' })).toBe(true)
    expect(isPublished({ en: 'draft' })).toBe(false)
    expect(isPublished('draft')).toBe(false)
    expect(isPublished(null)).toBe(false)
  })
})
