import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type FlattenedJoinField, type Payload } from 'payload'
import { generateKeyBetween } from 'payload/shared'

import config from '../../dev/payload.config'
import { getListableRegistrations } from '../../src/blocks/listing/registry'
import { getPassedSearchAccessValues } from '../../src/search/registry'
import { getSearchableEntries } from '../../src/search/searchable-entries'
import {
  isAlbumBehindSignIn,
  getAlbum,
  getAlbums,
  type AlbumReader,
} from '../../src/server/albums'
import { getCollectionListingItems } from '../../src/server/listing'

/**
 * What the site reads of the albums: the index and an album's page as each
 * reader sees them, the order the photos are shown in, the sign-in prompt,
 * and what the listing block and search are given of them.
 */

let payload: Payload
const stamp = Date.now().toString(36)

type Doc = { id: number | string } & Record<string, unknown>

const account = (name: string, ...roles: string[]) =>
  payload.create({
    collection: 'users',
    data: {
      email: `album-site-${name}-${stamp}@example.test`,
      grants: roles.map((role) => ({ note: 'test', role })),
      name,
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  }) as unknown as Promise<Doc>

let member: Doc
let volunteer: Doc
let keeper: Doc
let count = 0

const reader = (user?: Doc): AlbumReader => ({
  locale: 'en',
  payload,
  user: user as never,
})

const album = (data: Record<string, unknown>) =>
  payload.create({
    collection: 'albums',
    data: {
      access: 'member',
      slug: `site-album-${stamp}-${++count}`,
      title: `Site album ${stamp} ${count}`,
      ...data,
    } as never,
    overrideAccess: true,
  }) as unknown as Promise<Doc & { slug: string }>

const photo = async (albumId: Doc['id'], data: Record<string, unknown>) => {
  const buffer = await sharp({
    create: { background: '#557799', channels: 3, height: 800, width: 1200 },
  })
    .jpeg()
    .toBuffer()
  return payload.create({
    collection: 'album-photos',
    data: {
      album: albumId,
      alt: `Photo ${++count}`,
      people: 'adults',
      review: { status: 'approved' },
      ...data,
    } as never,
    file: {
      data: buffer,
      mimetype: 'image/jpeg',
      name: `album-site-${stamp}-${count}.jpg`,
      size: buffer.length,
    },
    overrideAccess: true,
  }) as unknown as Promise<Doc>
}

const publish = (id: Doc['id'], data: Record<string, unknown> = {}) =>
  payload.update({
    collection: 'albums',
    data: { _status: 'published', ...data } as never,
    id,
    overrideAccess: true,
  })

beforeAll(async () => {
  payload = await getPayload({ config })
  member = await account('member')
  volunteer = await account('volunteer', 'devsite:volunteer')
  keeper = await account('keeper', 'content:administrator')
})

afterAll(async () => {
  await payload.delete({
    collection: 'album-photos',
    overrideAccess: true,
    where: { filename: { like: `album-site-${stamp}` } },
  })
  await payload.delete({
    collection: 'albums',
    overrideAccess: true,
    where: { title: { like: `Site album ${stamp}` } },
  })
  await payload.db.destroy?.()
})

describe('the albums index', () => {
  it('lists the published albums each reader may see', async () => {
    const open = await album({ access: 'public', date: '2026-05-01' })
    const members = await album({ access: 'member', date: '2026-06-01' })
    const volunteers = await album({
      access: 'audience:devsite.volunteers',
      date: '2026-07-01',
    })
    const draft = await album({ access: 'public' })
    for (const shown of [open, members, volunteers]) await publish(shown.id)

    const mine = (albums: { id: unknown }[]) =>
      albums
        .map(({ id }) => id)
        .filter((id) =>
          [open, members, volunteers, draft].some((a) => a.id === id),
        )

    expect(mine(await getAlbums(reader()))).toEqual([open.id])
    expect(mine(await getAlbums(reader(member)))).toEqual([members.id, open.id])
    // Newest first.
    expect(mine(await getAlbums(reader(volunteer)))).toEqual([
      volunteers.id,
      members.id,
      open.id,
    ])
    // Whoever keeps the albums reads drafts in the panel; the site shows none.
    expect(mine(await getAlbums(reader(keeper)))).not.toContain(draft.id)
  })
})

describe('an album’s page', () => {
  it('hands a reader no cover image they may not see, once the cover is withheld', async () => {
    const target = await album({ access: 'public' })
    const cover = await photo(target.id, { access: 'public' })
    await publish(target.id, { access: 'public', cover: cover.id })
    await payload.update({
      collection: 'album-photos',
      data: { access: 'member' } as never,
      id: cover.id,
      overrideAccess: true,
    })
    const [listed] = (await getAlbums(reader())).filter(
      ({ id }) => id === target.id,
    )
    // A bare id: the card draws no picture, never a broken one.
    expect(typeof listed?.cover).not.toBe('object')
  })

  it('shows a signed-out reader the public photos, and says there are more', async () => {
    const shown = await album({ access: 'public' })
    const everyone = await photo(shown.id, { access: 'public' })
    await photo(shown.id, { access: 'member' })
    await publish(shown.id, { cover: everyone.id })

    const signedOut = await getAlbum(reader(), shown.slug)
    expect(signedOut?.photos.map(({ id }) => id)).toEqual([everyone.id])
    expect(signedOut?.morePhotosSignedIn).toBe(true)

    const signedIn = await getAlbum(reader(member), shown.slug)
    expect(signedIn?.photos).toHaveLength(2)
    expect(signedIn?.morePhotosSignedIn).toBe(false)
  })

  it('reads the photos a page at a time, and says how many there are in all', async () => {
    const shown = await album({ access: 'public' })
    const first = await photo(shown.id, { access: 'public' })
    const second = await photo(shown.id, { access: 'public' })
    await photo(shown.id, { access: 'public' })
    await publish(shown.id, { cover: first.id })

    const page = await getAlbum(reader(), shown.slug, { limit: 2 })
    expect(page?.photos.map(({ id }) => id)).toEqual([first.id, second.id])
    expect(page?.totalPhotos).toBe(3)
    // The photos not yet shown are no reason to sign in.
    expect(page?.morePhotosSignedIn).toBe(false)
    expect((await getAlbum(reader(), shown.slug))?.photos).toHaveLength(3)
  })

  it('asks a signed-out reader to sign in only for photos a member would then see', async () => {
    const shown = await album({ access: 'public' })
    const everyone = await photo(shown.id, { access: 'public' })
    await photo(shown.id, { access: 'audience:devsite.volunteers' })
    await publish(shown.id, { cover: everyone.id })

    const signedOut = await getAlbum(reader(), shown.slug)
    expect(signedOut?.photos.map(({ id }) => id)).toEqual([everyone.id])
    expect(signedOut?.morePhotosSignedIn).toBe(false)
  })

  it('shows the photos in the order the keeper dragged them into', async () => {
    const shown = await album({ access: 'public' })
    const first = await photo(shown.id, { access: 'public' })
    const second = await photo(shown.id, { access: 'public' })
    const third = await photo(shown.id, { access: 'public' })
    await publish(shown.id, { cover: first.id })
    const order = (
      payload.collections.albums!.config.flattenedFields.find(
        (field) => field.name === 'photos',
      ) as FlattenedJoinField
    ).defaultSort as string

    const ids = async () =>
      (await getAlbum(reader(), shown.slug))?.photos.map(({ id }) => id)
    expect(await ids()).toEqual([first.id, second.id, third.id])

    // As the panel's drag writes it: the third before the first, keyed
    // by Payload's own fractional index, which sorts alike whatever the
    // database's collation.
    const { [order]: firstKey } = (await payload.findByID({
      collection: 'album-photos',
      id: first.id,
      overrideAccess: true,
      showHiddenFields: true,
    })) as unknown as Record<string, string>
    expect(firstKey).toBeTruthy()
    await payload.db.updateOne({
      collection: 'album-photos',
      data: { [order]: generateKeyBetween(null, firstKey!) },
      id: third.id,
      returning: false,
    })
    expect(await ids()).toEqual([third.id, first.id, second.id])
  })

  it('shows whoever keeps the albums what it shows everyone: approved photos only', async () => {
    const shown = await album({ access: 'public' })
    const approved = await photo(shown.id, { access: 'public' })
    await photo(shown.id, { access: 'public', review: { status: 'pending' } })
    await publish(shown.id, { cover: approved.id })
    const view = await getAlbum(reader(keeper), shown.slug)
    expect(view?.photos.map(({ id }) => id)).toEqual([approved.id])
  })

  it('asks a signed-out reader of a walled album to sign in, and knows nothing of a draft', async () => {
    const walled = await album({ access: 'member' })
    await publish(walled.id)
    const draft = await album({ access: 'member' })

    expect(await getAlbum(reader(), walled.slug)).toBeNull()
    expect(await isAlbumBehindSignIn(payload, walled.slug)).toBe(true)
    expect(await isAlbumBehindSignIn(payload, draft.slug)).toBe(false)
    expect(await isAlbumBehindSignIn(payload, `nothing-${stamp}`)).toBe(false)
  })
})

describe('what the listing block and search are given', () => {
  const entry = (collection: string) =>
    getListableRegistrations(payload).find(
      (candidate) => candidate.collection === collection,
    )!

  it('lists public albums by their cover and public photos by themselves, drawn from their sizes', async () => {
    const shown = await album({ access: 'public', date: '2026-08-01' })
    const everyone = await photo(shown.id, {
      access: 'public',
      caption: 'At the stalls',
    })
    const walled = await photo(shown.id, { access: 'member' })
    await publish(shown.id, { cover: everyone.id })

    const albums = await getCollectionListingItems(payload, entry('albums'), {
      locale: 'en',
      where: { id: { equals: shown.id } },
    })
    expect(albums).toMatchObject([
      {
        href: `/en/albums/${shown.slug}`,
        image: { id: everyone.id },
        imageFromSizes: true,
      },
    ])

    const photos = await getCollectionListingItems(
      payload,
      entry('album-photos'),
      {
        locale: 'en',
        where: { album: { equals: shown.id } },
      },
    )
    expect(photos.map(({ id }) => id)).toEqual([String(everyone.id)])
    expect(photos[0]).toMatchObject({
      href: `/en/albums/${shown.slug}`,
      image: { id: everyone.id, variants: { medium: {} } },
      imageFromSizes: true,
      summary: 'At the stalls',
    })
    expect(photos.map(({ id }) => id)).not.toContain(String(walled.id))
  })

  it('indexes an album with its wall on the row, and passes the audiences its reader is in', () => {
    const albums = getSearchableEntries(payload).find(
      (candidate) => candidate.collection === 'albums',
    )
    expect(
      albums?.toRow?.({
        access: 'audience:devsite.volunteers',
        description: 'x',
      }),
    ).toEqual({ access: 'audience:devsite.volunteers', bodyText: 'x' })
    expect(
      getPassedSearchAccessValues({ payload, user: volunteer as never }),
    ).toContain('audience:devsite.volunteers')
    expect(
      getPassedSearchAccessValues({ payload, user: member as never }),
    ).not.toContain('audience:devsite.volunteers')
  })

  it('lets a link point at an album, and never at a photo', () => {
    type Node = Record<string, unknown>
    const addressed: Node[] = []
    const walk = (fields: unknown): void => {
      if (!Array.isArray(fields)) return
      for (const field of fields as Node[]) {
        if (
          field.type === 'relationship' &&
          (field.custom as Node | undefined)?.addressed
        )
          addressed.push(field)
        walk(field.fields)
        for (const tab of (field.tabs as Node[] | undefined) ?? [])
          walk(tab.fields)
        for (const block of (field.blocks as unknown[] | undefined) ?? [])
          if (block && typeof block === 'object') walk((block as Node).fields)
      }
    }
    for (const collection of payload.config.collections) walk(collection.fields)
    for (const block of payload.config.blocks ?? []) walk(block.fields)
    expect(addressed.length).toBeGreaterThan(0)
    for (const field of addressed) {
      expect(field.relationTo).toContain('albums')
      expect(field.relationTo).not.toContain('album-photos')
    }
  })
})
