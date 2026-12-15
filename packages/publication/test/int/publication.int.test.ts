import { readFileSync } from 'node:fs'
import path from 'node:path'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'
import { generateKeyBetween } from 'payload/shared'

import {
  getSearchableRegistrations,
  getPassedSearchAccessValues,
} from '@pravahaone/payload-content/registries'

import config from '../../dev/payload.config'
import { ACCESS_VALUES } from '../../src/access'
import { extractHeadings } from '../../src/lib/headings'
import { flattenTree } from '../../src/lib/tree'
import {
  getDownload,
  getEntries,
  getPublications,
  getSeries,
  getSeriesParts,
} from '../../src/server/read'
import { body, heading, paragraph } from '../fixtures'

/**
 * The content module and this module, on a site of their own, against a
 * real database: what `publicationPlugin()` installs and registers, the wall, the
 * stored paths, the heading anchors, and the ePub a publish generates.
 */

let payload: Payload
const stamp = Date.now().toString(36)

type User = { id: number | string }

const text = (value: string) => ({
  format: 0,
  text: value,
  type: 'text',
  version: 1,
})

/** Runs the queue until nothing is pending; a concurrency key holds duplicates back a round. */
const runAllJobs = async () => {
  for (let round = 0; round < 5; round += 1) {
    const { noJobsRemaining } = await payload.jobs.run({
      allQueues: true,
      overrideAccess: true,
    })
    if (noJobsRemaining) return
  }
}

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('publication()', () => {
  it('installs its collections; the files collection is an upload', () => {
    for (const slug of [
      'publications',
      'publication-entries',
      'series',
      'publication-files',
    ] as const) {
      expect(payload.collections[slug], slug).toBeDefined()
    }
    expect(payload.collections['publication-files']!.config.upload).toBeTruthy()
  })

  it('registers its collections for search', () => {
    expect(
      getSearchableRegistrations(payload).map((entry) => entry.collection),
    ).toEqual(expect.arrayContaining(['publications', 'publication-entries']))
  })

  it('registers the ePub task', () => {
    expect(payload.config.jobs.tasks?.map((task) => task.slug)).toContain(
      'publicationGenerateEpub',
    )
  })
})

