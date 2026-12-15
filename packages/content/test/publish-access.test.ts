import { describe, expect, it } from 'vitest'

import type { Access, Config, FieldHook, TextField, Where } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { assertPermissionsGiven } from '@pravahaone/shared/payload'

import {
  canManagePages,
  canManageRecords,
  canWritePosts,
  createPublishingAccess,
} from '../src/access'
import { createAlbumsCollection } from '../src/collections/albums/create-albums-collection'
import { createLegalDocumentsCollection } from '../src/collections/legal-documents/collection'
import { createPagesCollection } from '../src/collections/pages/collection'
import {
  contentOptionsStore,
  resolveContentOptions,
  type ContentAccess,
} from '../src/options'
import { CONTENT_PERMISSIONS } from '../src/permissions'
import { CONTENT_SLUGS } from '../src/slugs'

// The rules of what `publishContent` gates, as Payload asks them: `create` with
// the document to be, `update` with what is being written and the
// document's id, `delete` with nothing. Each is asked here alone, over a
// site whose people hold the permissions they are listed with and a store of
// one published document; that Payload refuses on the answer is the int
// test's.

type Permission = keyof ContentAccess

const held =
  (name: string): ContentAccess[Permission] =>
  ({ req }) =>
    Boolean((req.user as { holds?: string[] } | null)?.holds?.includes(name))

const access = Object.fromEntries(
  Object.keys(CONTENT_PERMISSIONS).map((name) => [name, held(name)]),
) as ContentAccess

const config = { custom: {} } as unknown as Config
contentOptionsStore.remember(
  config,
  resolveContentOptions({ access, notify: { legal: () => [] } }),
)

const PUBLISHED = 'published-document'
/** Counts the stored documents a query's id names among the published. */
const count = ({
  where,
}: {
  where: { and: [{ id: { equals: string } }, ...unknown[]] }
}) =>
  Promise.resolve({
    totalDocs: where.and[0].id.equals === PUBLISHED ? 1 : 0,
  })

const person = (...holds: Permission[]) => ({ holds, id: 7 })
const asked = (
  rule: Access,
  user: unknown,
  data?: Record<string, unknown>,
  id?: string,
  payload: unknown = { config, count },
) =>
  rule({
    id,
    data,
    req: { payload, user },
    slug: 'documents',
  } as never)

const OWN: Where = {
  or: [{ authors: { in: [7] } }, { 'createdBy.value': { equals: 7 } }],
}
const DRAFTS = { _status: { equals: 'draft' } }

/**
 * Each collection the permission gates: its rules, and what each permission
 * that writes it reaches of it, all or one's own.
 */
const GATED: [
  string,
  ReturnType<typeof createPublishingAccess>,
  [Permission, true | Where][],
][] = [
  [
    'a post',
    createPublishingAccess(canWritePosts),
    [
      ['authorPosts', OWN],
      ['managePosts', true],
    ],
  ],
  ['a page', createPublishingAccess(canManagePages), [['managePages', true]]],
  [
    'an editorial record',
    createPublishingAccess(canManageRecords),
    [
      ['authorPosts', true],
      ['managePosts', true],
      ['managePages', true],
    ],
  ],
  [
    'an album',
    createAlbumsCollection(CONTENT_SLUGS).access as ReturnType<
      typeof createPublishingAccess
    >,
    [['manageAlbums', true]],
  ],
]

describe.each(GATED)('starting %s', (_, { create }, writers) => {
  it('is a writer’s as a draft, and refused them published', async () => {
    for (const [permission] of writers) {
      const user = person(permission)
      expect(await asked(create, user)).toBe(true)
      expect(await asked(create, user, { _status: 'draft' })).toBe(true)
      expect(await asked(create, user, { _status: 'published' })).toBe(false)
    }
  })

  it('is refused a writer whose data does not say draft: a copy of a published document is published', async () => {
    for (const [permission] of writers) {
      const user = person(permission)
      expect(await asked(create, user, {})).toBe(false)
      expect(await asked(create, user, { title: 'A copy' })).toBe(false)
    }
  })

  it('is whoever publishes’ published, where they write at all', async () => {
    for (const [permission] of writers) {
      const publisher = person(permission, 'publishContent')
      for (const data of [{}, { _status: 'draft' }, { _status: 'published' }]) {
        expect(await asked(create, publisher, data)).toBe(true)
      }
    }
    expect(await asked(create, person('publishContent'))).toBe(false)
    expect(await asked(create, null, { _status: 'draft' })).toBe(false)
  })
})

