import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import config from '../../dev/payload.config'

/**
 * The albums against a real database: who sees a photo (its album's wall,
 * its own, its review, its album published), who may add, change and
 * review one, what publishing an album asks of the person who publishes
 * it, and how a photo's file is served. The dev config declares one
 * audience, `devsite.volunteers`, and a role that grants it.
 */

let payload: Payload
const stamp = Date.now().toString(36)
const VOLUNTEERS = 'audience:devsite.volunteers'

type Doc = { id: number | string } & Record<string, unknown>

const account = (name: string, ...roles: string[]) =>
  payload.create({
    collection: 'users',
    data: {
      email: `album-${name}-${stamp}@example.test`,
      grants: roles.map((role) => ({ note: 'test', role })),
      name,
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  }) as unknown as Promise<Doc>

const as = (user: unknown) => ({
  overrideAccess: false as const,
  user: user as never,
})

let keeper: Doc
let photographer: Doc
let otherPhotographer: Doc
let member: Doc
let volunteer: Doc

const jpeg = (color: string) =>
  sharp({
    create: { background: color, channels: 3, height: 600, width: 900 },
  })
    .jpeg()
    .toBuffer()

let count = 0

const album = (data: Record<string, unknown> = {}) =>
  payload.create({
    collection: 'albums',
    data: {
      access: 'member',
      title: `Album ${stamp} ${++count}`,
      ...data,
    } as never,
    overrideAccess: true,
  }) as unknown as Promise<Doc>

/** A photo added past access, reviewed as `review` says. */
const photo = async (
  albumId: Doc['id'],
  data: Record<string, unknown> = {},
  options: Record<string, unknown> = { overrideAccess: true },
) => {
  const buffer = await jpeg('#7799aa')
  return payload.create({
    collection: 'album-photos',
    data: { album: albumId, alt: 'Three people at a table', ...data } as never,
    file: {
      data: buffer,
      mimetype: 'image/jpeg',
      name: `album-photo-${stamp}-${++count}.jpg`,
      size: buffer.length,
    },
    ...options,
  }) as unknown as Promise<Doc>
}

const approved = { people: 'adults', review: { status: 'approved' } }

/** The ids of `photos` the reader finds. */
const seenBy = async (user: unknown, photos: readonly Doc[]) => {
  const { docs } = await payload.find({
    collection: 'album-photos',
    limit: 0,
    pagination: false,
    where: { id: { in: photos.map(({ id }) => id) } },
    ...as(user),
  })
  return docs.map(({ id }) => id).sort()
}

const ids = (...photos: Doc[]) => photos.map(({ id }) => id).sort()

/** What a refused write says: its message and each field's. */
const refusal = async (write: Promise<unknown>): Promise<string> => {
  try {
    await write
  } catch (error) {
    const fields =
      (error as { data?: { errors?: { message: string }[] } }).data?.errors ??
      []
    return [(error as Error).message, ...fields.map((f) => f.message)].join(
      ' | ',
    )
  }
  throw new Error('The write went through.')
}

beforeAll(async () => {
  payload = await getPayload({ config })
  keeper = await account('keeper', 'content:administrator')
  photographer = await account('photographer', 'content:photographer')
  otherPhotographer = await account('other', 'content:photographer')
  member = await account('member')
  volunteer = await account('volunteer', 'devsite:volunteer')
})

afterAll(async () => {
  await payload.delete({
    collection: 'album-photos',
    overrideAccess: true,
    where: { 'album.title': { like: `Album ${stamp}` } },
  })
  await payload.delete({
    collection: 'albums',
    overrideAccess: true,
    where: { title: { like: `Album ${stamp}` } },
  })
  await payload.db.destroy?.()
})

describe('who sees a photo', () => {
  it('passes both walls, the album’s and its own, once it is approved', async () => {
    const shown = await album({ _status: 'published', access: 'public' })
    const everyone = await photo(shown.id, { ...approved, access: 'public' })
    const signedIn = await photo(shown.id, { ...approved, access: 'member' })
    const waiting = await photo(shown.id, { access: 'public' })
    const volunteers = await photo(shown.id, {
      ...approved,
      access: VOLUNTEERS,
    })
    const all = [everyone, signedIn, waiting, volunteers]

    expect(await seenBy(undefined, all)).toEqual(ids(everyone))
    expect(await seenBy(member, all)).toEqual(ids(everyone, signedIn))
    expect(await seenBy(volunteer, all)).toEqual(
      ids(everyone, signedIn, volunteers),
    )
    // In the panel, whoever works on the albums sees every one.
    expect(await seenBy(photographer, all)).toEqual(ids(...all))
  })

  it('is no wider than its album: a public photo in a members’ album is for members', async () => {
    const members = await album({ _status: 'published', access: 'member' })
    const marked = await photo(members.id, { ...approved, access: 'public' })
    expect(await seenBy(undefined, [marked])).toEqual([])
    expect(await seenBy(member, [marked])).toEqual(ids(marked))
  })

  it('is seen by nobody outside the panel until its album is published, and the album’s changes reach it', async () => {
    const draft = await album({ access: 'member' })
    const inside = await photo(draft.id, { ...approved, access: 'member' })
    expect(await seenBy(member, [inside])).toEqual([])

    await payload.update({
      collection: 'albums',
      data: { _status: 'published' } as never,
      id: draft.id,
      overrideAccess: true,
    })
    expect(await seenBy(member, [inside])).toEqual(ids(inside))

    // A draft saved over the published album changes nothing yet.
    await payload.update({
      collection: 'albums',
      data: { access: VOLUNTEERS } as never,
      draft: true,
      id: draft.id,
      overrideAccess: true,
    })
    expect(await seenBy(member, [inside])).toEqual(ids(inside))

    // Published, the new wall reaches the photo.
    await payload.update({
      collection: 'albums',
      data: { _status: 'published', access: VOLUNTEERS } as never,
      id: draft.id,
      overrideAccess: true,
    })
    expect(await seenBy(member, [inside])).toEqual([])
    expect(await seenBy(volunteer, [inside])).toEqual(ids(inside))

    // Unpublished, nobody outside the panel.
    await payload.update({
      collection: 'albums',
      data: { _status: 'draft' } as never,
      id: draft.id,
      overrideAccess: true,
    })
    expect(await seenBy(volunteer, [inside])).toEqual([])
  })

  it('is walled only to a group that is offered', async () => {
    const somewhere = await album()
    expect(
      await refusal(
        photo(somewhere.id, { access: 'audience:nobody.declared' }),
      ),
    ).toMatch(/No group called “audience:nobody.declared”/)
  })

  it('keeps who is in it, who reviewed it and who added it from anyone outside the panel', async () => {
    const shown = await album({ _status: 'published', access: 'public' })
    const everyone = await photo(shown.id, { ...approved, access: 'public' })
    const read = await payload.findByID({
      collection: 'album-photos',
      id: everyone.id,
      ...as(undefined),
    })
    expect(read).not.toHaveProperty('people')
    expect(read).not.toHaveProperty('review')
    expect(read).not.toHaveProperty('createdBy')
    expect(read).not.toHaveProperty('albumAccess')
  })

  it('lists every audience declared in the walls’ select, after public and member', () => {
    const field = payload.collections.albums!.config.fields.find(
      (candidate) => fieldAffectsData(candidate) && candidate.name === 'access',
    ) as { admin?: { components?: { Field?: { clientProps?: unknown } } } }
    const props = field.admin?.components?.Field?.clientProps as {
      options: Record<string, { label: unknown; value: string }[]>
    }
    expect(props.options['']).toEqual([
      { label: { key: 'content:albums.access.public' }, value: 'public' },
      { label: { key: 'content:albums.access.member' }, value: 'member' },
      { label: 'Volunteers', value: VOLUNTEERS },
    ])
  })
})

describe('adding and reviewing photos', () => {
  it('lets a photographer add a photo, as waiting, walled to members, saying nothing of who is in it', async () => {
    const target = await album()
    const added = await photo(
      target.id,
      { access: 'public', people: 'adults', review: { status: 'approved' } },
      as(photographer),
    )
    const stored = await payload.findByID({
      collection: 'album-photos',
      id: added.id,
      overrideAccess: true,
    })
    expect(stored.review?.status).toBe('pending')
    expect(stored.access).toBe('member')
    expect(stored.people ?? null).toBeNull()
    const uploader = (stored.createdBy as { value: Doc | string } | null)?.value
    expect(typeof uploader === 'object' ? uploader.id : uploader).toBe(
      photographer.id,
    )
  })

  it('lets a photographer change only their own photos, and only until they are reviewed', async () => {
    const target = await album()
    const own = await photo(target.id, {}, as(photographer))
    const others = await photo(target.id, {}, as(otherPhotographer))

    const changed = await payload.update({
      collection: 'album-photos',
      data: { caption: 'At the table' } as never,
      id: own.id,
      ...as(photographer),
    })
    expect(changed.caption).toBe('At the table')

    await expect(
      payload.update({
        collection: 'album-photos',
        data: { caption: 'Not mine' } as never,
        id: others.id,
        ...as(photographer),
      }),
    ).rejects.toThrow()

    await payload.update({
      collection: 'album-photos',
      data: approved as never,
      id: own.id,
      ...as(keeper),
    })
    await expect(
      payload.update({
        collection: 'album-photos',
        data: { caption: 'After review' } as never,
        id: own.id,
        ...as(photographer),
      }),
    ).rejects.toThrow()
    await expect(
      payload.delete({
        collection: 'album-photos',
        id: own.id,
        ...as(photographer),
      }),
    ).rejects.toThrow()
  })

  it('stamps who reviewed a photo and when, and asks who is in it before approving it', async () => {
    const target = await album()
    const added = await photo(target.id)
    expect(
      await refusal(
        payload.update({
          collection: 'album-photos',
          data: { review: { status: 'approved' } } as never,
          id: added.id,
          ...as(keeper),
        }),
      ),
    ).toMatch(/Say who can be recognized/)

    const before = Date.now()
    const reviewed = await payload.update({
      collection: 'album-photos',
      data: approved as never,
      id: added.id,
      ...as(keeper),
    })
    const by = reviewed.review?.by as Doc | string | undefined
    expect(typeof by === 'object' ? by?.id : by).toBe(keeper.id)
    expect(Date.parse(String(reviewed.review?.at))).toBeGreaterThanOrEqual(
      before - 1000,
    )

    // The stamp is the record of the review: no request rewrites it.
    const forged = await payload.update({
      collection: 'album-photos',
      data: {
        review: {
          ...approved.review,
          at: '2020-01-01T00:00:00.000Z',
          by: photographer.id,
          consentWording: 'Forged.',
          note: 'kept',
        },
      } as never,
      id: added.id,
      ...as(keeper),
    })
    const stamp = forged.review as {
      at?: string
      by?: Doc | string
      consentWording?: null | string
      note?: string
    }
    expect(stamp.note).toBe('kept')
    expect(stamp.at).toBe(reviewed.review?.at)
    expect(typeof stamp.by === 'object' ? stamp.by?.id : stamp.by).toBe(
      keeper.id,
    )
    expect(stamp.consentWording ?? null).toBeNull()
  })
})

describe('publishing an album', () => {
  const publish = (id: Doc['id'], data: Record<string, unknown> = {}) =>
    payload.update({
      collection: 'albums',
      data: { _status: 'published', ...data } as never,
      id,
      ...as(keeper),
    })

  it('asks the person publishing it to confirm, and keeps who, when and what', async () => {
    const target = await album()
    await photo(target.id, approved)
    expect(await refusal(publish(target.id))).toMatch(/Confirm this/)

    const published = await publish(target.id, { confirmConsent: true })
    expect(published._status).toBe('published')
    const consent = published.consent as {
      at?: string
      by?: Doc | string
      wording?: string
    }
    expect(typeof consent.by === 'object' ? consent.by.id : consent.by).toBe(
      keeper.id,
    )
    expect(consent.at).toBeTruthy()
    expect(consent.wording).toMatch(/can be recognized/)
  })

  it('waits for alt text on every approved photo in the default language', async () => {
    const target = await album()
    await photo(target.id, { ...approved, alt: '' })
    expect(await refusal(publish(target.id, { confirmConsent: true }))).toMatch(
      /1 approved photo\(s\) have no alt text/,
    )
  })

  it('shows a public album under one of its own approved, public photos', async () => {
    const target = await album({ access: 'public' })
    const walled = await photo(target.id, { ...approved, access: 'member' })
    const open = await photo(target.id, { ...approved, access: 'public' })
    expect(
      await refusal(
        publish(target.id, { access: 'public', confirmConsent: true }),
      ),
    ).toMatch(/A public album needs a cover/)
    expect(
      await refusal(
        publish(target.id, {
          access: 'public',
          confirmConsent: true,
          cover: walled.id,
        }),
      ),
    ).toMatch(/approved and public/)
    const published = await publish(target.id, {
      access: 'public',
      confirmConsent: true,
      cover: open.id,
    })
    expect(published._status).toBe('published')
  })

  it('is not asked of a write no person makes', async () => {
    const target = await album()
    await photo(target.id, { ...approved, alt: '' })
    const published = await payload.update({
      collection: 'albums',
      data: { _status: 'published' } as never,
      id: target.id,
      overrideAccess: true,
    })
    expect(published._status).toBe('published')
  })

  it('does not remove an album that still has photos', async () => {
    const target = await album()
    const inside = await photo(target.id)
    expect(
      await refusal(
        payload.delete({ collection: 'albums', id: target.id, ...as(keeper) }),
      ),
    ).toMatch(/still has 1 photo/)
    await payload.delete({
      collection: 'album-photos',
      id: inside.id,
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'albums',
      id: target.id,
      ...as(keeper),
    })
  })
})

describe('an album and its photos as parent and children', () => {
  let albumManager: Doc

  beforeAll(async () => {
    albumManager = await account('album-manager', 'content:album-manager')
  })

  const publishedAlbum = async (data: Record<string, unknown> = {}) => {
    const target = await album({ access: 'public', ...data })
    const cover = await photo(target.id, { ...approved, access: 'public' })
    await payload.update({
      collection: 'albums',
      data: {
        _status: 'published',
        confirmConsent: true,
        cover: cover.id,
      } as never,
      id: target.id,
      ...as(keeper),
    })
    return target
  }

  it('rule 1: shows a photo only while its album is published', async () => {
    const target = await publishedAlbum()
    const shown = await photo(target.id, { ...approved, access: 'public' })
    expect(await seenBy(null, [shown])).toEqual(ids(shown))
    await payload.update({
      collection: 'albums',
      data: { _status: 'draft' } as never,
      id: target.id,
      overrideAccess: true,
    })
    expect(await seenBy(null, [shown])).toEqual([])
  })

  it('rule 2: shows a photo of a published album only once it is approved', async () => {
    const target = await publishedAlbum()
    const waiting = await photo(target.id, {
      access: 'public',
      people: 'adults',
    })
    expect(await seenBy(null, [waiting])).toEqual([])
  })

  it('rule 3: approving a photo of a published album is a publish, with its consent', async () => {
    const target = await publishedAlbum()
    const added = await photo(target.id, { access: 'public', people: 'adults' })
    expect(
      await refusal(
        payload.update({
          collection: 'album-photos',
          data: { review: { status: 'approved' } } as never,
          id: added.id,
          ...as(albumManager),
        }),
      ),
    ).toMatch(/not allowed|publish/i)
    expect(
      await refusal(
        payload.update({
          collection: 'album-photos',
          data: { review: { status: 'approved' } } as never,
          id: added.id,
          ...as(keeper),
        }),
      ),
    ).toMatch(/Confirm this/)
    const shown = await payload.update({
      collection: 'album-photos',
      data: { confirmConsent: true, review: { status: 'approved' } } as never,
      id: added.id,
      ...as(keeper),
    })
    const review = shown.review as { by?: unknown; consentWording?: string }
    expect(review.consentWording).toMatch(/can be recognized/)
    expect(await seenBy(null, [added])).toEqual(ids(added))
  })

  it('rule 3: widening an approved photo of a published album is a publish too', async () => {
    const target = await publishedAlbum()
    const narrow = await photo(target.id, { ...approved, access: 'member' })
    expect(
      await refusal(
        payload.update({
          collection: 'album-photos',
          data: { access: 'public' } as never,
          id: narrow.id,
          ...as(albumManager),
        }),
      ),
    ).toMatch(/not allowed|publish/i)
    // Narrowing shows it to fewer people, and asks nothing.
    const wide = await photo(target.id, { ...approved, access: 'public' })
    const narrowed = await payload.update({
      collection: 'album-photos',
      data: { access: 'member' } as never,
      id: wide.id,
      ...as(albumManager),
    })
    expect(narrowed.access).toBe('member')
  })

  it('rule 3: moving an approved photo into a published album is a publish too', async () => {
    const draft = await album({ access: 'public' })
    const moved = await photo(draft.id, { ...approved, access: 'public' })
    const target = await publishedAlbum()
    expect(
      await refusal(
        payload.update({
          collection: 'album-photos',
          data: { album: target.id } as never,
          id: moved.id,
          ...as(albumManager),
        }),
      ),
    ).toMatch(/not allowed|publish/i)
    expect(await seenBy(null, [moved])).toEqual([])
  })

  it('rule 3: changing the picture of a shown photo is a publish too', async () => {
    const target = await publishedAlbum()
    const shown = await photo(target.id, { ...approved, access: 'public' })
    expect(await seenBy(null, [shown])).toEqual(ids(shown))
    const buffer = await jpeg('#aa2222')
    const swap = (user: Doc, data: object) =>
      payload.update({
        collection: 'album-photos',
        data: data as never,
        file: {
          data: buffer,
          mimetype: 'image/jpeg',
          name: 'swapped.jpg',
          size: buffer.length,
        },
        id: shown.id,
        ...as(user),
      })
    expect(await refusal(swap(albumManager, {}))).toMatch(
      /not allowed|publish/i,
    )
    // Whoever may publish confirms the consent again for the new picture.
    expect(await refusal(swap(keeper, {}))).toMatch(/Confirm this/)
    const swapped = await swap(keeper, { confirmConsent: true })
    expect(swapped.filename).not.toBe(shown.filename)
    // Saving it again with the same file is no new publish.
    await payload.update({
      collection: 'album-photos',
      data: { access: 'public' } as never,
      id: shown.id,
      ...as(albumManager),
    })
  })

  it('rule 4: a photo is no wider than its album', async () => {
    const target = await publishedAlbum({ access: 'member' })
    const open = await photo(target.id, { ...approved, access: 'public' })
    expect(await seenBy(null, [open])).toEqual([])
    expect(await seenBy(member, [open])).toEqual(ids(open))
  })
})

describe('a photo’s file name', () => {
  it('names the stored file and its sizes by no part of the uploaded name', async () => {
    const target = await album()
    const added = await photo(target.id, approved)
    expect(String(added.filename)).not.toContain('album-photo')
    const sizes = added.variants as Record<string, { filename?: string | null }>
    for (const size of Object.values(sizes)) {
      expect(String(size.filename ?? '')).not.toContain('album-photo')
    }
  })

  it('takes its extension from the type when the uploaded name has none', async () => {
    const target = await album()
    const buffer = await jpeg('#7799aa')
    const added = (await payload.create({
      collection: 'album-photos',
      data: { album: target.id, alt: 'Two people', ...approved } as never,
      file: {
        data: buffer,
        mimetype: 'image/jpeg',
        name: `priya-and-kids-${stamp}`,
        size: buffer.length,
      },
      overrideAccess: true,
    })) as unknown as Doc
    expect(String(added.filename)).not.toContain('priya')
    expect(String(added.filename)).toMatch(/^[0-9a-f-]{36}\.jpg$/)
  })
})

describe('a photo’s file', () => {
  /** Payload's file route, as a request from `user` reaches it. */
  const fetchFile = async (filename: string, user?: unknown) => {
    const endpoint = payload.collections['album-photos']!.config.endpoints
    const route = Array.isArray(endpoint)
      ? endpoint.find(({ path }) => path === '/file/:filename')
      : undefined
    const req = await createPayloadRequest({ user: user as never, payload })
    req.routeParams = { collection: 'album-photos', filename }
    try {
      return (await route!.handler(req)) as Response
    } catch (error) {
      return new Response(null, {
        status: (error as { status?: number }).status ?? 500,
      })
    }
  }

  it('is served through the wall, and kept by no shared cache', async () => {
    const shown = await album({ _status: 'published', access: 'public' })
    const everyone = await photo(shown.id, { ...approved, access: 'public' })
    const signedIn = await photo(shown.id, { ...approved, access: 'member' })

    const open = await fetchFile(String(everyone.filename))
    expect(open.status).toBe(200)
    expect(open.headers.get('cache-control')).toBe('private, no-store')

    expect((await fetchFile(String(signedIn.filename))).status).toBe(403)
    const forMember = await fetchFile(String(signedIn.filename), member)
    expect(forMember.status).toBe(200)
    expect(forMember.headers.get('cache-control')).toBe('private, no-store')

    // A generated size is walled with its photo.
    const variants = signedIn.variants as Record<string, { filename?: string }>
    expect((await fetchFile(String(variants.medium?.filename))).status).toBe(
      403,
    )
  })
})