describe('the wall', () => {
  let member: User
  let publicationId: number | string
  let entryId: number | string

  beforeAll(async () => {
    member = (await payload.create({
      collection: 'users',
      data: {
        email: `member-${stamp}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })) as User
    const publication = await payload.create({
      collection: 'publications',
      data: {
        _status: 'published',
        access: 'member',
        kind: 'periodical',
        slug: `walled-${stamp}`,
        title: 'Walled',
      } as never,
      overrideAccess: true,
    })
    publicationId = publication.id
    const entry = await payload.create({
      collection: 'publication-entries',
      data: {
        _status: 'published',
        body: body(heading('h2', 'Inside'), paragraph(text('Members only.'))),
        publication: publicationId,
        slug: 'inside',
        title: 'Inside',
      } as never,
      overrideAccess: true,
    })
    entryId = entry.id
  })

  it('hides a member publication and its entries from an anonymous reader', async () => {
    const publications = await payload.find({
      collection: 'publications',
      overrideAccess: false,
      where: { id: { equals: publicationId } },
    })
    expect(publications.totalDocs).toBe(0)
    const entries = await payload.find({
      collection: 'publication-entries',
      overrideAccess: false,
      where: { id: { equals: entryId } },
    })
    expect(entries.totalDocs).toBe(0)
  })

  it('shows them to a signed-in member', async () => {
    const entries = await payload.find({
      collection: 'publication-entries',
      overrideAccess: false,
      user: member as never,
      where: { id: { equals: entryId } },
    })
    expect(entries.totalDocs).toBe(1)
    expect(entries.docs[0]!.access).toBe('member')
  })

  it('copies a changed wall to the entries and files', async () => {
    await payload.update({
      collection: 'publications',
      id: publicationId,
      data: { access: 'public' } as never,
      overrideAccess: true,
    })
    const entry = await payload.findByID({
      collection: 'publication-entries',
      id: entryId,
      overrideAccess: true,
    })
    expect(entry.access).toBe('public')
    const anonymous = await payload.find({
      collection: 'publication-entries',
      overrideAccess: false,
      where: { id: { equals: entryId } },
    })
    expect(anonymous.totalDocs).toBe(1)
  })

  it('never shows a draft to a reader, whatever the wall', async () => {
    const draft = await payload.create({
      collection: 'publication-entries',
      data: {
        _status: 'draft',
        publication: publicationId,
        slug: 'draft',
        title: 'Draft',
      } as never,
      overrideAccess: true,
    })
    const found = await payload.find({
      collection: 'publication-entries',
      overrideAccess: false,
      user: member as never,
      where: { id: { equals: draft.id } },
    })
    expect(found.totalDocs).toBe(0)
  })
})

describe('entries', () => {
  let publicationId: number | string

  beforeAll(async () => {
    const publication = await payload.create({
      collection: 'publications',
      data: {
        _status: 'draft',
        access: 'public',
        kind: 'periodical',
        slug: `tree-${stamp}`,
        title: 'Tree',
      } as never,
      overrideAccess: true,
    })
    publicationId = publication.id
  })

  it('stores the path from the parent chain and moves children with a moved parent', async () => {
    const part = await payload.create({
      collection: 'publication-entries',
      data: {
        publication: publicationId,
        slug: 'part-1',
        title: 'Part 1',
      } as never,
      overrideAccess: true,
    })
    const lesson = await payload.create({
      collection: 'publication-entries',
      data: {
        parent: part.id,
        publication: publicationId,
        slug: 'lesson-1',
        title: 'Lesson 1',
      } as never,
      overrideAccess: true,
    })
    expect(part.path).toBe('part-1')
    expect(lesson.path).toBe('part-1/lesson-1')

    await payload.update({
      collection: 'publication-entries',
      id: part.id,
      data: { slug: 'unit-1' } as never,
      overrideAccess: true,
    })
    const moved = await payload.findByID({
      collection: 'publication-entries',
      id: lesson.id,
      overrideAccess: true,
    })
    expect(moved.path).toBe('unit-1/lesson-1')
  })

  it('refuses a parent from another publication', async () => {
    const other = await payload.create({
      collection: 'publications',
      data: {
        access: 'public',
        kind: 'periodical',
        slug: `other-${stamp}`,
        title: 'Other',
      } as never,
      overrideAccess: true,
    })
    const foreign = await payload.create({
      collection: 'publication-entries',
      data: {
        publication: other.id,
        slug: 'foreign',
        title: 'Foreign',
      } as never,
      overrideAccess: true,
    })
    await expect(
      payload.create({
        collection: 'publication-entries',
        data: {
          parent: foreign.id,
          publication: publicationId,
          slug: 'stray',
          title: 'Stray',
        } as never,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({
      data: {
        errors: [
          {
            message: expect.stringMatching(/another publication/),
            path: 'parent',
          },
        ],
      },
    })
  })

  it('refuses two entries at one path within a publication, and allows the slug elsewhere', async () => {
    await payload.create({
      collection: 'publication-entries',
      data: {
        publication: publicationId,
        slug: 'twice',
        title: 'Twice',
      } as never,
      overrideAccess: true,
    })
    await expect(
      payload.create({
        collection: 'publication-entries',
        data: {
          publication: publicationId,
          slug: 'twice',
          title: 'Twice again',
        } as never,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/invalid: slug/)
    const other = await payload.create({
      collection: 'publications',
      data: {
        access: 'public',
        kind: 'periodical',
        slug: `twice-${stamp}`,
        title: 'Twice',
      } as never,
      overrideAccess: true,
    })
    const elsewhere = await payload.create({
      collection: 'publication-entries',
      data: {
        publication: other.id,
        slug: 'twice',
        title: 'Twice elsewhere',
      } as never,
      overrideAccess: true,
    })
    expect(elsewhere.path).toBe('twice')
  })

  it('derives the slug from the title when none is given', async () => {
    const entry = await payload.create({
      collection: 'publication-entries',
      data: { publication: publicationId, title: 'A Derived Title' } as never,
      overrideAccess: true,
    })
    expect(entry.slug).toBe('a-derived-title')
    expect(entry.path).toBe('a-derived-title')
  })

  it('stores the body as given; the anchors are derived from the headings on read', async () => {
    const entry = await payload.create({
      collection: 'publication-entries',
      data: {
        body: body(heading('h2', 'Before'), paragraph(text('Body.'))),
        publication: publicationId,
        slug: 'headed',
        title: 'Headed',
      } as never,
      overrideAccess: true,
    })
    expect(extractHeadings(entry.body)).toEqual([
      { id: 'before', level: 2, text: 'Before' },
    ])
    // Nothing was written onto the node: the editor's own save, which keeps
    // only the node's own keys, changes nothing about the anchor.
    expect(
      (entry.body as { root: { children: Record<string, unknown>[] } }).root
        .children[0],
    ).not.toHaveProperty('id')
    const updated = await payload.update({
      collection: 'publication-entries',
      id: entry.id,
      data: { body: body(heading('h2', 'After')) } as never,
      overrideAccess: true,
    })
    expect(extractHeadings(updated.body)).toEqual([
      { id: 'after', level: 2, text: 'After' },
    ])
  })

  it('reads siblings in the order an editor dragged them to, a new entry last', async () => {
    const publication = await payload.create({
      collection: 'publications',
      data: {
        _status: 'published',
        access: 'public',
        kind: 'periodical',
        slug: `dragged-${stamp}`,
        title: 'Dragged',
      } as never,
      overrideAccess: true,
    })
    const entry = (title: string, parent?: number | string) =>
      payload.create({
        collection: 'publication-entries',
        data: {
          _status: 'published',
          parent,
          publication: publication.id,
          slug: title.toLowerCase(),
          title,
        } as never,
        overrideAccess: true,
      })
    const first = await entry('Opening')
    const middle = await entry('Middle')
    await entry('Beneath', middle.id)
    const newest = await entry('Closing')
    const titles = async () =>
      flattenTree(
        await getEntries({ locale: 'en', payload, user: null }, publication.id),
      ).map((item) => `${item.depth}:${item.entry.title}`)
    expect(await titles()).toEqual([
      '0:Opening',
      '0:Middle',
      '1:Beneath',
      '0:Closing',
    ])

    // A drag to the top: a key before the first, as the list's handle asks
    // Payload for one.
    await payload.update({
      collection: 'publication-entries',
      data: {
        _order: generateKeyBetween(null, (first as { _order: string })._order),
      } as never,
      id: newest.id,
      overrideAccess: true,
    })
    expect(await titles()).toEqual([
      '0:Closing',
      '0:Opening',
      '0:Middle',
      '1:Beneath',
    ])
  })
})

describe('series', () => {
  it('keeps the slug of the series pages from any publication', async () => {
    await expect(
      payload.create({
        collection: 'publications',
        data: {
          access: 'public',
          kind: 'periodical',
          title: 'Series',
        } as never,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({
      data: {
        errors: [
          {
            message: expect.stringMatching(/addresses of other pages/),
            path: 'slug',
          },
        ],
      },
    })
  })

  it('reads a series by its slug', async () => {
    const series = await payload.create({
      collection: 'series',
      data: { slug: `letters-${stamp}`, title: 'Letters' } as never,
      overrideAccess: true,
    })
    const reader = { locale: 'en', payload, user: null }
    expect((await getSeries(reader, `letters-${stamp}`))?.id).toBe(series.id)
    expect(await getSeries(reader, `nothing-${stamp}`)).toBeNull()
  })
})

describe('the archive', () => {
  it('keeps the slug of its further pages from any publication', async () => {
    await expect(
      payload.create({
        collection: 'publications',
        data: {
          access: 'public',
          kind: 'periodical',
          slug: 'page',
          title: 'Page',
        } as never,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({
      data: {
        errors: [
          {
            message: expect.stringMatching(/“page” is used/),
            path: 'slug',
          },
        ],
      },
    })
  })

  it('reaches every issue of a long run, the oldest included', async () => {
    const ids: (number | string)[] = []
    for (let issue = 0; issue < 101; issue += 1) {
      const publication = await payload.create({
        collection: 'publications',
        // Nothing to generate: the archive reads the publications only.
        context: { disableSideEffects: true },
        data: {
          _status: 'published',
          access: 'public',
          kind: 'book',
          publishedOn: new Date(Date.UTC(2000, 0, 1 + issue)).toISOString(),
          slug: `issue-${issue}-${stamp}`,
          title: `Issue ${issue}`,
        } as never,
        overrideAccess: true,
      })
      ids.push(publication.id)
    }
    const reader = { locale: 'en', payload, user: null }
    const first = await getPublications(reader, { kind: 'book' })
    expect(first).toMatchObject({ page: 1, totalDocs: 101, totalPages: 9 })
    expect(first.docs[0]?.id).toBe(ids[100])

    const read: (number | string)[] = []
    for (let page = 1; page <= first.totalPages; page += 1) {
      const { docs } = await getPublications(reader, { kind: 'book', page })
      read.push(...docs.map((publication) => publication.id))
    }
    // Newest first, each issue once.
    expect(read).toEqual([...ids].reverse())
    const past = await getPublications(reader, { kind: 'book', page: 10 })
    expect(past.docs).toEqual([])
  })

  it('reads every part of a long series, the last included', async () => {
    const quiet = { disableSideEffects: true }
    const series = await payload.create({
      collection: 'series',
      data: { slug: `column-${stamp}`, title: 'Column' } as never,
      overrideAccess: true,
    })
    const publication = await payload.create({
      collection: 'publications',
      context: quiet,
      data: {
        _status: 'published',
        access: 'public',
        kind: 'periodical',
        slug: `columns-${stamp}`,
        title: 'Columns',
      } as never,
      overrideAccess: true,
    })
    for (let part = 1; part <= 101; part += 1) {
      await payload.create({
        collection: 'publication-entries',
        context: quiet,
        data: {
          _status: 'published',
          part,
          publication: publication.id,
          series: series.id,
          slug: `part-${part}`,
          title: `Part ${part}`,
        } as never,
        overrideAccess: true,
      })
    }
    const parts = await getSeriesParts(
      { locale: 'en', payload, user: null },
      series.id,
    )
    expect(parts.map((entry) => entry.part)).toEqual(
      Array.from({ length: 101 }, (_, at) => at + 1),
    )
  })
})

describe('search', () => {
  it('finds an entry at its address within its publication, in the palette and on the search page', async () => {
    const { getSearchResults, getPaletteResults } =
      await import('@pravahaone/payload-content/search')
    const word = `zebracrossing${stamp}`
    const publication = await payload.create({
      collection: 'publications',
      data: {
        _status: 'published',
        access: 'public',
        kind: 'periodical',
        slug: `gazette-${stamp}`,
        title: `Gazette ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'publication-entries',
      data: {
        _status: 'published',
        body: body(paragraph(text('A chapter.'))),
        publication: publication.id,
        slug: `chapter-${stamp}`,
        title: `The ${word} chapter`,
      } as never,
      overrideAccess: true,
    })

    const address = `/en/publications/gazette-${stamp}/chapter-${stamp}`
    for (const search of [getPaletteResults, getSearchResults]) {
      const hits = await search({ locale: 'en', payload, query: word })
      expect(
        hits.map((hit) => [hit.title, hit.href]),
        search.name,
      ).toEqual([[`The ${word} chapter`, address]])
    }
  })
})

describe('the ePub', () => {
  it('is generated on publish, per language, and withheld while stale', async () => {
    const publication = await payload.create({
      collection: 'publications',
      data: {
        _status: 'draft',
        access: 'public',
        kind: 'periodical',
        printedByline: [{ name: 'Editorial Board' }],
        slug: `issue-${stamp}`,
        title: 'Issue',
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'publication-entries',
      data: {
        _status: 'published',
        body: body(heading('h2', 'Lead'), paragraph(text('The lead article.'))),
        printedByline: [{ name: 'Guest Writer' }],
        publication: publication.id,
        slug: 'lead',
        title: 'Lead',
      } as never,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'publications',
      id: publication.id,
      data: { _status: 'published' } as never,
      overrideAccess: true,
    })
    await runAllJobs()

    const files = await payload.find({
      collection: 'publication-files',
      where: {
        and: [
          { publication: { equals: publication.id } },
          { kind: { equals: 'epub' } },
        ],
      },
      overrideAccess: true,
    })
    expect(files.docs.map((file) => file.locale).sort()).toEqual(['en', 'es'])
    expect(files.docs[0]!.mimeType).toBe('application/epub+zip')
    expect(files.docs[0]!.access).toBe('public')
    // The printed names are the book's creator and the chapter's byline.
    const book = unzipSync(
      readFileSync(
        path.join(
          (
            payload.collections['publication-files']!.config.upload as {
              staticDir: string
            }
          ).staticDir,
          files.docs[0]!.filename!,
        ),
      ),
    )
    const xml = Object.values(book)
      .map((bytes) => strFromU8(bytes))
      .join('')
    expect(xml).toContain('>Editorial Board</dc:creator>')
    expect(xml).toContain('<p class="byline">Guest Writer</p>')
    // The contents go down to each chapter's h2 headings.
    expect(xml).toContain('<a href="chapter-001.xhtml#lead">Lead</a>')
    // The book is named by the site, not by the platform.
    expect(xml).not.toContain('urn:pravaha')
    expect(xml).toContain(
      `http://localhost:3000/publications/${String(publication.id)}/`,
    )

    const generated = await payload.findByID({
      collection: 'publications',
      id: publication.id,
      overrideAccess: true,
    })
    expect(generated.epubGeneratedAt).toBeTruthy()
    const offered = () =>
      payload
        .findByID({
          collection: 'publications',
          id: publication.id,
          overrideAccess: true,
        })
        .then((read) =>
          getDownload({ locale: 'en', payload, user: null }, read as never),
        )
    expect(await offered()).toBeTruthy()

    // An entry change marks the publication stale until the next generation.
    await payload.create({
      collection: 'publication-entries',
      data: {
        _status: 'published',
        publication: publication.id,
        slug: 'second',
        title: 'Second',
      } as never,
      overrideAccess: true,
    })
    expect(await offered()).toBeNull()

    await runAllJobs()
    expect(await offered()).toBeTruthy()
    const again = await payload.find({
      collection: 'publication-files',
      where: {
        and: [
          { publication: { equals: publication.id } },
          { kind: { equals: 'epub' } },
        ],
      },
      overrideAccess: true,
    })
    expect(again.totalDocs).toBe(2)
    expect(again.docs.map((file) => file.id)).not.toEqual(
      files.docs.map((file) => file.id),
    )

    // Its entries are not deleted with it, and the refusal says so.
    await expect(
      payload.delete({
        collection: 'publications',
        id: publication.id,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({
      message: expect.stringMatching(/entries \(2\)/),
      status: 409,
    })
  })
})

describe('the ePub, while editors work', () => {
  const epubFiles = (publicationId: number | string) =>
    payload.find({
      collection: 'publication-files',
      overrideAccess: true,
      where: {
        and: [
          { publication: { equals: publicationId } },
          { kind: { equals: 'epub' } },
        ],
      },
    })
  const queuedFor = async (publicationId: number | string) =>
    (
      await payload.find({
        collection: 'payload-jobs',
        depth: 0,
        limit: 0,
        overrideAccess: true,
        where: {
          and: [
            { taskSlug: { equals: 'publicationGenerateEpub' } },
            { 'input.publicationId': { equals: String(publicationId) } },
            { completedAt: { exists: false } },
          ],
        },
      })
    ).totalDocs
  let counter = 0
  const book = async () => {
    counter += 1
    const publication = await payload.create({
      collection: 'publications',
      data: {
        _status: 'published',
        access: 'public',
        kind: 'periodical',
        slug: `working-${stamp}-${counter}`,
        summary: 'As published.',
        title: 'Working',
      } as never,
      overrideAccess: true,
    })
    const chapter = await payload.create({
      collection: 'publication-entries',
      data: {
        _status: 'published',
        publication: publication.id,
        slug: 'one',
        title: 'One',
      } as never,
      overrideAccess: true,
    })
    await runAllJobs()
    return { chapter, publication }
  }

  it('leaves a live publication and its pending draft as they were when a chapter is published', async () => {
    const { publication } = await book()
    await payload.update({
      collection: 'publications',
      id: publication.id,
      data: { summary: 'A pending change.' } as never,
      draft: true,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'publication-entries',
      data: {
        _status: 'published',
        publication: publication.id,
        slug: 'two',
        title: 'Two',
      } as never,
      overrideAccess: true,
    })
    await runAllJobs()
    const live = await payload.find({
      collection: 'publications',
      overrideAccess: false,
      where: { id: { equals: publication.id } },
    })
    expect(live.docs.map((doc) => doc.summary)).toEqual(['As published.'])
    const draft = await payload.findByID({
      collection: 'publications',
      draft: true,
      id: publication.id,
      overrideAccess: true,
    })
    expect(draft.summary).toBe('A pending change.')
    expect(draft._status).toBe('draft')
  })

  it('rebuilds the book when a chapter is unpublished or deleted', async () => {
    const { chapter, publication } = await book()
    await payload.update({
      collection: 'publication-entries',
      id: chapter.id,
      data: { _status: 'draft' } as never,
      overrideAccess: true,
    })
    expect(await queuedFor(publication.id)).toBeGreaterThan(0)
    await runAllJobs()
    const second = await payload.create({
      collection: 'publication-entries',
      data: {
        _status: 'published',
        publication: publication.id,
        slug: 'withdrawn',
        title: 'Withdrawn',
      } as never,
      overrideAccess: true,
    })
    await runAllJobs()
    await payload.delete({
      collection: 'publication-entries',
      id: second.id,
      overrideAccess: true,
    })
    expect(await queuedFor(publication.id)).toBeGreaterThan(0)
  })

  /** The text of a publication's current ePub in English, or '' when it has none. */
  const bookText = async (publicationId: number | string) => {
    const [file] = (
      await payload.find({
        collection: 'publication-files',
        overrideAccess: true,
        sort: '-createdAt',
        where: {
          and: [
            { publication: { equals: publicationId } },
            { kind: { equals: 'epub' } },
            { locale: { equals: 'en' } },
          ],
        },
      })
    ).docs
    if (!file) return ''
    const { staticDir } = payload.collections['publication-files']!.config
      .upload as { staticDir: string }
    return Object.values(
      unzipSync(readFileSync(path.join(staticDir, file.filename!))),
    )
      .map((bytes) => strFromU8(bytes))
      .join('')
  }
  const offered = async (publicationId: number | string) =>
    getDownload(
      { locale: 'en', payload, user: null },
      (await payload.findByID({
        collection: 'publications',
        id: publicationId,
        overrideAccess: true,
      })) as never,
    )
  /** Two built books, the first with a chapter titled `title` to move. */
  const twoBooks = async (title: string) => {
    const { publication: from } = await book()
    const { publication: to } = await book()
    const chapter = await payload.create({
      collection: 'publication-entries',
      data: {
        _status: 'published',
        publication: from.id,
        slug: 'moved',
        title,
      } as never,
      overrideAccess: true,
    })
    await runAllJobs()
    expect(await bookText(from.id)).toContain(title)
    expect(await bookText(to.id)).not.toContain(title)
    return { chapter, from, to }
  }
  const expectMoved = async (
    title: string,
    from: { id: number | string },
    to: { id: number | string },
  ) => {
    expect(await queuedFor(from.id)).toBeGreaterThan(0)
    expect(await offered(from.id)).toBeNull()
    await runAllJobs()
    expect(await bookText(from.id)).not.toContain(title)
    expect(await bookText(to.id)).toContain(title)
    expect(await offered(from.id)).toBeTruthy()
  }

  it('takes a chapter moved to another publication out of the old book and into the new one', async () => {
    const title = 'Moved At Once'
    const { chapter, from, to } = await twoBooks(title)
    await payload.update({
      collection: 'publication-entries',
      id: chapter.id,
      data: { publication: to.id } as never,
      overrideAccess: true,
    })
    await expectMoved(title, from, to)
  })

  it('takes a chapter out of the old book when its move is saved as a draft and then published', async () => {
    const title = 'Moved In Two Steps'
    const { chapter, from, to } = await twoBooks(title)
    await payload.update({
      collection: 'publication-entries',
      id: chapter.id,
      data: { publication: to.id } as never,
      draft: true,
      overrideAccess: true,
    })
    // The draft changes no book.
    expect(await queuedFor(from.id)).toBe(0)
    await payload.update({
      collection: 'publication-entries',
      id: chapter.id,
      data: { _status: 'published' } as never,
      overrideAccess: true,
    })
    await expectMoved(title, from, to)
  })

  it('rebuilds the book when a chapter with a pending draft is unpublished', async () => {
    const { chapter, publication } = await book()
    await payload.update({
      collection: 'publication-entries',
      id: chapter.id,
      data: { title: 'One, revised' } as never,
      draft: true,
      overrideAccess: true,
    })
    expect(await queuedFor(publication.id)).toBe(0)
    await payload.update({
      collection: 'publication-entries',
      id: chapter.id,
      data: { _status: 'draft' } as never,
      overrideAccess: true,
    })
    expect(await queuedFor(publication.id)).toBeGreaterThan(0)
    await runAllJobs()
    expect(await bookText(publication.id)).not.toContain('One')
  })

  it('withholds a language whose book is not rebuilt yet, though another language is', async () => {
    const { publication } = await book()
    expect((await epubFiles(publication.id)).totalDocs).toBe(2)
    await payload.create({
      collection: 'publication-entries',
      data: {
        _status: 'published',
        publication: publication.id,
        slug: 'late',
        title: 'Late',
      } as never,
      overrideAccess: true,
    })
    // One language's run, the other still waiting.
    await payload.jobs.run({ limit: 1, overrideAccess: true })
    const read = (await payload.findByID({
      collection: 'publications',
      id: publication.id,
      overrideAccess: true,
    })) as never
    const offered = await Promise.all(
      ['en', 'es'].map((locale) =>
        getDownload({ locale, payload, user: null }, read),
      ),
    )
    expect(offered.filter(Boolean)).toHaveLength(1)
  })

  // Enough of an ePub for the upload's type check: its stored `mimetype`.
  const epub = Buffer.from(
    zipSync({ mimetype: [strToU8('application/epub+zip'), { level: 0 }] }),
  )
  /** A published publication with a book stored for each of `locales`. */
  const shelf = async (name: string, locales: readonly string[]) => {
    const publication = await payload.create({
      collection: 'publications',
      context: { disableSideEffects: true },
      data: {
        _status: 'published',
        access: 'public',
        epubChangedAt: new Date(Date.now() - 60_000).toISOString(),
        kind: 'periodical',
        slug: `${name}-${stamp}`,
        title: name,
      } as never,
      overrideAccess: true,
    })
    for (const [at, locale] of locales.entries()) {
      await payload.create({
        collection: 'publication-files',
        data: {
          builtFrom: new Date().toISOString(),
          kind: 'epub',
          locale,
          publication: publication.id,
        } as never,
        file: {
          data: epub,
          mimetype: 'application/epub+zip',
          name: `${name}-${stamp}-${locale}-${at}.epub`,
          size: epub.byteLength,
        },
        overrideAccess: true,
      })
    }
    return payload.findByID({
      collection: 'publications',
      id: publication.id,
      overrideAccess: true,
    })
  }

  it('offers the default language’s book among more books than a page of files', async () => {
    // The default language's book first, so it is the oldest file.
    const publication = await shelf('shelf', [
      'en',
      ...Array.from({ length: 10 }, (_, at) => `x${at}`),
    ])
    const offered = await getDownload(
      { locale: 'x99', payload, user: null },
      publication as never,
    )
    expect(offered?.locale).toBe('en')
  })

  it('replaces every earlier book of a language when it rebuilds, however many', async () => {
    const publication = await shelf(
      'leftovers',
      Array.from({ length: 11 }, () => 'en'),
    )
    await payload.update({
      collection: 'publications',
      id: publication.id,
      data: { title: 'Leftovers again' } as never,
      overrideAccess: true,
    })
    await runAllJobs()
    const english = await payload.count({
      collection: 'publication-files',
      overrideAccess: true,
      where: {
        and: [
          { publication: { equals: publication.id } },
          { locale: { equals: 'en' } },
        ],
      },
    })
    expect(english.totalDocs).toBe(1)
  })

  it('reads and builds every entry of a long publication, the last included', async () => {
    const quiet = { disableSideEffects: true }
    const publication = await payload.create({
      collection: 'publications',
      context: quiet,
      data: {
        _status: 'published',
        access: 'public',
        kind: 'periodical',
        slug: `long-${stamp}`,
        title: 'Long',
      } as never,
      overrideAccess: true,
    })
    for (let at = 1; at <= 1001; at += 1) {
      await payload.create({
        collection: 'publication-entries',
        context: quiet,
        data: {
          _status: 'published',
          publication: publication.id,
          slug: `entry-${at}`,
          title: `Entry ${at}`,
        } as never,
        overrideAccess: true,
      })
    }
    const tree = await getEntries(
      { locale: 'en', payload, user: null },
      publication.id,
    )
    expect(flattenTree(tree).at(-1)?.entry.title).toBe('Entry 1001')

    // Published again with its side effects, it queues the book.
    await payload.update({
      collection: 'publications',
      id: publication.id,
      data: { title: 'Long run' } as never,
      overrideAccess: true,
    })
    await runAllJobs()
    expect(await bookText(publication.id)).toContain('Entry 1001')
  }, 120_000)
})

describe('the ePub of a numbered kind', () => {
  it('numbers its chapters from their place in the contents', async () => {
    const publication = await payload.create({
      collection: 'publications',
      data: {
        _status: 'published',
        access: 'public',
        kind: 'book',
        slug: `book-${stamp}`,
        title: 'Book',
      } as never,
      overrideAccess: true,
    })
    const entry = (data: Record<string, unknown>) =>
      payload.create({
        collection: 'publication-entries',
        data: {
          _status: 'published',
          publication: publication.id,
          ...data,
        } as never,
        overrideAccess: true,
      })
    const first = await entry({ slug: 'first', title: 'First' })
    await entry({ parent: first.id, slug: 'inside', title: 'Inside' })
    await entry({ slug: 'second', title: 'Second' })
    await runAllJobs()

    const [file] = (
      await payload.find({
        collection: 'publication-files',
        where: {
          and: [
            { publication: { equals: publication.id } },
            { locale: { equals: 'en' } },
          ],
        },
        overrideAccess: true,
      })
    ).docs
    const nav = strFromU8(
      unzipSync(
        readFileSync(
          path.join(
            (
              payload.collections['publication-files']!.config.upload as {
                staticDir: string
              }
            ).staticDir,
            file!.filename!,
          ),
        ),
      )['OEBPS/nav.xhtml']!,
    )
    expect(nav).toContain('>1 First</a>')
    expect(nav).toContain('>1.1 Inside</a>')
    expect(nav).toContain('>2 Second</a>')
  })
})

describe('a write that asks for no side effects', () => {
  it('queues no ePub and marks nothing stale', async () => {
    const quiet = { disableSideEffects: true }
    const queued = async () =>
      (
        await payload.find({
          collection: 'payload-jobs',
          depth: 0,
          limit: 0,
          overrideAccess: true,
          where: { taskSlug: { equals: 'publicationGenerateEpub' } },
        })
      ).totalDocs
    const before = await queued()
    const publication = await payload.create({
      collection: 'publications',
      context: quiet,
      data: {
        _status: 'published',
        access: 'public',
        kind: 'periodical',
        slug: `quiet-${stamp}`,
        title: 'Quiet issue',
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'publication-entries',
      context: quiet,
      data: {
        _status: 'published',
        publication: publication.id,
        slug: 'loaded',
        title: 'Loaded',
      } as never,
      overrideAccess: true,
    })
    expect(await queued()).toBe(before)
    const read = await payload.findByID({
      collection: 'publications',
      id: publication.id,
      overrideAccess: true,
    })
    expect(read.epubChangedAt ?? null).toBeNull()
  })
})

describe('who reaches publications', () => {
  const account = (name: string, roles: string[] = []) =>
    payload.create({
      collection: 'users',
      data: {
        email: `${name}-${stamp}r@example.test`,
        grants: roles.map((role) => ({ note: 'test', role })),
        name,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
  const as = (user: unknown) => ({
    overrideAccess: false as const,
    user: user as never,
  })

  it('walls a publication by three values', () => {
    expect(ACCESS_VALUES).toEqual(['public', 'member', 'restricted'])
  })

  it('opens a restricted publication to whoever the app says reads it, by a role of the site’s own, and to no member or author', async () => {
    // What a site does for its trustees, or a study circle: this site's
    // `circle:reader` reads what is restricted.
    const reader = await account('circle-reader', ['circle:reader'])
    const member = await account('plain-member')
    const author = await account('content-author', ['content:author'])
    const administrator = await account('pub-admin', [
      'publication:administrator',
    ])

    const restricted = await payload.create({
      collection: 'publications',
      data: {
        _status: 'published',
        access: 'restricted',
        kind: 'periodical',
        slug: `restricted-${stamp}`,
        title: 'Restricted',
      } as never,
      ...as(administrator),
    })
    const found = (user: unknown) =>
      payload.find({
        collection: 'publications',
        depth: 0,
        where: { id: { equals: restricted.id } },
        ...as(user),
      })
    expect((await found(reader)).totalDocs).toBe(1)
    expect((await found(administrator)).totalDocs).toBe(1)
    expect((await found(member)).totalDocs).toBe(0)
    expect((await found(author)).totalDocs).toBe(0)
    expect((await found(null)).totalDocs).toBe(0)

    // The index row of it is read by the same rule, whoever queries.
    expect(
      getPassedSearchAccessValues({ payload, user: reader as never }),
    ).toEqual(expect.arrayContaining(['member', 'restricted']))
    expect(
      getPassedSearchAccessValues({ payload, user: member as never }),
    ).toEqual(['member'])
    expect(getPassedSearchAccessValues({ payload, user: null })).toEqual([])

    // A content author made and changed publications until now; no longer.
    await expect(
      payload.create({
        collection: 'publications',
        data: {
          access: 'public',
          kind: 'periodical',
          slug: `authors-${stamp}`,
          title: 'An author’s',
        } as never,
        draft: true,
        ...as(author),
      }),
    ).rejects.toThrow(/not allowed/)
    await expect(
      payload.update({
        collection: 'publications',
        id: restricted.id,
        data: { access: 'public' } as never,
        ...as(reader),
      }),
    ).rejects.toThrow(/not allowed/)
  })
})
