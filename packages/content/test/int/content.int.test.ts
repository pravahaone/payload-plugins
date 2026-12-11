import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  convertLexicalToMarkdown,
  convertMarkdownToLexical,
  editorConfigFactory,
} from '@payloadcms/richtext-lexical'
import { schedulePublishHandler } from '@payloadcms/ui/utilities/schedulePublishHandler'
import {
  createPayloadRequest,
  getPayload,
  type CollectionSlug,
  type Payload,
  type RichTextField,
} from 'payload'

import config from '../../dev/payload.config'
import { publishedTermsVersion } from '../../src'
import { formatByline } from '../../src/lib/format-byline'

/**
 * The module with its integrations, against a real database: what
 * `content()` installs, and who reaches it by the site's permissions.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('content()', () => {
  it('installs the editorial collections and the site chrome globals', () => {
    for (const slug of ['pages', 'posts', 'tags', 'legal-documents']) {
      expect(payload.collections[slug as CollectionSlug], slug).toBeDefined()
    }
    const globals = payload.globals.config.map((global) => global.slug)
    expect(globals).toEqual(expect.arrayContaining(['header', 'footer']))
  })

  it('drafts pages and posts, and keeps the chrome and taxonomies unversioned', () => {
    expect(payload.collections.pages!.config.versions).toBeTruthy()
    expect(payload.collections.posts!.config.versions).toBeTruthy()
    for (const slug of ['tags']) {
      expect(
        payload.collections[slug as CollectionSlug]!.config.versions,
        slug,
      ).toBeFalsy()
    }
    for (const global of payload.globals.config) {
      if (global.slug === 'header' || global.slug === 'footer') {
        expect(global.versions, global.slug).toBeFalsy()
      }
    }
  })

  it('brings the search, redirects, SEO and form-builder integrations', () => {
    for (const slug of ['search', 'redirects', 'forms', 'form-submissions']) {
      expect(payload.collections[slug as CollectionSlug], slug).toBeDefined()
    }
  })
})

describe('who reaches the content module’s records', () => {
  const stamp = Date.now().toString(36)
  const account = (name: string, roles: string[] = []) =>
    payload.create({
      collection: 'users',
      data: {
        email: `${name}-${stamp}@example.test`,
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
  const post = (title: string, authors: unknown[]) =>
    ({
      _status: 'draft',
      authors,
      slug: `${title}-${stamp}`.toLowerCase(),
      title: `${title} ${stamp}`,
    }) as never

  it('lets an author write their own posts and nobody else’s, and no page', async () => {
    const author = await account('author', ['content:author'])
    const other = await account('other-author', ['content:author'])
    const administrator = await account('content-admin', [
      'content:administrator',
    ])
    const member = await account('reader')

    const own = await payload.create({
      collection: 'posts',
      data: post('Own', [author.id]),
      draft: true,
      ...as(author),
    })
    const theirs = await payload.create({
      collection: 'posts',
      data: post('Theirs', [other.id]),
      draft: true,
      ...as(other),
    })
    await payload.update({
      collection: 'posts',
      id: own.id,
      data: { title: 'Own, revised' } as never,
      draft: true,
      ...as(author),
    })
    // Who may change a post is not the author's to hand on, and a post an
    // author started stays theirs whoever it names.
    const handedOn = await payload.update({
      collection: 'posts',
      depth: 0,
      id: own.id,
      data: { authors: [author.id, other.id] } as never,
      draft: true,
      ...as(author),
    })
    expect(handedOn.authors).toEqual([author.id])
    const unnamed = await payload.create({
      collection: 'posts',
      data: post('Unnamed', [other.id]),
      draft: true,
      ...as(author),
    })
    await payload.update({
      collection: 'posts',
      id: unnamed.id,
      data: { title: 'Unnamed, revised' } as never,
      draft: true,
      ...as(author),
    })
    await expect(
      payload.update({
        collection: 'posts',
        id: theirs.id,
        data: { title: 'Taken over' } as never,
        draft: true,
        ...as(author),
      }),
    ).rejects.toThrow()
    // `content.managePosts` changes any post.
    await payload.update({
      collection: 'posts',
      id: theirs.id,
      data: { title: 'Edited by the administrator' } as never,
      draft: true,
      ...as(administrator),
    })

    // A draft is read by whoever works on pages or posts, and by no member.
    const drafts = (user: unknown) =>
      payload.find({
        collection: 'posts',
        draft: true,
        where: { id: { equals: theirs.id } },
        ...as(user),
      })
    expect((await drafts(author)).totalDocs).toBe(1)
    expect((await drafts(member)).totalDocs).toBe(0)

    const page = {
      _status: 'draft',
      layout: [],
      slug: `page-${stamp}`,
      title: `Page ${stamp}`,
    } as never
    await expect(
      payload.create({
        collection: 'pages',
        data: page,
        draft: true,
        ...as(author),
      }),
    ).rejects.toThrow(/not allowed/)
    await payload.create({
      collection: 'pages',
      data: page,
      draft: true,
      ...as(administrator),
    })

    // A tag a post needs is the author's to add, not to change.
    const tag = await payload.create({
      collection: 'tags',
      data: { slug: `tag-${stamp}`, title: `Tag ${stamp}` } as never,
      ...as(author),
    })
    await expect(
      payload.update({
        collection: 'tags',
        id: tag.id,
        data: { title: 'Renamed' } as never,
        ...as(author),
      }),
    ).rejects.toThrow(/not allowed/)
  })

  // What `content.publishContent` gates: each collection with a role of this site
  // that writes it and does not publish, and the field that titles it.
  it.each([
    ['posts', 'content:author', 'title'],
    ['pages', 'content:page-manager', 'title'],
    ['biographies', 'content:author', 'name'],
    ['albums', 'content:album-manager', 'title'],
    ['legal-documents', 'content:legal-manager', 'title'],
  ] as const)(
    'keeps publishing one of the %s, and a published one, to whoever publishes',
    async (collection, role, titled) => {
      const writer = await account(`drafting-${collection}`, [role])
      const administrator = await account(`publishing-${collection}`, [
        'content:administrator',
      ])
      const paragraph = (text: string) => ({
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
      const written = (title: string) => ({
        ...{
          albums: {},
          biographies: {},
          'legal-documents': {
            body: paragraph(title),
            effectiveDate: '2026-01-01',
            type: 'other',
          },
          pages: {
            hero: { type: 'none' },
            layout: [{ blockType: 'content', columns: [] }],
          },
          posts: { authors: [writer.id], content: paragraph(title) },
        }[collection],
        slug: `${title}-${collection}-${stamp}`.toLowerCase(),
        [titled]: `${title} ${stamp}`,
      })
      // Whoever only writes starts a draft, never a published document.
      await expect(
        payload.create({
          collection,
          data: { ...written('Hasty'), _status: 'published' } as never,
          ...as(writer),
        }),
      ).rejects.toThrow(/not allowed/)
      const own = await payload.create({
        collection,
        data: { ...written('Reviewed'), _status: 'draft' } as never,
        draft: true,
        ...as(writer),
      })
      const stored = async () =>
        (
          await payload.findByID({
            collection,
            id: own.id,
            overrideAccess: true,
          })
        )._status
      await payload.update({
        collection,
        id: own.id,
        data: { [titled]: 'Reviewed, revised' } as never,
        draft: true,
        ...as(writer),
      })
      await expect(
        payload.update({
          collection,
          id: own.id,
          data: { _status: 'published' } as never,
          ...as(writer),
        }),
      ).rejects.toThrow(/not allowed/)

      // Nor on a day to come: the panel's own handler refuses the writer a
      // schedule, and a job queued in their name runs as them and is refused.
      if (collection === 'posts' || collection === 'pages') {
        const doc = { relationTo: collection, value: String(own.id) }
        await expect(
          schedulePublishHandler({
            type: 'publish',
            date: new Date(Date.now() + 60_000),
            doc,
            req: await createPayloadRequest({
              payload,
              user: { ...writer, collection: 'users' } as never,
            }),
          } as never),
        ).rejects.toThrow(/not allowed/)
        const job = await payload.jobs.queue({
          input: {
            type: 'publish',
            doc,
            user: { relationTo: 'users', value: writer.id },
          },
          overrideAccess: true,
          task: 'schedulePublish',
        })
        const ran = await payload.jobs.runByID({
          id: job.id,
          overrideAccess: true,
          silent: true,
        })
        expect(ran.jobStatus?.[job.id]?.status).toMatch(/^error/)
        expect(await stored()).toBe('draft')
      }

      // `content.publishContent` publishes it, and keeps it once published. An
      // album's publisher confirms the consent of the people in its photos.
      const published = await payload.update({
        collection,
        id: own.id,
        data: {
          _status: 'published',
          ...(collection === 'albums' ? { confirmConsent: true } : {}),
        } as never,
        ...as(administrator),
      })
      expect(published._status).toBe('published')
      await expect(
        payload.update({
          collection,
          id: own.id,
          data: { [titled]: 'Changed after' } as never,
          draft: true,
          ...as(writer),
        }),
      ).rejects.toThrow(/not allowed/)
      await expect(
        payload.delete({ collection, id: own.id, ...as(writer) }),
      ).rejects.toThrow(/not allowed/)

      // A copy of a published document is published unless its data says
      // draft.
      const copied = (data: Record<string, unknown>) =>
        payload.duplicate({
          collection,
          id: own.id,
          data: { ...data, slug: `copied-${collection}-${stamp}` } as never,
          ...as(writer),
        })
      await expect(copied({})).rejects.toThrow(/not allowed/)
      expect((await copied({ _status: 'draft' }))._status).toBe('draft')

      // A draft saved over the published document does not hand it back:
      // saved plainly, it would take the document down.
      await payload.update({
        collection,
        id: own.id,
        data: { [titled]: 'Pending' } as never,
        draft: true,
        ...as(administrator),
      })
      await expect(
        payload.update({
          collection,
          id: own.id,
          data: { [titled]: 'Taken down' } as never,
          ...as(writer),
        }),
      ).rejects.toThrow(/not allowed/)
      expect(await stored()).toBe('published')

      const unpublished = await payload.update({
        collection,
        id: own.id,
        data: { _status: 'draft' } as never,
        ...as(administrator),
      })
      expect(unpublished._status).toBe('draft')
    },
  )

  it('keeps a document published in any language to whoever publishes, whatever language one works in', async () => {
    const keeper = await account('album-translator', ['content:album-manager'])
    const administrator = await account('album-publisher', [
      'content:administrator',
    ])
    type Language = 'en' | 'es'
    type Saved = [Language, 'draft' | 'published']
    let albums = 0
    /** An album saved in each language as the steps say, past access; its id. */
    const album = async (
      ...[[first, status], ...rest]: [Saved, ...Saved[]]
    ) => {
      const slug = `languages-${stamp}-${++albums}`
      const { id } = await payload.create({
        collection: 'albums',
        data: { _status: status, slug, title: slug } as never,
        draft: status === 'draft',
        locale: first,
        overrideAccess: true,
      })
      for (const [locale, _status] of rest) {
        await payload.update({
          collection: 'albums',
          id,
          data: { _status, title: `${slug} ${locale}` } as never,
          draft: _status === 'draft',
          locale,
          overrideAccess: true,
        })
      }
      return id
    }
    /** The album's own row: its status in each language it has one in. */
    const stored = async (id: number | string) =>
      (
        (await payload.db.findOne({
          collection: 'albums',
          locale: 'all',
          where: { id: { equals: id } },
        })) as { _status?: unknown } | null
      )?._status
    const save = (id: number | string, locale: Language, by: unknown) =>
      payload.update({
        collection: 'albums',
        id,
        data: { title: 'Revised' } as never,
        draft: true,
        locale,
        ...as(by),
      })
    const remove = (id: number | string, locale: Language, by: unknown) =>
      payload.delete({ collection: 'albums', id, locale, ...as(by) })
    /** How many albums a removal by query took. */
    const removedByQuery = async (
      id: number | string,
      locale: Language,
      by: unknown,
    ) =>
      (
        await payload.delete({
          collection: 'albums',
          locale,
          where: { id: { equals: id } },
          ...as(by),
        })
      ).docs.length

    // Published in one language, wherever else it was saved or never was:
    // from the other language it is neither saved over nor removed.
    const refused: [number | string, Language, unknown][] = [
      [
        await album(['en', 'draft'], ['es', 'published']),
        'en',
        { en: 'draft', es: 'published' },
      ],
      [await album(['es', 'published']), 'en', { es: 'published' }],
      [await album(['en', 'published']), 'es', { en: 'published' }],
    ]
    for (const [id, locale, status] of refused) {
      await expect(save(id, locale, keeper)).rejects.toThrow(/not allowed/)
      await expect(
        payload.update({
          collection: 'albums',
          id,
          data: { title: 'Saved plainly' } as never,
          locale,
          ...as(keeper),
        }),
      ).rejects.toThrow(/not allowed/)
      await expect(remove(id, locale, keeper)).rejects.toThrow(/not allowed/)
      expect(await removedByQuery(id, locale, keeper)).toBe(0)
      expect(await stored(id)).toEqual(status)
    }

    // A draft in every language, or in one and never saved in the other,
    // is the keeper's in either.
    const drafted = await album(['en', 'draft'], ['es', 'draft'])
    await save(drafted, 'en', keeper)
    await save(drafted, 'es', keeper)
    expect(await removedByQuery(drafted, 'es', keeper)).toBe(1)
    const untranslated = await album(['en', 'draft'])
    await save(untranslated, 'es', keeper)
    // Publishing every language at once is no way round.
    await expect(
      payload.update({
        collection: 'albums',
        id: untranslated,
        data: { title: 'Published at once' } as never,
        publishAllLocales: true,
        ...as(keeper),
      }),
    ).rejects.toThrow(/not allowed/)
    await expect(
      payload.update({
        collection: 'albums',
        id: untranslated,
        data: { _status: { es: 'published' } },
        locale: 'all',
        ...as(keeper),
      } as never),
    ).rejects.toThrow(/not allowed/)
    expect(await stored(untranslated)).toEqual({ en: 'draft' })
    await remove(untranslated, 'es', keeper)

    // Whoever publishes saves over the one published elsewhere, and removes it.
    const [[elsewhere]] = refused as [[number | string, Language, unknown]]
    await save(elsewhere, 'en', administrator)
    await remove(elsewhere, 'en', administrator)
    expect(await stored(elsewhere)).toBeUndefined()
  })

  it('keeps publishing to whoever publishes in every collection that drafts', async () => {
    // Someone who reaches each of them and publishes none.
    const req = {
      payload,
      user: {
        grants: [
          'content:album-manager',
          'content:author',
          'content:legal-manager',
          'content:page-manager',
        ].map((role) => ({ role })),
      },
    }
    const drafting = payload.config.collections.filter(
      ({ versions }) => versions?.drafts,
    )
    expect(drafting.map(({ slug }) => slug).sort()).toEqual([
      'albums',
      'biographies',
      'facilities',
      'legal-documents',
      'pages',
      'places',
      'posts',
      'quotes',
      'timeline-entries',
    ])
    for (const { slug, access } of drafting) {
      const starting = (_status: string) =>
        access.create({ data: { _status }, req } as never)
      expect(await starting('draft'), slug).toBe(true)
      expect(await starting('published'), slug).toBe(false)
    }
  })

  it('lets whoever keeps pages draft a page beneath a published one', async () => {
    const keeper = await account('page-keeper', ['content:page-manager'])
    const page = (title: string) => ({
      hero: { type: 'none' },
      layout: [{ blockType: 'content', columns: [] }],
      slug: `${title}-${stamp}`.toLowerCase(),
      title: `${title} ${stamp}`,
    })
    const parent = await payload.create({
      collection: 'pages',
      data: { ...page('Above'), _status: 'published' } as never,
      overrideAccess: true,
    })
    const child = await payload.create({
      collection: 'pages',
      data: {
        ...page('Beneath'),
        _status: 'draft',
        parent: parent.id,
      } as never,
      draft: true,
      ...as(keeper),
    })
    expect(child.path).toBe(`above-${stamp}/beneath-${stamp}`)
    const revised = await payload.update({
      collection: 'pages',
      id: child.id,
      data: { title: 'Beneath, revised' } as never,
      draft: true,
      ...as(keeper),
    })
    expect(revised.title).toBe('Beneath, revised')
    await payload.delete({ collection: 'pages', id: child.id, ...as(keeper) })
    // The published page above is whoever publishes’, where it sits included.
    await expect(
      payload.update({
        collection: 'pages',
        id: parent.id,
        data: { slug: `moved-${stamp}` } as never,
        draft: true,
        ...as(keeper),
      }),
    ).rejects.toThrow(/not allowed/)
  })

  it('refuses whoever keeps pages a rename or a move of a draft page above a published one', async () => {
    const keeper = await account('page-mover', ['content:page-manager'])
    const administrator = await account('page-publisher', [
      'content:administrator',
    ])
    const page = async (
      title: string,
      _status: 'draft' | 'published',
      parent?: unknown,
    ) =>
      payload.create({
        collection: 'pages',
        data: {
          _status,
          hero: { type: 'none' },
          layout: [{ blockType: 'content', columns: [] }],
          parent,
          slug: `${title}-${stamp}`,
          title: `${title} ${stamp}`,
        } as never,
        draft: _status === 'draft',
        overrideAccess: true,
      })
    /** The address the site serves a page at: its own row's. */
    const stored = async (id: number | string) =>
      (
        (await payload.db.findOne({
          collection: 'pages',
          where: { id: { equals: id } },
        })) as { path?: string } | null
      )?.path
    const change = (
      id: number | string,
      data: Record<string, unknown>,
      by: unknown,
    ) =>
      payload.update({
        collection: 'pages',
        id,
        data: data as never,
        draft: true,
        ...as(by),
      })
    /** The field a refused save names, and what it says of it. */
    const refused = (save: Promise<unknown>) =>
      save.then(
        () => undefined,
        (error: { data?: { errors?: { message: string; path: string }[] } }) =>
          error.data?.errors?.[0],
      )

    const above = await page('upper', 'draft')
    const beneath = await page('live', 'published', above.id)
    const elsewhere = await page('elsewhere', 'draft')
    const address = `upper-${stamp}/live-${stamp}`
    expect(await stored(beneath.id)).toBe(address)

    expect(
      await refused(change(above.id, { slug: `renamed-${stamp}` }, keeper)),
    ).toEqual({ message: expect.stringMatching(/published/), path: 'slug' })
    expect(
      await refused(change(above.id, { parent: elsewhere.id }, keeper)),
    ).toEqual({ message: expect.stringMatching(/published/), path: 'parent' })
    expect(await stored(beneath.id)).toBe(address)

    // What changes no address is the keeper's, and so is a draft with only
    // drafts beneath it.
    await change(above.id, { title: 'Upper, revised' }, keeper)
    const lone = await page('lone', 'draft')
    const pending = await page('pending', 'draft', lone.id)
    await change(lone.id, { slug: `alone-${stamp}` }, keeper)
    // A draft moves nothing the site serves.
    expect(await stored(pending.id)).toBe(`lone-${stamp}/pending-${stamp}`)

    // Whoever publishes renames it, and the published page beneath follows
    // once the rename is published.
    const renamed = await change(
      above.id,
      { slug: `renamed-${stamp}` },
      administrator,
    )
    expect(renamed.path).toBe(`renamed-${stamp}`)
    expect(await stored(beneath.id)).toBe(address)
    await payload.update({
      collection: 'pages',
      id: above.id,
      data: { _status: 'published' } as never,
      ...as(administrator),
    })
    expect(await stored(beneath.id)).toBe(`renamed-${stamp}/live-${stamp}`)
    // A write with access overridden is not asked.
    await payload.update({
      collection: 'pages',
      id: above.id,
      data: { slug: `upper-${stamp}` } as never,
      overrideAccess: true,
    })
    expect(await stored(beneath.id)).toBe(address)
  })

  it('keeps the chrome, the forms, the redirects and the legal text to the administrator, and not which legal documents exist', async () => {
    const author = await account('author-two', ['content:author'])
    const administrator = await account('content-admin-two', [
      'content:administrator',
    ])
    for (const slug of ['header', 'footer'] as const) {
      await expect(
        payload.updateGlobal({ slug, data: {} as never, ...as(author) }),
      ).rejects.toThrow(/not allowed/)
      await payload.updateGlobal({
        slug,
        data: {} as never,
        ...as(administrator),
      })
    }
    // What visitors sent through a form is not an author's to read.
    await expect(
      payload.find({ collection: 'form-submissions', ...as(author) }),
    ).rejects.toThrow(/not allowed/)
    await payload.find({ collection: 'form-submissions', ...as(administrator) })
    await expect(
      payload.find({ collection: 'redirects', ...as(author) }),
    ).resolves.toBeDefined()
    await expect(
      payload.create({
        collection: 'redirects',
        data: {
          from: `/old-${stamp}`,
          to: { type: 'custom', url: '/new' },
        } as never,
        ...as(author),
      }),
    ).rejects.toThrow(/not allowed/)

    const legal = (user: unknown) =>
      payload.create({
        collection: 'legal-documents',
        data: {
          slug: `code-${stamp}`,
          title: `Code of conduct ${stamp}`,
          type: 'other',
        } as never,
        ...as(user),
      })
    await expect(legal(administrator)).rejects.toThrow(/not allowed/)
  })
})