describe.each(GATED)('changing and removing %s', (_, { update }, writers) => {
  it('narrows a writer to the drafts they reach', async () => {
    for (const [permission, reach] of writers) {
      for (const data of [
        undefined,
        { title: 'Revised' },
        { _status: 'draft' },
      ]) {
        for (const id of [undefined, 'a-draft']) {
          expect(await asked(update, person(permission), data, id)).toEqual(
            reach === true ? DRAFTS : { and: [reach, DRAFTS] },
          )
        }
      }
    }
  })

  it('refuses a writer the change to published', async () => {
    for (const [permission] of writers) {
      expect(
        await asked(
          update,
          person(permission),
          { _status: 'published' },
          'a-draft',
        ),
      ).toBe(false)
    }
  })

  it('refuses a writer the change of a document stored published, whatever draft lies over it', async () => {
    for (const [permission, reach] of writers) {
      const user = person(permission)
      for (const data of [{}, { title: 'Revised' }, { _status: 'draft' }]) {
        expect(await asked(update, user, data, PUBLISHED)).toBe(false)
      }
      // Removing comes with no data and is asked of the stored document
      // itself.
      expect(await asked(update, user, undefined, PUBLISHED)).toEqual(
        reach === true ? DRAFTS : { and: [reach, DRAFTS] },
      )
    }
  })

  it('leaves whoever publishes what they reach, published or not', async () => {
    for (const [permission, reach] of writers) {
      const publisher = person(permission, 'publishContent')
      for (const data of [
        undefined,
        { _status: 'draft' },
        { _status: 'published' },
      ]) {
        for (const id of [undefined, 'a-draft', PUBLISHED]) {
          expect(await asked(update, publisher, data, id)).toEqual(reach)
        }
      }
    }
  })

  it('reaches nothing by publishing alone, nor signed out', async () => {
    expect(await asked(update, person('publishContent'))).toBe(false)
    expect(await asked(update, null)).toBe(false)
  })
})

describe('what the rule calls published, by how a status is kept', () => {
  // A site as the rule reads it: its languages, and whether the documents
  // keep a status for each. What the stored document is asked is kept.
  const languages = { defaultLocale: 'en', localeCodes: ['en', 'es'] }
  let askedOfStored: unknown
  const site = (localization: false | typeof languages, each: boolean) => ({
    collections: {
      documents: { config: { versions: { drafts: { localizeStatus: each } } } },
    },
    config: { custom: config.custom, localization },
    count: (args: { where: { and: [{ id: { equals: string } }, Where] } }) => {
      askedOfStored = args.where.and[1]
      return count(args)
    },
  })
  const { delete: remove, update } = createPublishingAccess(canManagePages)
  const keeper = person('managePages')
  const revised = { title: 'Revised' }

  it.each([
    ['one language', site(false, false)],
    ['several languages and one status', site(languages, false)],
  ])('is `_status` itself in a site of %s', async (_, payload) => {
    expect(await asked(update, keeper, revised, 'a-draft', payload)).toEqual(
      DRAFTS,
    )
    expect(askedOfStored).toEqual({ _status: { equals: 'published' } })
    expect(await asked(remove, keeper, undefined, 'a-draft', payload)).toEqual(
      DRAFTS,
    )
  })

  it('is published in any language where each has a status, and a draft is published in none', async () => {
    const payload = site(languages, true)
    const inNone = {
      and: [
        { '_status.en': { not_equals: 'published' } },
        { '_status.es': { not_equals: 'published' } },
      ],
    }
    expect(await asked(update, keeper, revised, 'a-draft', payload)).toEqual(
      inNone,
    )
    expect(askedOfStored).toEqual({
      or: [
        { '_status.en': { equals: 'published' } },
        { '_status.es': { equals: 'published' } },
      ],
    })
    expect(await asked(remove, keeper, undefined, 'a-draft', payload)).toEqual(
      inNone,
    )
    expect(await asked(update, keeper, revised, PUBLISHED, payload)).toBe(false)
    // One's own reach narrows beside it.
    expect(
      await asked(
        createPublishingAccess(canWritePosts).delete,
        person('authorPosts'),
        undefined,
        undefined,
        payload,
      ),
    ).toEqual({ and: [OWN, inNone] })
  })
})

describe('what the permission gates', () => {
  it('removes by the rule it changes by', () => {
    for (const [, rules] of GATED) expect(rules.delete).toBe(rules.update)
  })

  it('leaves a page to whoever keeps pages, never a writer of posts', async () => {
    const { create, update } = createPublishingAccess(canManagePages)
    for (const holds of [['authorPosts'], ['managePosts', 'publishContent']]) {
      const user = person(...(holds as Permission[]))
      expect(await asked(create, user, { _status: 'draft' })).toBe(false)
      expect(await asked(update, user)).toBe(false)
    }
  })
})

