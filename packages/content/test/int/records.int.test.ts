import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import config from '../../dev/payload.config'
import { getStoredSaying } from '../../src/server/saying'

/**
 * The editorial records on the content module's own config: the
 * three collections and their shape, what a visitor and an editor read of
 * them, a tree of places, and the panel's strings under the `content`
 * namespace.
 */

let payload: Payload
let author: { id: string }
const stamp = Date.now().toString(36)

beforeAll(async () => {
  payload = await getPayload({ config })
  author = (await payload.create({
    collection: 'users',
    data: {
      email: `records-${stamp}@example.org`,
      password: 'records-password-1',
      grants: [{ role: 'content:author' }],
    },
    overrideAccess: true,
  })) as { id: string }
})

afterAll(async () => {
  await payload.delete({
    collection: 'users',
    where: { email: { like: 'records-' } },
    overrideAccess: true,
  })
  await payload.db.destroy?.()
})

describe('the editorial records', () => {
  it('are three drafted collections with a name, a picture and a place to send the reader', () => {
    for (const slug of ['biographies', 'places', 'facilities'] as const) {
      const collection = payload.collections[slug]!
      expect(collection, slug).toBeDefined()
      expect(collection.config.versions?.drafts, slug).toBeTruthy()
      const names = collection.config.fields.map((field) =>
        fieldAffectsData(field) ? field.name : field.type,
      )
      expect(names, slug).toEqual(
        expect.arrayContaining(['name', 'slug', 'link']),
      )
    }
    expect(payload.collections.places!.config.hierarchy).toBeTruthy()
    expect(payload.collections.facilities!.config.hierarchy).toBeTruthy()
    expect(payload.collections.biographies!.config.hierarchy).toBeFalsy()
  })

  it('carry the panel’s strings under the content namespace', () => {
    const translations = payload.config.i18n.translations as Record<
      string,
      { content?: { biographies?: string } }
    >
    expect(translations.en?.content?.biographies).toBe('Biographies')
  })

  it('show a published biography to a visitor and keep a draft for whoever writes', async () => {
    const draft = await payload.create({
      collection: 'biographies',
      data: {
        name: `A visiting speaker ${stamp}`,
        slug: `speaker-${stamp}`,
        _status: 'draft',
      },
      draft: true,
      overrideAccess: true,
    })
    const published = await payload.create({
      collection: 'biographies',
      data: {
        name: `A founder ${stamp}`,
        slug: `founder-${stamp}`,
        _status: 'published',
      },
      overrideAccess: true,
    })
    const seen = await payload.find({
      collection: 'biographies',
      overrideAccess: false,
      where: { name: { like: stamp } },
    })
    expect(seen.docs.map((doc) => doc.id)).toEqual([published.id])
    const seenByAuthor = await payload.find({
      collection: 'biographies',
      overrideAccess: false,
      user: author as never,
      where: { name: { like: stamp } },
    })
    expect(seenByAuthor.docs.map((doc) => doc.id).sort()).toEqual(
      [draft.id, published.id].sort(),
    )
  })

  it('keep every saved version, published ones included, from a visitor', async () => {
    await payload.create({
      collection: 'biographies',
      data: {
        name: `A former trustee ${stamp}`,
        slug: `trustee-${stamp}`,
        _status: 'published',
      },
      overrideAccess: true,
    })
    for (const collection of [
      'biographies',
      'places',
      'facilities',
      'pages',
      'posts',
      'albums',
      'legal-documents',
    ] as const) {
      await expect(
        payload.findVersions({ collection, overrideAccess: false }),
        collection,
      ).rejects.toThrow(/not allowed/)
    }
    const versions = await payload.findVersions({
      collection: 'biographies',
      overrideAccess: false,
      user: author as never,
      where: { 'version.slug': { equals: `trustee-${stamp}` } },
    })
    expect(versions.totalDocs).toBeGreaterThan(0)
  })

  it('let an author draft a record and refuse a visitor', async () => {
    const written = await payload.create({
      collection: 'facilities',
      data: {
        name: `The hall ${stamp}`,
        slug: `hall-${stamp}`,
        kind: 'hall',
        _status: 'draft',
      },
      draft: true,
      overrideAccess: false,
      user: author as never,
    })
    expect(written.kind).toBe('hall')
    await expect(
      payload.create({
        collection: 'facilities',
        data: { name: `Nobody's hall ${stamp}`, slug: `nobody-${stamp}` },
        overrideAccess: false,
      }),
    ).rejects.toMatchObject({ status: 403 })
  })

  it('keep a place inside another, and refuse both coordinates but one', async () => {
    const city = await payload.create({
      collection: 'places',
      data: {
        name: `Eastfield ${stamp}`,
        slug: `eastfield-${stamp}`,
        kind: 'city',
        _status: 'published',
      },
      overrideAccess: true,
    })
    const house = await payload.create({
      collection: 'places',
      data: {
        name: `The Alder house ${stamp}`,
        slug: `alder-${stamp}`,
        kind: 'building',
        parent: city.id,
        coordinates: { latitude: 50.5, longitude: 3.25 },
        _status: 'published',
      },
      overrideAccess: true,
    })
    const parent = house.parent as { id: string } | string
    expect(typeof parent === 'object' ? parent.id : parent).toBe(city.id)
    await expect(
      payload.create({
        collection: 'places',
        data: {
          name: `Nowhere ${stamp}`,
          slug: `nowhere-${stamp}`,
          coordinates: { latitude: 1 },
        },
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('keep a person’s dates as far as they are known, and the name in its own script with its language', async () => {
    const person = await payload.create({
      collection: 'biographies',
      data: {
        _status: 'published',
        born: { date: '1931-04-09T12:00:00.000Z', precision: 'day' },
        died: {
          circa: true,
          date: '2004-11-04T12:00:00.000Z',
          precision: 'month',
        },
        earlierName: 'Elinor Harwood',
        name: `Elin Hart ${stamp}`,
        nameInScript: 'এলিন হার্ট',
        nameLanguage: 'bn',
        slug: `elin-hart-${stamp}`,
      },
      overrideAccess: true,
    })
    expect(person.born).toMatchObject({
      date: '1931-04-09T12:00:00.000Z',
      month: 4,
      precision: 'day',
    })
    expect(person.died).toMatchObject({
      circa: true,
      date: '2004-11-01T12:00:00.000Z',
      month: 11,
      precision: 'month',
    })
    expect(person).toMatchObject({
      earlierName: 'Elinor Harwood',
      nameLanguage: 'bn',
    })
    await expect(
      payload.create({
        collection: 'biographies',
        data: {
          name: `Unmarked ${stamp}`,
          nameInScript: 'অনিতা দাস',
          slug: `unmarked-${stamp}`,
        },
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('keep timeline entries: drafted and translated, a span at its precision, naming people and a place', async () => {
    const collection = payload.collections['timeline-entries']!
    expect(collection.config.versions?.drafts).toBeTruthy()
    const person = await payload.create({
      collection: 'biographies',
      data: { name: `Tomas Reed ${stamp}`, slug: `tomas-reed-${stamp}` },
      overrideAccess: true,
    })
    const place = await payload.create({
      collection: 'places',
      data: { name: `Mill Lane ${stamp}`, slug: `mill-lane-${stamp}` },
      overrideAccess: true,
    })
    const span = await payload.create({
      collection: 'timeline-entries',
      data: {
        biographies: [person.id],
        place: place.id,
        title: `A new name ${stamp}`,
        when: {
          date: '1946-03-01T12:00:00.000Z',
          end: '1972-06-01T12:00:00.000Z',
          precision: 'year',
        },
      },
      overrideAccess: true,
    })
    expect(span.when).toMatchObject({
      date: '1946-01-01T12:00:00.000Z',
      end: '1972-01-01T12:00:00.000Z',
      month: null,
      precision: 'year',
    })
    await expect(
      payload.create({
        collection: 'timeline-entries',
        data: {
          title: `Backwards ${stamp}`,
          when: {
            date: '1972-01-01T12:00:00.000Z',
            end: '1946-01-01T12:00:00.000Z',
            precision: 'year',
          },
        },
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('publish a quote only once it is checked, and keep its original with its language', async () => {
    const draft = await payload.create({
      collection: 'quotes',
      data: {
        _status: 'draft',
        original: 'আবার দেখা হবে',
        originalLanguage: 'bn',
        text: `We will meet again ${stamp}`,
      },
      draft: true,
      overrideAccess: true,
    })
    await expect(
      payload.update({
        collection: 'quotes',
        data: { _status: 'published' },
        id: draft.id,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({ status: 400 })
    const published = await payload.update({
      collection: 'quotes',
      data: {
        _status: 'published',
        checked: {
          against: 'Collected Letters, second edition',
          by: 'An editor',
        },
      },
      id: draft.id,
      overrideAccess: true,
    })
    expect(published).toMatchObject({
      _status: 'published',
      original: 'আবার দেখা হবে',
      originalLanguage: 'bn',
    })
    await expect(
      payload.create({
        collection: 'quotes',
        data: {
          original: 'धन्यवाद',
          text: `No language ${stamp}`,
        },
        draft: true,
        overrideAccess: true,
      }),
    ).resolves.toBeDefined()
    const seen = await payload.find({
      collection: 'quotes',
      overrideAccess: false,
      where: { text: { like: stamp } },
    })
    expect(seen.docs.map((doc) => doc.id)).toEqual([published.id])
  })

  it('hand a quote’s look its speaker with their portrait, and nothing else of the biography', async () => {
    const image = await sharp({
      create: { background: '#7799aa', channels: 3, height: 500, width: 400 },
    })
      .jpeg()
      .toBuffer()
    const portrait = await payload.create({
      collection: 'media',
      data: { alt: `A portrait ${stamp}` } as never,
      file: {
        data: image,
        mimetype: 'image/jpeg',
        name: `portrait-${stamp}.jpg`,
        size: image.length,
      },
      overrideAccess: true,
    })
    const speaker = await payload.create({
      collection: 'biographies',
      data: {
        _status: 'published',
        name: `Elin Hart ${stamp}`,
        portrait: portrait.id,
        role: 'A student',
        slug: `speaker-portrait-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const quote = await payload.create({
      collection: 'quotes',
      data: {
        _status: 'published',
        checked: { against: 'Collected Talks, vol. 1', by: 'An editor' },
        speaker: speaker.id,
        text: `Begin where you are ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const saying = await getStoredSaying(payload, { quote: quote.id }, 'en')
    expect(saying?.speaker).toMatchObject({
      name: `Elin Hart ${stamp}`,
      portrait: { alt: `A portrait ${stamp}`, id: portrait.id },
    })
    expect(saying?.speaker).not.toHaveProperty('role')
    // The upload's files go with it, out of the package's dev folder.
    await payload.delete({
      collection: 'media',
      id: portrait.id,
      overrideAccess: true,
    })
  })
})
