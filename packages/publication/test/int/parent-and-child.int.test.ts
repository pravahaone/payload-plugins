import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getEntries } from '../../src/server/read'
import { resolvePublicationLinks } from '../../src/server/resolve-publication-links'
import { body, paragraph } from '../fixtures'

/**
 * A publication and its entries and files as parent and children: a child
 * is shown only while its parent's stored row is published, has its own
 * release step, and takes who may see it from its parent. A reader the
 * wall refuses finds nothing, whatever an editor did.
 */

let payload: Payload
const stamp = `${Date.now().toString(36)}pc`

const text = (value: string) => ({
  format: 0,
  text: value,
  type: 'text',
  version: 1,
})

const PDF = Buffer.from('%PDF-1.4\nxref\n0 0\ntrailer\n<<>>\n%%EOF\n')

let counter = 0
const publication = async (data: Record<string, unknown> = {}) => {
  counter += 1
  return payload.create({
    collection: 'publications',
    data: {
      _status: 'published',
      access: 'public',
      kind: 'periodical',
      slug: `book-${stamp}-${counter}`,
      title: `Book ${counter}`,
      ...data,
    } as never,
    overrideAccess: true,
  })
}

const entry = (
  publicationId: number | string,
  data: Record<string, unknown> = {},
) =>
  payload.create({
    collection: 'publication-entries',
    data: {
      _status: 'published',
      body: body(paragraph(text(`Chapter text ${stamp}`))),
      publication: publicationId,
      slug: `chapter-${counter}`,
      title: `Chapter ${stamp}`,
      ...data,
    } as never,
    overrideAccess: true,
  })

const file = (publicationId: number | string) =>
  payload.create({
    collection: 'publication-files',
    data: { kind: 'original', publication: publicationId } as never,
    file: {
      data: PDF,
      mimetype: 'application/pdf',
      name: `original-${stamp}-${counter}.pdf`,
      size: PDF.byteLength,
    },
    overrideAccess: true,
  })

/** What an anonymous reader finds of a publication's children: entries, files, entry versions and index rows. */
const anonymousFinds = async (
  publicationId: number | string,
  entryId: number | string,
) => {
  const entries = await payload.find({
    collection: 'publication-entries',
    overrideAccess: false,
    where: { publication: { equals: publicationId } },
  })
  const files = await payload.find({
    collection: 'publication-files',
    overrideAccess: false,
    where: { publication: { equals: publicationId } },
  })
  // Refused outright, or answered with none.
  const versions = await payload
    .findVersions({
      collection: 'publication-entries',
      overrideAccess: false,
      where: { parent: { equals: entryId } },
    })
    .catch(() => ({ totalDocs: 0 }))
  const rows = await payload.find({
    collection: 'search',
    overrideAccess: false,
    where: { 'doc.value': { equals: entryId } },
  })
  return {
    entries: entries.totalDocs,
    files: files.totalDocs,
    rows: rows.totalDocs,
    versions: versions.totalDocs,
  }
}