describe('the terms in force', () => {
  it('is the published terms document’s version, never a draft’s', async () => {
    const stamp = Date.now().toString(36)
    const existing = await payload.count({
      collection: 'legal-documents',
      overrideAccess: true,
      where: { type: { equals: 'terms' } },
    })
    // One terms document is allowed; a suite that already has one says
    // nothing about drafts.
    if (existing.totalDocs > 0) return
    const paragraph = (text: string) => ({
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
    const saved = await payload.create({
      collection: 'legal-documents',
      data: {
        _status: 'draft',
        body: paragraph('The terms.'),
        effectiveDate: new Date().toISOString(),
        slug: `terms-${stamp}`,
        title: 'Terms',
        type: 'terms',
        version: `draft-${stamp}`,
      } as never,
      draft: true,
      overrideAccess: true,
    })
    try {
      // Saved and not published: nobody is asked to accept it.
      expect(await publishedTermsVersion(payload)).toBeNull()
      await payload.update({
        collection: 'legal-documents',
        id: saved.id,
        data: { _status: 'published' } as never,
        overrideAccess: true,
      })
      const terms = await publishedTermsVersion(payload)
      expect(terms?.version).toBe(`draft-${stamp}`)
      // The id of the published version row, which keeps the accepted text.
      const { docs } = await payload.findVersions({
        collection: 'legal-documents',
        overrideAccess: true,
        where: { id: { equals: terms?.versionId } },
      })
      expect(docs[0]?.parent).toBe(saved.id)
      expect((docs[0]?.version as { _status?: string })?._status).toBe(
        'published',
      )
    } finally {
      await payload.delete({
        collection: 'legal-documents',
        id: saved.id,
        overrideAccess: true,
      })
    }
  })
})

describe('a link in rich text', () => {
  const stamp = Date.now().toString(36)
  /** A post whose body is one paragraph with one link to `url`. */
  const postLinkingTo = (url: string) =>
    payload.create({
      collection: 'posts',
      data: {
        content: {
          root: {
            children: [
              {
                children: [
                  {
                    children: [
                      { format: 0, text: 'here', type: 'text', version: 1 },
                    ],
                    direction: null,
                    fields: { linkType: 'custom', newTab: false, url },
                    format: '',
                    indent: 0,
                    type: 'link',
                    version: 3,
                  },
                ],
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
        },
        slug: `linked-${stamp}-${url.length}`,
        title: `Linked ${stamp}`,
      } as never,
      overrideAccess: true,
    })

  it('is refused when its address is not one, and kept when it is', async () => {
    const refused = await postLinkingTo('not a url').then(
      () => null,
      (thrown: unknown) => thrown as { data?: unknown },
    )
    expect(JSON.stringify(refused?.data)).toMatch(/fields are invalid: url/)
    const kept = await postLinkingTo('https://example.org/about')
    expect(JSON.stringify(kept.content)).toContain('https://example.org/about')
  })
})

describe('a post’s blocks in Markdown', () => {
  it('reads a banner, a code sample and a media block, and writes them back', () => {
    const field = payload.collections.posts.config.flattenedFields.find(
      (candidate) => candidate.name === 'content',
    )
    const editorConfig = editorConfigFactory.fromField({
      field: field as RichTextField,
    })
    const markdown = [
      '<banner style="warning">',
      '  **Closed** on [holidays](/visit).',
      '</banner>',
      '',
      '```javascript',
      'const day = 1',
      '```',
      '',
      '<mediaBlock media="01a10c42-0000-7000-8000-000000000000"/>',
    ].join('\n')

    const state = convertMarkdownToLexical({ editorConfig, markdown })
    const fields = state.root.children.map(
      (node) => (node as { fields?: Record<string, unknown> }).fields,
    )
    expect(fields).toMatchObject([
      { blockType: 'banner', style: 'warning' },
      { blockType: 'code', code: 'const day = 1', language: 'javascript' },
      {
        blockType: 'mediaBlock',
        media: '01a10c42-0000-7000-8000-000000000000',
      },
    ])
    expect(JSON.stringify(fields[0]?.content)).toContain('"text":"Closed"')
    expect(convertLexicalToMarkdown({ data: state, editorConfig })).toBe(
      markdown,
    )
  })
})

describe('a post’s byline', () => {
  it('names its biographies, then its printed names, on the page and in the index', async () => {
    const stamp = Date.now()
    const person = await payload.create({
      collection: 'biographies',
      data: { _status: 'published', name: `Ana ${stamp}` } as never,
      overrideAccess: true,
    })
    const post = await payload.create({
      collection: 'posts',
      data: {
        _status: 'published',
        byline: [person.id],
        content: {
          root: {
            children: [
              {
                children: [{ text: 'A story.', type: 'text', version: 1 }],
                type: 'paragraph',
                version: 1,
              },
            ],
            type: 'root',
            version: 1,
          },
        },
        printedByline: [{ name: `Guest ${stamp}` }],
        slug: `bylined-${stamp}`,
        title: `Bylined ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const read = await payload.findByID({
      collection: 'posts',
      depth: 1,
      id: post.id,
      overrideAccess: true,
    })
    expect(formatByline(read, 'en')).toBe(`Ana ${stamp} and Guest ${stamp}`)
    const { docs } = await payload.find({
      collection: 'search' as never,
      depth: 0,
      overrideAccess: true,
      where: { 'doc.value': { equals: post.id } },
    })
    expect((docs[0] as unknown as { authorNames?: string }).authorNames).toBe(
      `Ana ${stamp}, Guest ${stamp}`,
    )
  })
})
