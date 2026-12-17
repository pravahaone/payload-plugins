import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  getFieldByPath,
  getPayload,
  type CollectionSlug,
  type Payload,
  type SanitizedCollectionConfig,
} from 'payload'

import config from '../../dev/standalone.config'
import {
  getEpubLocales,
  getPublicationOptions,
  resolvePublicationOptions,
} from '../../src/options'

/**
 * The plugin in a site that is not Pravaha: it
 * installs its four collections beside the content plugin it is built on,
 * answers checks by the fallback
 * predicate, carries the options it was given (the `epub` map above all),
 * and registers nothing with a platform that is not there.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const collection = (slug: string): SanitizedCollectionConfig =>
  (
    payload.collections as Record<string, { config: SanitizedCollectionConfig }>
  )[slug]!.config

const relationTo = (slug: string, fieldName: string): unknown => {
  const field = getFieldByPath({
    fields: collection(slug).flattenedFields,
    path: fieldName,
  })?.field
  return field && 'relationTo' in field ? field.relationTo : undefined
}

describe('publicationPlugin() without pravaha()', () => {
  it('boots with no Pravaha registry on the config', () => {
    expect(
      (payload.config.custom as { pravaha?: unknown } | undefined)?.pravaha,
    ).toBeUndefined()
  })

  it('installs its collections, pointed at the app’s own, and the task', () => {
    for (const slug of [
      'publications',
      'publication-entries',
      'series',
      'publication-files',
    ]) {
      expect(payload.collections[slug as 'publications'], slug).toBeDefined()
    }
    // The content plugin names `media`, `users` and `biographies` itself,
    // so this site keeps those slugs and the option is exercised on its
    // defaults here and on a site's values below.
    expect(relationTo('publications', 'cover')).toBe('media')
    expect(relationTo('publications', 'byline')).toBe('biographies')
    expect(relationTo('publications', 'authors')).toBe('users')
    expect(relationTo('publication-entries', 'byline')).toBe('biographies')
    expect(relationTo('publication-entries', 'authors')).toBe('users')
    expect(
      (payload.config.jobs.tasks ?? []).map((task) => task.slug),
    ).toContain('publicationGenerateEpub')
  })

  it('takes the app’s override and its files directory', () => {
    expect(collection('series').admin?.group).toBe('Library')
    expect(collection('publication-files').upload).toMatchObject({
      staticDir: expect.stringMatching(/standalone-files$/),
    })
  })

  it('holds the options it was given, with defaults for the rest', () => {
    const options = getPublicationOptions(payload)
    expect(options.basePath).toBe('/library')
    expect(options.slugMap).toEqual({
      biographies: 'biographies',
      media: 'media',
      users: 'users',
    })
    expect(
      resolvePublicationOptions({
        access: options.access,
        slugMap: { biographies: 'people' as CollectionSlug },
      }).slugMap,
    ).toEqual({ biographies: 'people', media: 'media', users: 'users' })
    expect(options.kinds.map(({ value }) => value)).toEqual([
      'periodical',
      'book',
      'course',
      'report',
    ])
    expect(options.epub).toEqual({
      book: {},
      course: { locales: ['en'] },
      periodical: {},
      report: false,
    })
    const asking = (user: unknown) => ({
      req: { payload, user: user as never },
    })
    expect(options.access.readRestrictedPublications(asking({ id: 1 }))).toBe(
      true,
    )
    expect(options.access.readRestrictedPublications(asking(null))).toBe(false)
  })

  it('offers the app’s kinds under their labels, the first a new publication’s', async () => {
    const field = getFieldByPath({
      fields: collection('publications').flattenedFields,
      path: 'kind',
    })?.field
    expect(field).toMatchObject({ type: 'text', defaultValue: 'periodical' })
    expect(
      (field!.admin!.components as { Field: { clientProps: unknown } }).Field
        .clientProps,
    ).toEqual({
      options: {
        '': [
          {
            label: { key: 'publication:kinds.periodical' },
            value: 'periodical',
          },
          { label: 'Book', value: 'book' },
          { label: 'Course', value: 'course' },
          { label: 'Report', value: 'report' },
        ],
      },
    })
    const stamp = Date.now().toString(36)
    // A draft is not validated, so the refusal is asked of a published one.
    const titled = (title: string, data: object = {}) =>
      payload.create({
        collection: 'publications',
        data: {
          _status: 'draft',
          access: 'public',
          slug: `${title}-${stamp}`,
          title,
          ...data,
        } as never,
        overrideAccess: true,
      })
    expect((await titled('issue')).kind).toBe('periodical')
    expect((await titled('book', { kind: 'book' })).kind).toBe('book')
    await expect(
      titled('pamphlet', { _status: 'published', kind: 'pamphlet' }),
    ).rejects.toThrow(/Kind/)
  })

  it('generates an ePub only for the kinds and languages the app said', () => {
    const published = (kind: 'book' | 'course' | 'pamphlet' | 'report') => ({
      _status: 'published',
      id: 'p',
      kind,
    })
    expect(getEpubLocales(payload, published('book'))).toEqual(['en', 'es'])
    expect(getEpubLocales(payload, published('course'))).toEqual(['en'])
    expect(getEpubLocales(payload, published('report'))).toEqual([])
    expect(getEpubLocales(payload, published('pamphlet'))).toEqual([])
    expect(
      getEpubLocales(payload, { ...published('book'), _status: 'draft' }),
    ).toEqual([])
    expect(
      getEpubLocales(payload, {
        ...published('book'),
        provenance: 'digitized',
      }),
    ).toEqual([])
  })

  it('registers nothing with a platform that is not there', () => {
    expect(
      (payload.config.custom as { pravaha?: unknown } | undefined)?.pravaha,
    ).toBeUndefined()
  })

  it('lets any signed-in user keep publications and read the restricted ones, by the fallback predicate', async () => {
    const create = collection('publications').access?.create
    const read = collection('publications').access?.read
    expect(create).toBeDefined()
    expect(read).toBeDefined()
    const req = (user: unknown) =>
      ({ payload, user }) as unknown as Parameters<
        NonNullable<typeof read>
      >[0]['req']
    expect(
      await create!({ req: req({ id: 'someone' }), slug: 'publications' }),
    ).toBe(true)
    expect(await create!({ req: req(null), slug: 'publications' })).toBe(false)
    // A signed-in user keeps publications here, so reads everything; a
    // visitor reads what is published and public.
    expect(
      await read!({ req: req({ id: 'someone' }), slug: 'publications' }),
    ).toBe(true)
    expect(await read!({ req: req(null), slug: 'publications' })).toEqual({
      and: [expect.anything(), { access: { in: ['public'] } }],
    })
  })
})

describe('a kind with no ePub', () => {
  it('stays unmarked as out of date, so the reader page never says the ePub is being prepared', async () => {
    const stamp = Date.now().toString(36)
    const book = await payload.create({
      collection: 'publications',
      data: {
        _status: 'published',
        access: 'public',
        kind: 'report',
        slug: `report-${stamp}`,
        title: `report ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'publication-entries',
      data: {
        _status: 'published',
        publication: book.id,
        title: `chapter ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const after = await payload.findByID({
      collection: 'publications',
      id: book.id,
      overrideAccess: true,
    })
    expect(after.epubChangedAt).toBeFalsy()
  })

  it('leaves a kind that has one marked out of date when an entry changes', async () => {
    const stamp = Date.now().toString(36)
    const course = await payload.create({
      collection: 'publications',
      data: {
        _status: 'published',
        access: 'public',
        kind: 'course',
        slug: `course-${stamp}`,
        title: `course ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'publication-entries',
      data: {
        _status: 'published',
        publication: course.id,
        title: `lesson ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const after = await payload.findByID({
      collection: 'publications',
      id: course.id,
      overrideAccess: true,
    })
    expect(after.epubChangedAt).toBeTruthy()
  })
})