const none = { entries: 0, files: 0, rows: 0, versions: 0 }

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('rule 1: a child is shown only while its parent is published', () => {
  it('hides the published entries and files of a publication that is not published yet', async () => {
    const book = await publication({ _status: 'draft' })
    const chapter = await entry(book.id)
    await file(book.id)
    expect(await anonymousFinds(book.id, chapter.id)).toEqual(none)
  })

  it('hides them again once the publication is unpublished', async () => {
    const book = await publication()
    const chapter = await entry(book.id)
    await file(book.id)
    expect((await anonymousFinds(book.id, chapter.id)).entries).toBe(1)
    await payload.update({
      collection: 'publications',
      id: book.id,
      data: { _status: 'draft' } as never,
      overrideAccess: true,
    })
    expect(await anonymousFinds(book.id, chapter.id)).toEqual(none)
  })

  it('keeps a restricted publication closed while a draft that opens it is pending', async () => {
    const book = await publication({ access: 'restricted' })
    const chapter = await entry(book.id)
    await file(book.id)
    await payload.update({
      collection: 'publications',
      id: book.id,
      data: { access: 'public' } as never,
      draft: true,
      overrideAccess: true,
    })
    expect(await anonymousFinds(book.id, chapter.id)).toEqual(none)
  })

  it('takes a public entry out of search, and out of its old versions, when its publication is restricted', async () => {
    const book = await publication()
    const chapter = await entry(book.id)
    await file(book.id)
    expect(await anonymousFinds(book.id, chapter.id)).toMatchObject({
      entries: 1,
      files: 1,
      rows: 1,
    })
    await payload.update({
      collection: 'publications',
      id: book.id,
      data: { access: 'restricted' } as never,
      overrideAccess: true,
    })
    expect(await anonymousFinds(book.id, chapter.id)).toEqual(none)
  })

  it('moves the index rows of its entries with a renamed publication', async () => {
    const book = await publication()
    const chapter = await entry(book.id)
    await payload.update({
      collection: 'publications',
      id: book.id,
      data: { slug: `renamed-${stamp}` } as never,
      overrideAccess: true,
    })
    const rows = await payload.find({
      collection: 'search',
      overrideAccess: true,
      where: { 'doc.value': { equals: chapter.id } },
    })
    expect(rows.docs.map((row) => row.slug)).toEqual([
      `renamed-${stamp}/${chapter.slug}`,
    ])
  })

  it('refuses to delete a publication that still has entries', async () => {
    const book = await publication({ _status: 'draft' })
    await entry(book.id)
    await expect(
      payload.delete({
        collection: 'publications',
        id: book.id,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({ status: 409 })
  })
})

describe('rule 2: a child has its own release step', () => {
  it('shows a draft entry of a published publication to nobody', async () => {
    const book = await publication()
    const chapter = await entry(book.id, { _status: 'draft' })
    expect((await anonymousFinds(book.id, chapter.id)).entries).toBe(0)
  })
})

describe('rule 3: releasing a child inside a published parent is a publish act', () => {
  it('lets only whoever keeps publications publish an entry', async () => {
    const book = await publication()
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `member-${stamp}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    await expect(
      payload.create({
        collection: 'publication-entries',
        data: {
          _status: 'published',
          publication: book.id,
          slug: `by-member-${stamp}`,
          title: 'By a member',
        } as never,
        overrideAccess: false,
        user: member as never,
      }),
    ).rejects.toThrow(/not allowed/)
  })
})

describe('rule 4: who may see a child comes from its parent', () => {
  it('gives an entry and a file the wall of their published publication, which an entry cannot set', async () => {
    const book = await publication({ access: 'member' })
    const chapter = await entry(book.id, { access: 'public' })
    const original = await file(book.id)
    expect(chapter.access).toBe('member')
    expect(original.access).toBe('member')
  })
})

describe('who reads the authorship stamps', () => {
  it('keeps them from a reader of a publication and its entries', async () => {
    const book = await publication()
    const chapter = await entry(book.id)
    for (const [collection, id] of [
      ['publications', book.id],
      ['publication-entries', chapter.id],
    ] as const) {
      const found = await payload.find({
        collection,
        depth: 0,
        overrideAccess: false,
        where: { id: { equals: id } },
      })
      expect(found.docs[0], collection).not.toHaveProperty('createdBy')
      expect(found.docs[0], collection).not.toHaveProperty('updatedBy')
    }
  })
})

describe('moving an entry to another publication', () => {
  it('is refused while entries hang beneath it', async () => {
    const from = await publication()
    const to = await publication()
    const part = await entry(from.id, { slug: 'part-one', title: 'Part one' })
    await entry(from.id, { parent: part.id, slug: 'chapter', title: 'Chapter' })
    await expect(
      payload.update({
        collection: 'publication-entries',
        id: part.id,
        data: { publication: to.id } as never,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({ data: { errors: [{ path: 'publication' }] } })
  })
})

describe('siblings that share an order key', () => {
  it('read in the order they were made, every time', async () => {
    const book = await publication()
    const first = await entry(book.id, { slug: 'first', title: 'First' })
    const second = await entry(book.id, { slug: 'second', title: 'Second' })
    for (const id of [second.id, first.id]) {
      // The same key for both, the first written last.
      await payload.db.updateOne({
        collection: 'publication-entries',
        data: { _order: 'a5', title: 'Same key' },
        id,
        returning: false,
      })
    }
    const tree = await getEntries(
      { locale: 'en', payload, user: null },
      book.id,
    )
    expect(tree.map((node) => node.entry.id)).toEqual([first.id, second.id])
  })
})

describe('a link to an entry in a rich text', () => {
  it('goes to the entry’s address within its publication', async () => {
    const book = await publication()
    const target = await entry(book.id, { slug: 'second', title: 'Second' })
    const linked = {
      root: {
        children: [
          {
            children: [
              {
                children: [
                  { format: 0, text: 'see', type: 'text', version: 1 },
                ],
                fields: {
                  doc: { relationTo: 'publication-entries', value: target.id },
                  linkType: 'internal',
                },
                type: 'link',
                version: 3,
              },
            ],
            type: 'paragraph',
            version: 1,
          },
        ],
        type: 'root',
        version: 1,
      },
    }
    const addressed = (await resolvePublicationLinks(
      { locale: 'en', payload, user: null },
      linked,
    )) as typeof linked
    const link = addressed.root.children[0]!.children[0]! as unknown as {
      fields: { linkType: string; url: string }
    }
    expect(link.fields).toMatchObject({
      linkType: 'custom',
      url: `/en/publications/${book.slug}/second`,
    })
  })

  it('goes there from a page’s blocks too, a rich text or a link field', async () => {
    const book = await publication()
    const target = await entry(book.id, { slug: 'third', title: 'Third' })
    const layout = [
      {
        blockType: 'content',
        columns: [
          {
            richText: {
              root: {
                children: [
                  {
                    children: [text('see')],
                    fields: {
                      doc: {
                        relationTo: 'publication-entries',
                        value: { id: target.id, path: 'third' },
                      },
                      linkType: 'internal',
                    },
                    type: 'link',
                    version: 3,
                  },
                ],
                type: 'root',
                version: 1,
              },
            },
          },
        ],
      },
      {
        blockType: 'cta',
        links: [
          {
            link: {
              label: 'Read the book',
              reference: { relationTo: 'publications', value: book.id },
              type: 'reference',
            },
          },
        ],
      },
    ]
    const addressed = (await resolvePublicationLinks(
      { locale: 'en', payload, user: null },
      layout,
    )) as typeof layout
    expect(
      (
        addressed[0]!.columns![0]!.richText.root.children[0] as unknown as {
          fields: unknown
        }
      ).fields,
    ).toMatchObject({
      linkType: 'custom',
      url: `/en/publications/${book.slug}/third`,
    })
    expect(addressed[1]!.links![0]!.link).toMatchObject({
      type: 'custom',
      url: `/en/publications/${book.slug}`,
    })
  })
})

describe('a redirect to an entry', () => {
  it('goes to the entry’s address within its publication', async () => {
    const { resolveReferencePath } =
      await import('@pravahaone/payload-content/server')
    const book = await publication()
    const target = await entry(book.id, { slug: 'moved-here', title: 'Moved' })
    expect(
      await resolveReferencePath(
        payload,
        { relationTo: 'publication-entries', value: target.id },
        'en',
      ),
    ).toBe(`/en/publications/${book.slug}/moved-here`)
  })
})
