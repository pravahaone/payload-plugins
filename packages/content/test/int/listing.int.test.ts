import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  getPayload,
  type GroupField,
  type Payload,
  type RelationshipField,
  type TextField,
} from 'payload'
import { fieldAffectsData, generateKeyBetween } from 'payload/shared'

import config from '../../dev/payload.config'
import { findField } from '../../src/blocks/listing/config'
import { getListableRegistrations } from '../../src/blocks/listing/registry'
import { getContentRegistry } from '../../src/registry'
import { getListingItems } from '../../src/server/listing'

/**
 * On the content module's own config: the
 * listing block completed from what the module registered, and the items it
 * fetches (a collection narrowed by a filter, a hand-picked selection in
 * its order, the children of a page) as a visitor may read them.
 */

let payload: Payload
const stamp = Date.now().toString(36)

/** The least a post body can be. */
const body = (text: string) => ({
  root: {
    children: [
      {
        children: [{ format: 0, text, type: 'text', version: 1 }],
        direction: null,
        format: '',
        indent: 0,
        type: 'paragraph',
        version: 1,
      },
    ],
    direction: null,
    format: '',
    indent: 0,
    type: 'root',
    version: 1,
  },
})

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('the listing block', () => {
  it('is in the page set, completed from the registry', () => {
    const { blocks } = getContentRegistry(payload)
    expect(blocks.sets.get('page')).toContain('listing')
    expect(blocks.sets.get('page')).not.toContain('archive')
    const block = payload.config.blocks?.find(({ slug }) => slug === 'listing')
    expect(block).toBeDefined()
    const registered = getListableRegistrations(payload.config).map(
      (entry) => entry.collection,
    )
    expect(registered).toEqual([
      'pages',
      'posts',
      'biographies',
      'places',
      'facilities',
      'timeline-entries',
      'quotes',
      'albums',
      'album-photos',
    ])
    const selectedDocs = findField<RelationshipField>(
      block!.fields,
      'selectedDocs',
    )!
    expect(selectedDocs.relationTo).toEqual(registered)
    const filters = findField<GroupField>(block!.fields, 'filters')!
    expect(
      filters.fields.map((field) =>
        fieldAffectsData(field) ? field.name : field.type,
      ),
    ).toEqual([
      'pages',
      'posts',
      'places',
      'facilities',
      'timelineEntries',
      'quotes',
      'albums',
      'albumPhotos',
    ])
    const view = findField<TextField>(block!.fields, 'view')!
    const options = (
      view.admin!.components!.Field as {
        clientProps: { options: Record<string, { value: string }[]> }
      }
    ).clientProps.options
    expect(
      options['collection:biographies']!.map(({ value }) => value),
    ).toEqual(['list', 'cards', 'gallery'])
    expect(
      options['collection:timeline-entries']!.map(({ value }) => value),
    ).toEqual(['list', 'cards', 'timeline', 'gallery'])
  })

  it('refuses a view the collection cannot feed, and a look nobody registered', async () => {
    const page = (layout: Record<string, unknown>) =>
      payload.create({
        collection: 'pages',
        data: {
          _status: 'published',
          hero: { type: 'none' },
          layout: [
            { blockType: 'listing', populateBy: 'collection', ...layout },
          ],
          slug: `listing-refused-${stamp}-${crypto.randomUUID()}`,
          title: `Refused ${stamp}`,
        } as never,
        overrideAccess: true,
      })
    await expect(
      page({ collection: 'biographies', view: 'timeline' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      page({ collection: 'posts', variant: 'nobody', view: 'cards' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      page({ collection: 'users', view: 'list' }),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('says that nothing draws a view, whatever the view was to show', async () => {
    const refusal = async (layout: Record<string, unknown>) => {
      try {
        await payload.create({
          collection: 'pages',
          data: {
            _status: 'published',
            hero: { type: 'none' },
            layout: [{ blockType: 'listing', ...layout }],
            slug: `listing-undrawn-${stamp}-${crypto.randomUUID()}`,
            title: `Undrawn ${stamp}`,
          } as never,
          overrideAccess: true,
        })
      } catch (error) {
        return (
          error as { data?: { errors?: { message: string }[] } }
        ).data?.errors?.map(({ message }) => message)
      }
      return undefined
    }
    // No variant of the carousel is registered here, so nothing draws one. A
    // post has the picture a carousel needs: what a post carries is not why.
    const undrawn = ['Nothing draws a carousel yet.']
    expect(
      await refusal({
        collection: 'posts',
        populateBy: 'collection',
        view: 'carousel',
      }),
    ).toEqual(undrawn)
    expect(await refusal({ populateBy: 'children', view: 'carousel' })).toEqual(
      undrawn,
    )
    expect(
      await refusal({ populateBy: 'selection', view: 'carousel' }),
    ).toEqual(undrawn)
    // A view that is drawn and that the collection cannot feed keeps its own
    // reason: a biography has no date for a timeline.
    expect(
      await refusal({
        collection: 'biographies',
        populateBy: 'collection',
        view: 'timeline',
      }),
    ).toEqual([
      'A timeline cannot show biographies: its items lack what the view needs.',
    ])
  })

  it('lists a collection narrowed by a filter, newest first, only what a visitor may read', async () => {
    const tag = await payload.create({
      collection: 'tags',
      data: { slug: `listed-${stamp}`, title: `Listed ${stamp}` },
      overrideAccess: true,
    })
    const post = (title: string, data: Record<string, unknown>) =>
      payload.create({
        collection: 'posts',
        data: {
          content: body(title),
          slug: `${title}-${stamp}`.toLowerCase().replace(/\s+/g, '-'),
          title: `${title} ${stamp}`,
          ...data,
        } as never,
        overrideAccess: true,
      })
    const older = await post('Older', {
      _status: 'published',
      publishedAt: '2026-01-01T00:00:00.000Z',
      tags: [tag.id],
    })
    const newer = await post('Newer', {
      _status: 'published',
      publishedAt: '2026-06-01T00:00:00.000Z',
      tags: [tag.id],
    })
    await post('Elsewhere', {
      _status: 'published',
      publishedAt: '2026-07-01T00:00:00.000Z',
    })
    await post('Unpublished', {
      _status: 'draft',
      publishedAt: '2026-08-01T00:00:00.000Z',
      tags: [tag.id],
    })
    const items = await getListingItems(
      payload,
      {
        collection: 'posts',
        filters: { posts: { tags: [tag.id] } },
        limit: 6,
        sort: 'newest',
        populateBy: 'collection',
      },
      { locale: 'en' },
    )
    expect(items.map((item) => item.id)).toEqual([newer.id, older.id])
    expect(items[0]).toMatchObject({
      collection: 'posts',
      date: '2026-06-01T00:00:00.000Z',
      href: `/en/articles/newer-${stamp}`,
      title: `Newer ${stamp}`,
    })
    const windowed = await getListingItems(
      payload,
      {
        collection: 'posts',
        filters: { posts: { tags: [tag.id] } },
        populateBy: 'collection',
        window: { until: '2026-03-01T00:00:00.000Z' },
      },
      { locale: 'en' },
    )
    expect(windowed.map((item) => item.id)).toEqual([older.id])
  })

  it('keeps a hand-picked selection in its order, across collections, and links a record where it says', async () => {
    const speaker = await payload.create({
      collection: 'biographies',
      data: {
        _status: 'published',
        link: { type: 'url', url: 'https://example.org/speaker' },
        name: `Speaker ${stamp}`,
        role: 'Keynote',
      } as never,
      overrideAccess: true,
    })
    const post = await payload.create({
      collection: 'posts',
      data: {
        _status: 'published',
        content: body('Picked'),
        slug: `picked-${stamp}`,
        title: `Picked ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const items = await getListingItems(
      payload,
      {
        selectedDocs: [
          { relationTo: 'biographies', value: speaker.id },
          { relationTo: 'posts', value: post.id },
        ],
        populateBy: 'selection',
      },
      { locale: 'en' },
    )
    expect(items.map((item) => [item.collection, item.title])).toEqual([
      ['biographies', `Speaker ${stamp}`],
      ['posts', `Picked ${stamp}`],
    ])
    expect(items[0]).toMatchObject({
      href: 'https://example.org/speaker',
      summary: 'Keynote',
    })
  })

  it('shows every document of a selection, past the limit stored with it', async () => {
    const chosen = []
    for (const at of [1, 2, 3, 4, 5, 6, 7]) {
      chosen.push(
        await payload.create({
          collection: 'posts',
          data: {
            _status: 'published',
            content: body('Chosen'),
            slug: `chosen-${stamp}-${at}`,
            title: `Chosen ${stamp} ${at}`,
          } as never,
          overrideAccess: true,
        }),
      )
    }
    chosen.reverse()
    const items = await getListingItems(
      payload,
      {
        limit: 6,
        populateBy: 'selection',
        selectedDocs: chosen.map(({ id }) => ({
          relationTo: 'posts',
          value: id,
        })),
      },
      { locale: 'en' },
    )
    expect(items.map((item) => item.title)).toEqual(
      chosen.map(({ title }) => title),
    )
  })

  it('lists what is coming for a calendar, from today, soonest first', async () => {
    const day = (offset: number) =>
      new Date(Date.now() + offset * 24 * 60 * 60 * 1000).toISOString()
    // Places carry no schedule; posts carry a date, which a calendar reads
    // as a start, so the ahead window applies to them too.
    const post = (title: string, publishedAt: string) =>
      payload.create({
        collection: 'posts',
        data: {
          _status: 'published',
          content: body(title),
          publishedAt,
          slug: `${title}-${stamp}`.toLowerCase().replace(/\s+/g, '-'),
          title: `${title} ${stamp}`,
        } as never,
        overrideAccess: true,
      })
    const past = await post('Cal past', day(-2))
    const soon = await post('Cal soon', day(1))
    const later = await post('Cal later', day(5))
    const items = await getListingItems(
      payload,
      { collection: 'posts', populateBy: 'collection', view: 'calendar' },
      { locale: 'en' },
    )
    const ids = items.map((item) => item.id)
    expect(ids).not.toContain(past.id)
    expect(ids.indexOf(soon.id)).toBeGreaterThan(-1)
    expect(ids.indexOf(soon.id)).toBeLessThan(ids.indexOf(later.id))
  })

  it('lists the children of the page it is on, by their stored path', async () => {
    const parent = await payload.create({
      collection: 'pages',
      data: {
        _status: 'published',
        hero: { type: 'none' },
        layout: [
          { blockType: 'listing', populateBy: 'children', view: 'list' },
        ],
        slug: `hub-${stamp}`,
        title: `Hub ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    for (const title of ['Beta', 'Alpha']) {
      await payload.create({
        collection: 'pages',
        data: {
          _status: 'published',
          hero: { type: 'none' },
          layout: [{ blockType: 'content', columns: [] }],
          parent: parent.id,
          slug: title.toLowerCase(),
          title: `${title} ${stamp}`,
        } as never,
        overrideAccess: true,
      })
    }
    const items = await getListingItems(
      payload,
      { populateBy: 'children', sort: 'title' },
      {
        document: { collection: 'pages', id: String(parent.id) },
        locale: 'en',
      },
    )
    expect(items.map((item) => item.href)).toEqual([
      `/en/hub-${stamp}/alpha`,
      `/en/hub-${stamp}/beta`,
    ])
  })

  it('lists a page’s children, and the pages beneath one, in the order editors dragged', async () => {
    const hub = await payload.create({
      collection: 'pages',
      data: {
        _status: 'published',
        hero: { type: 'none' },
        layout: [{ blockType: 'content', columns: [] }],
        slug: `teachers-${stamp}`,
        title: `Teachers ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const child = (title: string) =>
      payload.create({
        collection: 'pages',
        data: {
          _status: 'published',
          hero: { type: 'none' },
          layout: [{ blockType: 'content', columns: [] }],
          parent: hub.id,
          slug: title.toLowerCase(),
          title: `${title} ${stamp}`,
        } as never,
        overrideAccess: true,
      })
    const first = await child('Bennett')
    await child('Okafor')
    const newest = await child('Abbott')
    // A drag to the top: a key before the first, as the list's handle
    // asks Payload for one.
    await payload.update({
      collection: 'pages',
      data: {
        _order: generateKeyBetween(null, (first as { _order: string })._order),
      } as never,
      id: newest.id,
      overrideAccess: true,
    })
    const titles = (items: { title: string }[]) =>
      items.map((item) => item.title.replace(` ${stamp}`, ''))
    const order = ['Abbott', 'Bennett', 'Okafor']
    expect(
      titles(
        await getListingItems(
          payload,
          { populateBy: 'children' },
          {
            document: { collection: 'pages', id: String(hub.id) },
            locale: 'en',
          },
        ),
      ),
    ).toEqual(order)
    expect(
      titles(
        await getListingItems(
          payload,
          {
            collection: 'pages',
            filters: { pages: { parent: hub.id } },
            populateBy: 'collection',
          },
          { locale: 'en' },
        ),
      ),
    ).toEqual(order)
  })

  it('names where each item is, read through a relationship, for a look to show', async () => {
    // A registration whose `location` reads a related document's name, as
    // an event's reads its venue's: here a page's parent, by title.
    const { listable } = getContentRegistry(payload)
    const pages = listable.get('pages')!
    listable.set('pages', {
      ...pages,
      fields: { ...pages.fields, location: 'parent.title' },
    })
    try {
      const parent = await payload.create({
        collection: 'pages',
        data: {
          _status: 'published',
          hero: { type: 'none' },
          layout: [{ blockType: 'content', columns: [] }],
          slug: `hall-${stamp}`,
          title: `Hall ${stamp}`,
        } as never,
        overrideAccess: true,
      })
      await payload.create({
        collection: 'pages',
        data: {
          _status: 'published',
          hero: { type: 'none' },
          layout: [{ blockType: 'content', columns: [] }],
          parent: parent.id,
          slug: 'open-evening',
          title: `Open evening ${stamp}`,
        } as never,
        overrideAccess: true,
      })
      const [item] = await getListingItems(
        payload,
        { populateBy: 'children' },
        {
          document: { collection: 'pages', id: String(parent.id) },
          locale: 'en',
        },
      )
      expect(item).toMatchObject({
        location: `Hall ${stamp}`,
        title: `Open evening ${stamp}`,
      })
    } finally {
      listable.set('pages', pages)
    }
  })

  it('prints a timeline’s dates as far as they are known, oldest first, narrowed by a person or to this month in any year', async () => {
    const month = new Date().getUTCMonth()
    const person = await payload.create({
      collection: 'biographies',
      data: {
        _status: 'published',
        name: `A teacher ${stamp}`,
        slug: `teacher-${stamp}`,
      },
      overrideAccess: true,
    })
    const entry = (title: string, when: Record<string, unknown>, extra = {}) =>
      payload.create({
        collection: 'timeline-entries',
        data: {
          _status: 'published',
          title: `${title} ${stamp}`,
          when,
          ...extra,
        } as never,
        overrideAccess: true,
      })
    const firstMeeting = await entry(
      'First meeting',
      {
        date: new Date(Date.UTC(1878, month, 14, 12)).toISOString(),
        precision: 'day',
      },
      { biographies: [person.id] },
    )
    const founding = await entry('Founding', {
      date: '1847-05-20T12:00:00.000Z',
      precision: 'year',
    })
    const visit = await entry('Visit', {
      circa: true,
      date: new Date(Date.UTC(1900, (month + 6) % 12, 9, 12)).toISOString(),
      precision: 'month',
    })
    const ours = <T extends { id: string }>(items: T[]) =>
      items.filter((item) =>
        [firstMeeting.id, founding.id, visit.id].some(
          (id) => String(id) === item.id,
        ),
      )
    const timeline = ours(
      await getListingItems(
        payload,
        {
          collection: 'timeline-entries',
          limit: 100,
          populateBy: 'collection',
        },
        { locale: 'en' },
      ),
    )
    expect(timeline.map((item) => item.id)).toEqual(
      [founding.id, firstMeeting.id, visit.id].map(String),
    )
    expect(timeline[0]).toMatchObject({
      date: '1847-01-01T12:00:00.000Z',
      dated: { precision: 'year' },
      title: `Founding ${stamp}`,
    })
    expect(timeline[2]?.dated).toEqual({ circa: true, precision: 'month' })

    const his = await getListingItems(
      payload,
      {
        collection: 'timeline-entries',
        filters: { timelineEntries: { biographies: [person.id] } },
        populateBy: 'collection',
      },
      { locale: 'en' },
    )
    expect(his.map((item) => item.id)).toEqual([String(firstMeeting.id)])

    const thisMonth = ours(
      await getListingItems(
        payload,
        {
          collection: 'timeline-entries',
          limit: 100,
          populateBy: 'collection',
          window: { thisMonth: true },
        },
        { locale: 'en' },
      ),
    )
    expect(thisMonth.map((item) => item.id)).toEqual([String(firstMeeting.id)])
  })

  it('refuses this month for a collection whose dates keep no precision', async () => {
    await expect(
      payload.create({
        collection: 'pages',
        data: {
          _status: 'published',
          hero: { type: 'none' },
          layout: [
            {
              blockType: 'listing',
              collection: 'posts',
              populateBy: 'collection',
              view: 'list',
              window: { thisMonth: true },
            },
          ],
          slug: `this-month-${stamp}`,
          title: `This month ${stamp}`,
        } as never,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({ status: 400 })
  })
})

describe('a listing on a cached page', () => {
  it('is purged when a listable document is published, withdrawn or deleted, and not by a draft', async () => {
    const { getContentOptions } = await import('../../src/options')
    const options = getContentOptions(payload) as {
      revalidate?: { path: (path: string) => void; tag: (tag: string) => void }
    }
    const before = options.revalidate
    const tags: string[] = []
    options.revalidate = { path: () => undefined, tag: (tag) => tags.push(tag) }
    try {
      const album = await payload.create({
        collection: 'albums',
        data: { access: 'member', title: 'Purged album' } as never,
        overrideAccess: true,
      })
      tags.length = 0
      await payload.update({
        collection: 'albums',
        data: { title: 'A draft' } as never,
        draft: true,
        id: album.id,
        overrideAccess: true,
      })
      expect(tags).not.toContain('listing')
      await payload.update({
        collection: 'albums',
        data: { _status: 'published' } as never,
        id: album.id,
        overrideAccess: true,
      })
      expect(tags).toContain('listing')
      tags.length = 0
      await payload.delete({
        collection: 'albums',
        id: album.id,
        overrideAccess: true,
      })
      expect(tags).toContain('listing')
    } finally {
      options.revalidate = before
    }
  })
})