describe('a legal document', () => {
  // Two permissions reach it, each its own operations: which documents
  // exist, and their text.
  const {
    create,
    delete: remove,
    update,
  } = createLegalDocumentsCollection(CONTENT_SLUGS).access as ReturnType<
    typeof createPublishingAccess
  >
  const setter = person('manageLegalDocuments')
  const keeper = person('updateLegalDocuments')

  it('is started as a draft by whoever sets the documents, and published by whoever also publishes', async () => {
    expect(await asked(create, setter, { _status: 'draft' })).toBe(true)
    expect(await asked(create, setter, { _status: 'published' })).toBe(false)
    expect(await asked(create, setter, { title: 'A copy' })).toBe(false)
    expect(await asked(create, keeper, { _status: 'draft' })).toBe(false)
    expect(
      await asked(create, person('manageLegalDocuments', 'publishContent'), {
        _status: 'published',
      }),
    ).toBe(true)
  })

  it('is changed as a draft by whoever keeps the text, and published or changed once published by whoever also publishes', async () => {
    expect(
      await asked(update, keeper, { title: 'Revised' }, 'a-draft'),
    ).toEqual(DRAFTS)
    expect(
      await asked(update, keeper, { _status: 'published' }, 'a-draft'),
    ).toBe(false)
    expect(await asked(update, keeper, { title: 'Revised' }, PUBLISHED)).toBe(
      false,
    )
    expect(await asked(update, setter, { title: 'Revised' }, 'a-draft')).toBe(
      false,
    )
    const publisher = person('updateLegalDocuments', 'publishContent')
    for (const data of [{ title: 'Revised' }, { _status: 'published' }]) {
      expect(await asked(update, publisher, data, PUBLISHED)).toBe(true)
    }
  })

  it('is removed as a draft by whoever sets the documents, and once published by whoever also publishes', async () => {
    expect(await asked(remove, setter)).toEqual(DRAFTS)
    expect(await asked(remove, keeper)).toBe(false)
    expect(
      await asked(remove, person('manageLegalDocuments', 'publishContent')),
    ).toBe(true)
  })
})

describe('renaming or moving a page', () => {
  // The hook on a page's `path`, asked as Payload asks it once the path to
  // be is worked out, over pages kept by their parent: a draft above a
  // draft above a published page, a draft above a draft, and a draft above
  // a page with no slug, which a move does not carry.
  const [carries] = (
    createPagesCollection({ blocks: [], slugMap: CONTENT_SLUGS }).fields.find(
      (field) => fieldAffectsData(field) && field.name === 'path',
    ) as TextField
  ).hooks!.beforeChange as [FieldHook]
  const BENEATH: Record<
    string,
    { _status: string; id: string; slug: null | string }[]
  > = {
    above: [{ _status: 'draft', id: 'between', slug: 'between' }],
    between: [{ _status: 'published', id: 'live', slug: 'live' }],
    lone: [{ _status: 'draft', id: 'pending', slug: 'pending' }],
    slugless: [
      { _status: 'published', id: 'unaddressed', slug: 'unaddressed' },
    ],
    unslugged: [{ _status: 'draft', id: 'slugless', slug: null }],
  }
  let reads = 0
  const find = ({ where }: { where: { parent: { equals: string } } }) => {
    reads += 1
    return Promise.resolve({ docs: BENEATH[where.parent.equals] ?? [] })
  }
  const saved = (
    user: unknown,
    id: string,
    { parent = null, path = id }: { parent?: null | string; path?: string },
    rest: Record<string, unknown> = {},
  ) =>
    carries({
      data: { parent },
      operation: 'update',
      originalDoc: { id, parent: null, path: id },
      req: { payload: { config, db: { find } }, t: () => '', user },
      value: path,
      ...rest,
    } as never)
  const refusedAt = (save: Promise<unknown> | unknown) =>
    Promise.resolve(save).then(
      () => undefined,
      (error: { data: { errors: { path: string }[] } }) =>
        error.data.errors[0]!.path,
    )
  const keeper = person('managePages')

  it('is refused whoever does not publish while a page beneath is published, by the field that changed', async () => {
    expect(await refusedAt(saved(keeper, 'above', { path: 'renamed' }))).toBe(
      'slug',
    )
    expect(
      await refusedAt(
        saved(keeper, 'above', {
          parent: 'elsewhere',
          path: 'elsewhere/above',
        }),
      ),
    ).toBe('parent')
  })

  it('is theirs over drafts alone, and over a page a move does not carry', async () => {
    expect(await saved(keeper, 'lone', { path: 'renamed' })).toBe('renamed')
    expect(await saved(keeper, 'unslugged', { path: 'renamed' })).toBe(
      'renamed',
    )
  })

  it('reads nothing for whoever publishes, a save that moves nothing, a new page or a write with access overridden', async () => {
    reads = 0
    const moved = { path: 'renamed' }
    await saved(person('managePages', 'publishContent'), 'above', moved)
    await saved(keeper, 'above', {})
    await saved(keeper, 'above', moved, { operation: 'create' })
    await saved(keeper, 'above', moved, { overrideAccess: true })
    expect(reads).toBe(0)
  })
})

describe('an app that names nobody to publish', () => {
  it('is refused at boot, by the permission’s name', () => {
    const { publishContent: _, ...rest } = access
    expect(() =>
      assertPermissionsGiven('content', CONTENT_PERMISSIONS, rest),
    ).toThrow(
      'content: `access` needs a permission, answered at once, for `publishContent`.',
    )
  })
})
