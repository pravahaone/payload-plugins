import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  commitTransaction,
  createPayloadRequest,
  getPayload,
  handleEndpoints,
  initTransaction,
  killTransaction,
  type Payload,
} from 'payload'
import { fieldAffectsData } from 'payload/shared'

import {
  getListableEntry,
  getOfferedViews,
} from '@pravahaone/payload-content/registries'
import { getListingItems } from '@pravahaone/payload-content/server/listing'

import config from '../../dev/payload.config'
import { LOCATION_HEADER_SLUG } from '../../src/blocks/location-header'
import {
  getAcknowledgment,
  getLegalEntity,
  getMainLocation,
  getRevenueLocationSlug,
  getSignatureImage,
  getTaxStatement,
  US_501C3_ACKNOWLEDGMENT,
  US_501C3_RELIGIOUS_ACKNOWLEDGMENT,
} from '../../src/entities'
import { getLocationPagesMode } from '../../src/options'
import { createLocationServer } from '../../src/server'

/**
 * The content module and this module, on a site of their own, against a
 * real database: what `locationPlugin()` installs, who may read and write, the
 * relationship it adds to the named collections, and the readers' view of
 * active locations and the documents that name them.
 */

let payload: Payload
const stamp = Date.now().toString(36)
const server = createLocationServer(async () => payload)

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('location()', () => {
  it('installs the collection, orderable, its pages in tree mode', () => {
    expect(payload.collections.locations).toBeDefined()
    expect(payload.collections.locations!.config.orderable).toBe(true)
    expect(getLocationPagesMode(payload)).toBe('tree')
  })

  it('offers the location header block to the page builder, and lists a location’s pages on the record', () => {
    const layout = payload.collections.pages!.config.flattenedFields.find(
      (field) => field.name === 'layout',
    ) as {
      blockReferences?: ({ slug: string } | string)[]
      blocks?: { slug: string }[]
    }
    const slugs = [
      ...(layout.blockReferences ?? []),
      ...(layout.blocks ?? []),
    ].map((block) => (typeof block === 'string' ? block : block.slug))
    expect(slugs).toContain(LOCATION_HEADER_SLUG)
    expect(
      payload.collections.locations!.config.fields.find(
        (field) => fieldAffectsData(field) && field.name === 'pages',
      ),
    ).toMatchObject({ collection: 'pages', on: 'location', type: 'join' })
  })

  it('adds the optional location relationship to the named collections', () => {
    for (const slug of ['pages', 'posts'] as const) {
      const field = payload.collections[slug]!.config.fields.find(
        (candidate) =>
          fieldAffectsData(candidate) && candidate.name === 'location',
      )
      expect(field, slug).toMatchObject({
        relationTo: 'locations',
        required: false,
        type: 'relationship',
      })
    }
  })

  it('reads its active locations for everyone and refuses a visitor’s write', async () => {
    const created = await payload.create({
      collection: 'locations',
      data: { name: `Public ${stamp}`, slug: `public-${stamp}` } as never,
      overrideAccess: true,
    })
    const anonymous = await payload.find({
      collection: 'locations',
      overrideAccess: false,
      where: { id: { equals: created.id } },
    })
    expect(anonymous.totalDocs).toBe(1)
    // A location that is not active is staff's until it is.
    const hidden = await payload.create({
      collection: 'locations',
      data: {
        active: false,
        name: `Hidden ${stamp}`,
        slug: `hidden-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const asked = await payload.find({
      collection: 'locations',
      overrideAccess: false,
      where: { id: { equals: hidden.id } },
    })
    expect(asked.totalDocs).toBe(0)
    await expect(
      payload.create({
        collection: 'locations',
        data: { name: 'Nobody', slug: `nobody-${stamp}` } as never,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })
})

describe('the readers', () => {
  let activeId: string

  beforeAll(async () => {
    const active = await payload.create({
      collection: 'locations',
      data: {
        address: {
          locality: 'Eastfield',
          postalCode: '43004',
          region: 'OH',
          streetAddress: '1 Main Street',
        },
        name: `Community Center ${stamp}`,
        phones: [{ number: '+16145550100' }],
        slug: `community-center-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    activeId = active.id
    await payload.create({
      collection: 'locations',
      data: {
        active: false,
        name: `Closed ${stamp}`,
        slug: `closed-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'pages',
      data: {
        _status: 'published',
        layout: [{ blockType: 'content', columns: [] }],
        location: activeId,
        slug: `about-us-${stamp}`,
        title: `About Community Center ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'posts',
      data: {
        _status: 'published',
        content: {
          root: {
            children: [
              {
                children: [
                  { format: 0, text: 'News.', type: 'text', version: 1 },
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
        location: activeId,
        slug: `community-news-${stamp}`,
        title: `Community news ${stamp}`,
      } as never,
      overrideAccess: true,
    })
  })

  it('lists active locations only, with the town, and finds one by slug', async () => {
    const slugs = await server.getActiveLocationSlugs()
    expect(slugs).toContain(`community-center-${stamp}`)
    expect(slugs).not.toContain(`closed-${stamp}`)

    const found = await server.getLocationBySlug({
      locale: 'en',
      slug: `community-center-${stamp}`,
    })
    expect(found?.id).toBe(activeId)
    expect(
      await server.getLocationBySlug({ locale: 'en', slug: `closed-${stamp}` }),
    ).toBeNull()
  })

  it('groups the published documents that name a location by collection, linked by the registered path', async () => {
    const related = await server.getRelatedDocuments({ id: activeId }, 'en')
    expect(related.map((group) => group.collection)).toEqual(['pages', 'posts'])
    expect(related[0]!.items).toEqual([
      {
        href: `/en/about-us-${stamp}`,
        title: `About Community Center ${stamp}`,
      },
    ])
    expect(related[1]!.items).toEqual([
      {
        href: `/en/articles/community-news-${stamp}`,
        title: `Community news ${stamp}`,
      },
    ])
  })

  it('serves the card as a download and a 404 for an inactive location', async () => {
    const response = await server.vCardResponse({
      locale: 'en',
      pageUrl: `https://example.test/en/locations/community-center-${stamp}`,
      slug: `community-center-${stamp}`,
    })
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe(
      'text/vcard;charset=utf-8',
    )
    expect(response.headers.get('Content-Disposition')).toBe(
      `attachment; filename="Community Center ${stamp}.vcf"`,
    )
    expect(await response.text()).toContain('TEL;TYPE=WORK,VOICE:+16145550100')

    const missing = await server.vCardResponse({
      locale: 'en',
      pageUrl: '',
      slug: `closed-${stamp}`,
    })
    expect(missing.status).toBe(404)
  })
})

describe('who keeps locations and legal entities', () => {
  const account = async (name: string, roles: string[] = []) =>
    payload.create({
      collection: 'users',
      data: {
        email: `${name}-${stamp}@example.test`,
        grants: roles.map((role) => ({ note: 'test', role })),
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })

  it('shows who made a location and a legal entity to staff, never to a visitor or a member', async () => {
    const administrator = await account('stamp-admin', [
      'location:administrator',
    ])
    const member = await account('stamp-member')
    const entity = await payload.create({
      collection: 'legal-entities',
      data: { taxId: '98-7654321', legalName: `Stamped ${stamp}` } as never,
      overrideAccess: false,
      user: administrator as never,
    })
    const place = await payload.create({
      collection: 'locations',
      data: { name: `Stamped ${stamp}`, slug: `stamped-${stamp}` } as never,
      overrideAccess: false,
      user: administrator as never,
    })
    for (const [collection, id] of [
      ['legal-entities', entity.id],
      ['locations', place.id],
    ] as const) {
      const read = async (user?: unknown) =>
        (await payload.findByID({
          collection,
          depth: 0,
          id,
          overrideAccess: false,
          user: user as never,
        })) as unknown as Record<string, unknown>
      for (const reader of [undefined, member]) {
        const shown = await read(reader)
        expect(shown.id, collection).toBe(id)
        expect(shown, collection).not.toHaveProperty('createdBy')
        expect(shown, collection).not.toHaveProperty('updatedBy')
      }
      expect(await read(administrator), collection).toHaveProperty('createdBy')
    }
  })

  it('lets the locations administrator write both, and an account holder neither', async () => {
    const administrator = await account('loc-admin', ['location:administrator'])
    const member = await account('loc-member')

    const entity = await payload.create({
      collection: 'legal-entities',
      data: { taxId: '12-3456789', legalName: `Entity ${stamp}` } as never,
      overrideAccess: false,
      user: administrator as never,
    })
    const place = await payload.create({
      collection: 'locations',
      data: {
        legalEntity: entity.id,
        name: `Kept ${stamp}`,
        slug: `kept-${stamp}`,
      } as never,
      overrideAccess: false,
      user: administrator as never,
    })
    expect(place.legalEntity).toBeTruthy()

    for (const collection of ['legal-entities', 'locations'] as const) {
      await expect(
        payload.create({
          collection,
          data: {
            legalName: 'Not mine',
            name: 'Not mine',
            slug: `not-mine-${stamp}`,
          } as never,
          overrideAccess: false,
          user: member as never,
        }),
        collection,
      ).rejects.toThrow(/not allowed/)
    }
    await expect(
      payload.update({
        collection: 'legal-entities',
        id: entity.id,
        data: { taxId: '98-7654321' } as never,
        overrideAccess: false,
        user: member as never,
      }),
    ).rejects.toThrow(/not allowed/)

    // Printed on public documents, so public to read.
    const asVisitor = await payload.findByID({
      collection: 'legal-entities',
      id: entity.id,
      overrideAccess: false,
    })
    expect(asVisitor.legalName).toBe(`Entity ${stamp}`)
  })

  it('keeps a signature in its row, encrypted: the keepers read it, the server stamps with it, and nobody else sees it', async () => {
    const administrator = await account('sig-admin', ['location:administrator'])
    const member = await account('sig-member')
    // A transparent 1×1 PNG.
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
      'base64',
    )
    const dataURL = `data:image/png;base64,${png.toString('base64')}`
    const entity = await payload.create({
      collection: 'legal-entities',
      data: { legalName: `Signed ${stamp}`, signature: dataURL } as never,
      overrideAccess: false,
      user: administrator as never,
    })
    const place = await payload.create({
      collection: 'locations',
      data: {
        legalEntity: entity.id,
        name: `Signed ${stamp}`,
        slug: `signed-${stamp}`,
      } as never,
      overrideAccess: true,
    })

    // In the database, only the envelope.
    const stored = await payload.db.findOne<{ id: string; signature?: string }>(
      {
        collection: 'legal-entities',
        where: { id: { equals: entity.id } },
      },
    )
    expect(stored?.signature).toMatch(/^v1:/)

    const kept = await payload.findByID({
      collection: 'legal-entities',
      id: entity.id,
      overrideAccess: false,
      user: administrator as never,
    })
    expect(kept.signature).toBe(dataURL)
    for (const user of [null, member]) {
      const read = await payload.findByID({
        collection: 'legal-entities',
        id: entity.id,
        overrideAccess: false,
        user: user as never,
      })
      expect(read.legalName).toBe(`Signed ${stamp}`)
      expect(read).not.toHaveProperty('signature')
    }
    const rest = await handleEndpoints({
      config,
      request: new Request(
        `http://localhost:3000/api/legal-entities/${entity.id}?depth=2`,
      ),
    })
    expect(rest.status).toBe(200)
    const body = (await rest.json()) as Record<string, unknown>
    expect(body.legalName).toBe(`Signed ${stamp}`)
    expect(body).not.toHaveProperty('signature')

    // A location populating its entity carries no signature, even for a keeper.
    const populated = await payload.findByID({
      collection: 'locations',
      depth: 2,
      id: place.id,
      overrideAccess: false,
      user: administrator as never,
    })
    expect(populated.legalEntity).toMatchObject({
      legalName: `Signed ${stamp}`,
    })
    expect(populated.legalEntity).not.toHaveProperty('signature')

    expect(await getSignatureImage(payload, entity as never)).toEqual(png)
    // None is no image; an entity gone, or a signature no key opens, is said,
    // for the caller to log.
    expect((await getSignatureImage(payload, null)).length).toBe(0)
    await expect(
      getSignatureImage(payload, { id: crypto.randomUUID() } as never),
    ).rejects.toThrow()
    await payload.db.updateOne({
      collection: 'legal-entities',
      data: {
        signature: payload.encrypt(dataURL, {
          secret: 'another-app-s-field-encryption-key',
        }),
      },
      where: { id: { equals: entity.id } },
    })
    await expect(getSignatureImage(payload, entity as never)).rejects.toThrow(
      /no encryption key opens/,
    )
  })

  it('refuses a signature that is not an image it recognizes, before it is stored', async () => {
    for (const signature of [
      `data:image/svg+xml;base64,${Buffer.from('<svg onload="alert(1)"/>').toString('base64')}`,
      `data:image/png;base64,${Buffer.from('not a png').toString('base64')}`,
    ]) {
      await expect(
        payload.create({
          collection: 'legal-entities',
          data: { legalName: `Refused ${stamp}`, signature } as never,
          overrideAccess: true,
        }),
      ).rejects.toThrow()
    }
  })

  it('refuses a malformed EIN in the United States, and deleting an entity a location names', async () => {
    await expect(
      payload.create({
        collection: 'legal-entities',
        data: {
          legalName: 'Bad EIN',
          mailingAddress: { country: 'US' },
          taxId: '123456789',
        } as never,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/invalid: Tax Id/)
    // Elsewhere a tax ID is the country's own form.
    await payload.delete({
      collection: 'legal-entities',
      id: (
        await payload.create({
          collection: 'legal-entities',
          data: {
            legalName: `Abroad ${stamp}`,
            mailingAddress: { country: 'GB' },
            taxId: '1234567',
          } as never,
          overrideAccess: true,
        })
      ).id,
      overrideAccess: true,
    })
    const entity = await payload.create({
      collection: 'legal-entities',
      data: { legalName: `Named ${stamp}` } as never,
      overrideAccess: true,
    })
    const place = await payload.create({
      collection: 'locations',
      data: {
        legalEntity: entity.id,
        name: `Naming ${stamp}`,
        slug: `naming-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    await expect(
      payload.delete({
        collection: 'legal-entities',
        id: entity.id,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/still belongs/)
    await payload.update({
      collection: 'locations',
      id: place.id,
      data: { legalEntity: null } as never,
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'legal-entities',
      id: entity.id,
      overrideAccess: true,
    })
  })

  it('keeps the note of a day off from everyone but who manages activities', async () => {
    const place = await payload.create({
      collection: 'locations',
      data: {
        active: true,
        name: `Note Hall ${stamp}`,
        slug: `note-hall-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const activity = await payload.create({
      collection: 'activities',
      data: {
        daysOff: [
          { day: '2026-11-01T12:00:00.000Z', note: 'The teacher is away' },
        ],
        location: place.id,
        name: `Noted class ${stamp}`,
        repeats: { days: ['Sunday'], every: 'week' },
        times: [{ start: '18:00' }],
      } as never,
      overrideAccess: true,
    })
    const read = async (user?: unknown) =>
      (
        await payload.findByID({
          collection: 'activities',
          depth: 0,
          id: activity.id,
          overrideAccess: false,
          user: user as never,
        })
      ).daysOff?.[0]
    const seen = await read()
    expect(seen?.day).toBe('2026-11-01T12:00:00.000Z')
    expect(seen?.note ?? undefined).toBeUndefined()
    expect((await read(await account('note-member')))?.note).toBeFalsy()
    const administrator = await account('note-admin', [
      'location:administrator',
    ])
    expect((await read(administrator))?.note).toBe('The teacher is away')
  })
})

describe('the main location', () => {
  const mains = async () =>
    (
      await payload.find({
        collection: 'locations',
        depth: 0,
        pagination: false,
        where: { main: { equals: true } },
        overrideAccess: true,
      })
    ).docs

  it('is exactly one: the mark moves, and is never simply taken off', async () => {
    // Earlier tests created locations; the first of them took the mark.
    const before = await mains()
    expect(before).toHaveLength(1)

    const next = await payload.create({
      collection: 'locations',
      data: {
        main: true,
        name: `Main ${stamp}`,
        slug: `main-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const after = await mains()
    expect(after.map((location) => location.id)).toEqual([next.id])
    expect((await getMainLocation(payload))?.id).toBe(next.id)

    await expect(
      payload.update({
        collection: 'locations',
        id: next.id,
        data: { main: false } as never,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/always the main one/)
    await expect(
      payload.delete({
        collection: 'locations',
        id: next.id,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/main location/)
  })

  it('stays one when two locations are marked main at the same moment', async () => {
    for (const round of [1, 2, 3]) {
      const pair = await Promise.all(
        ['east', 'west'].map((side) =>
          payload.create({
            collection: 'locations',
            data: {
              name: `${side} ${round} ${stamp}`,
              slug: `${side}-${round}-${stamp}`,
            } as never,
            overrideAccess: true,
          }),
        ),
      )
      await Promise.all(
        pair.map((location) =>
          payload.update({
            collection: 'locations',
            id: location.id,
            data: { main: true } as never,
            overrideAccess: true,
          }),
        ),
      )
      expect(await mains(), `round ${round}`).toHaveLength(1)
    }
  })

  it('gives a location its own legal entity, or the main location’s when it names none', async () => {
    const trust = await payload.create({
      collection: 'legal-entities',
      data: {
        taxId: '36-0000001',
        legalName: `Example Organization ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const foundation = await payload.create({
      collection: 'legal-entities',
      data: {
        taxId: '38-0000002',
        legalName: `Example Foundation ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const main = (await getMainLocation(payload))!
    await payload.update({
      collection: 'locations',
      id: main.id,
      data: { legalEntity: trust.id } as never,
      overrideAccess: true,
    })
    const eastside = await payload.create({
      collection: 'locations',
      data: { name: `Eastside ${stamp}`, slug: `eastside-${stamp}` } as never,
      overrideAccess: true,
    })
    const sideHall = await payload.create({
      collection: 'locations',
      data: {
        legalEntity: foundation.id,
        name: `Side Hall ${stamp}`,
        slug: `foundation-${stamp}`,
      } as never,
      overrideAccess: true,
    })

    expect((await getLegalEntity(payload, eastside.id))?.taxId).toBe(
      '36-0000001',
    )
    expect((await getLegalEntity(payload, sideHall))?.taxId).toBe('38-0000002')
    // Nothing named at all: the main location's.
    expect((await getLegalEntity(payload, null))?.taxId).toBe('36-0000001')

    // What a payment's metadata carries for the back office's split.
    expect(await getRevenueLocationSlug(payload, sideHall.id)).toBe(
      `foundation-${stamp}`,
    )
    expect(await getRevenueLocationSlug(payload, null)).toBe(main.slug)
  })
})

describe('what a legal entity says of itself', () => {
  const entity = (data: Record<string, unknown>, locale = 'en') =>
    payload.create({
      collection: 'legal-entities',
      data: { legalName: `Sayer ${stamp}`, ...data } as never,
      locale: locale as never,
      overrideAccess: true,
    })

  it('says nothing where no status is chosen, on the page or on a letter', async () => {
    const silent = await entity({})
    expect(await getTaxStatement(silent as never, 'en')).toBeNull()
    expect(getAcknowledgment(silent as never)).toBeNull()
  })

  it('words 501(c)(3) in the reader’s language, with the EIN where there is one', async () => {
    const charity = await entity({ taxId: '36-0000009', taxStatus: 'us-501c3' })
    expect(await getTaxStatement(charity as never, 'en')).toBe(
      `Sayer ${stamp} is a 501(c)(3) tax-exempt organization (EIN 36-0000009). Donations are tax-deductible to the extent allowed by law.`,
    )
    expect(await getTaxStatement(charity as never, 'es')).toContain(
      'sección 501(c)(3) (EIN 36-0000009)',
    )
    const noEin = await entity({ taxStatus: 'us-501c3' })
    expect(await getTaxStatement(noEin as never, 'en')).not.toContain('EIN')
    // A letter says none were given, or none but religious benefits.
    expect(getAcknowledgment(charity as never)).toBe(US_501C3_ACKNOWLEDGMENT)
    const hall = await entity({
      religiousBenefitsOnly: true,
      taxStatus: 'us-501c3',
    })
    expect(getAcknowledgment(hall as never)).toBe(
      US_501C3_RELIGIOUS_ACKNOWLEDGMENT,
    )
  })

  it('lets an organization exempt under another clause, or in another country, say it itself', async () => {
    const trust = await entity({
      acknowledgment: 'No benefit was received in return.',
      taxStatement:
        'Donations are eligible for deduction under section 80G of the Income Tax Act.',
      taxStatus: 'other',
    })
    expect(await getTaxStatement(trust as never, 'en')).toContain('section 80G')
    expect(getAcknowledgment(trust as never)).toBe(
      'No benefit was received in return.',
    )
    // Its own words win over the platform's for a status the platform knows.
    const own = await entity({
      taxStatement: 'Counsel’s wording.',
      taxStatus: 'us-501c3',
    })
    expect(await getTaxStatement(own as never, 'en')).toBe('Counsel’s wording.')
    // `other` with nothing written says nothing.
    expect(
      await getTaxStatement(
        (await entity({ taxStatus: 'other' })) as never,
        'en',
      ),
    ).toBeNull()
  })
})

describe('a location’s page in the tree', () => {
  const page = (data: Record<string, unknown>) =>
    payload.create({
      collection: 'pages',
      data: {
        _status: 'published',
        hero: { type: 'none' },
        layout: [{ blockType: 'content', columns: [] }],
        ...data,
      } as never,
      overrideAccess: true,
    })
  const refusal = async (attempt: Promise<unknown>) => {
    try {
      await attempt
    } catch (error) {
      return (error as { data?: { errors?: { message: string }[] } }).data
        ?.errors?.[0]?.message
    }
    return null
  }

  it('holds the landing page beneath the hub to the location’s slug, and a page elsewhere to nothing', async () => {
    const hub = await page({ slug: 'locations', title: `Hub ${stamp}` })
    const north = await payload.create({
      collection: 'locations',
      data: { name: `North ${stamp}`, slug: `north-${stamp}` } as never,
      overrideAccess: true,
    })

    expect(
      await refusal(
        page({
          location: north.id,
          parent: hub.id,
          slug: 'wrong',
          title: `Wrong ${stamp}`,
        }),
      ),
    ).toMatch(new RegExp(`must be "north-${stamp}"`))

    const server = createLocationServer(async () => payload)
    const before = await server.getLocations('en')
    expect(before.find(({ slug }) => slug === `north-${stamp}`)?.hasPage).toBe(
      false,
    )

    const landing = await page({
      location: north.id,
      parent: hub.id,
      slug: `north-${stamp}`,
      title: `North ${stamp}`,
    })
    expect(landing.path).toBe(`locations/north-${stamp}`)
    const after = await server.getLocations('en')
    expect(after.find(({ slug }) => slug === `north-${stamp}`)?.hasPage).toBe(
      true,
    )

    // A history page beneath the landing names the location too; its slug is its own.
    const history = await page({
      location: north.id,
      parent: landing.id,
      title: 'History',
    })
    expect(history.path).toBe(`locations/north-${stamp}/history`)

    // The location keeps its slug while its landing page names it.
    expect(
      await refusal(
        payload.update({
          collection: 'locations',
          data: { slug: `north-renamed-${stamp}` } as never,
          id: north.id,
          overrideAccess: true,
        }),
      ),
    ).toMatch(/take the location off that page/)
  })

  it('keeps the slug of a location whose landing page names it only in a draft', async () => {
    // The hub, which the test before this one may have made.
    const {
      docs: [found],
    } = await payload.find({
      collection: 'pages',
      overrideAccess: true,
      where: { path: { equals: 'locations' } },
    })
    const hub =
      found ?? (await page({ slug: 'locations', title: `Hub ${stamp}` }))
    const south = await payload.create({
      collection: 'locations',
      data: { name: `South ${stamp}`, slug: `south-${stamp}` } as never,
      overrideAccess: true,
    })
    const landing = await page({
      parent: hub.id,
      slug: `south-${stamp}`,
      title: `South ${stamp}`,
    })
    // The published page names no location; its newest draft does.
    await payload.update({
      collection: 'pages',
      data: { location: south.id } as never,
      draft: true,
      id: landing.id,
      overrideAccess: true,
    })
    expect(
      await refusal(
        payload.update({
          collection: 'locations',
          data: { slug: `south-renamed-${stamp}` } as never,
          id: south.id,
          overrideAccess: true,
        }),
      ),
    ).toEqual(expect.stringMatching(/take the location off that page/))
  })
})

describe('a form routed to a location', () => {
  it('writes to the location at its own address, which the public cannot read', async () => {
    const place = await payload.create({
      collection: 'locations',
      data: {
        active: true,
        email: `center-${stamp}@pravaha.org`,
        name: `Routed center ${stamp}`,
        slug: `routed-center-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const read = await payload.findByID({
      collection: 'locations',
      id: place.id,
      depth: 0,
      overrideAccess: false,
    })
    expect((read as { email?: string }).email).toBeUndefined()

    const form = await payload.create({
      collection: 'forms',
      data: {
        confirmationMessage: {
          root: {
            type: 'root',
            children: [
              {
                type: 'paragraph',
                children: [{ type: 'text', text: 'Thank you.', version: 1 }],
                version: 1,
              },
            ],
            direction: 'ltr',
            format: '',
            indent: 0,
            version: 1,
          },
        },
        confirmationType: 'message',
        fields: [{ blockType: 'text', label: 'Message', name: 'message' }],
        routes: [{ to: [{ location: place.id }] }],
        submitButtonLabel: 'Send',
        title: `Routed ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const sent: { subject: string; to: string }[] = []
    const previousSend = payload.sendEmail
    payload.sendEmail = (async (message: (typeof sent)[number]) => {
      sent.push(message)
    }) as never
    try {
      await payload.create({
        collection: 'form-submissions',
        data: {
          form: form.id,
          submissionData: [{ field: 'message', value: 'Are you open today?' }],
        } as never,
        overrideAccess: true,
      })
    } finally {
      payload.sendEmail = previousSend
    }
    expect(
      sent
        .filter((mail) => mail.subject.startsWith('Form sent'))
        .map((mail) => mail.to),
    ).toEqual([`center-${stamp}@pravaha.org`])
  })
})

describe('the zone a location keeps', () => {
  it('starts in the site’s, is never cleared, and reads as the site’s where a row has none', async () => {
    const siteZone = payload.config.admin.timezones?.defaultTimezone
    expect(siteZone).toBe('UTC')
    const place = await payload.create({
      collection: 'locations',
      data: { name: `Zoned ${stamp}`, slug: `zoned-${stamp}` } as never,
      overrideAccess: true,
    })
    expect(place.timezone).toBe(siteZone)
    await expect(
      payload.update({
        collection: 'locations',
        data: { timezone: null } as never,
        id: place.id,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({ status: 400 })
    // A zone not offered is refused as Payload refuses any option not offered.
    await expect(
      payload.update({
        collection: 'locations',
        data: { timezone: 'America/Chicag' } as never,
        id: place.id,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({ status: 400 })

    // A row with no zone stored reads as the site's.
    await payload.db.updateOne({
      collection: 'locations',
      data: { timezone: null } as never,
      id: place.id,
    })
    const read = await payload.findByID({
      collection: 'locations',
      id: place.id,
      overrideAccess: true,
    })
    expect(read.timezone).toBe(siteZone)
  })
})

describe('a location on a cached page', () => {
  it('purges the address it leaves when its slug changes', async () => {
    const { getLocationOptions } = await import('../../src/options')
    const options = getLocationOptions(payload) as {
      revalidate?: { path: (path: string) => void; tag: (tag: string) => void }
    }
    const before = options.revalidate
    const paths: string[] = []
    options.revalidate = { path: (path) => paths.push(path), tag: () => {} }
    try {
      const place = await payload.create({
        collection: 'locations',
        data: { name: `Moving ${stamp}`, slug: `moving-${stamp}` } as never,
        overrideAccess: true,
      })
      paths.length = 0
      await payload.update({
        collection: 'locations',
        data: { slug: `moved-${stamp}` } as never,
        id: place.id,
        overrideAccess: true,
      })
      expect(paths).toContain(`/en/locations/moving-${stamp}`)
      expect(paths).toContain(`/en/locations/moved-${stamp}`)
    } finally {
      options.revalidate = before
    }
  })
})

describe('a location records need', () => {
  it('is not deleted while they name it, and the refusal says which', async () => {
    const hall = await payload.create({
      collection: 'locations',
      data: {
        name: `Main Hall ${stamp}`,
        slug: `main-hall-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const weekly = await payload.create({
      collection: 'activities',
      data: {
        location: hall.id,
        name: `Weekly meeting ${stamp}`,
        repeats: { days: ['Monday'], every: 'week' },
        times: [{ start: '18:00' }],
      } as never,
      overrideAccess: true,
    })
    await expect(
      payload.delete({
        collection: 'locations',
        id: hall.id,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({
      message: expect.stringMatching(/cannot be deleted.*Activities \(1\)/),
      status: 409,
    })
    await payload.delete({
      collection: 'activities',
      id: weekly.id,
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'locations',
      id: hall.id,
      overrideAccess: true,
    })
  })
  it('is not deleted while a page shows it in a block', async () => {
    const hall = await payload.create({
      collection: 'locations',
      data: {
        name: `Block hall ${stamp}`,
        slug: `block-hall-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const page = (await payload.create({
      collection: 'landing-pages' as never,
      data: {
        layout: [{ blockType: 'locationHeader', location: hall.id }],
      } as never,
      overrideAccess: true,
    })) as { id: string }
    await expect(
      payload.delete({
        collection: 'locations',
        id: hall.id,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({ status: 409 })
    await payload.delete({
      collection: 'landing-pages' as never,
      id: page.id,
      overrideAccess: true,
    })
  })

  it('is not deleted while a draft not yet published shows it in a block', async () => {
    const hall = await payload.create({
      collection: 'locations',
      data: {
        name: `Draft hall ${stamp}`,
        slug: `draft-hall-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const page = await payload.create({
      collection: 'pages',
      data: {
        _status: 'published',
        hero: { type: 'none' },
        layout: [{ blockType: 'content', columns: [] }],
        slug: `draft-hall-page-${stamp}`,
        title: `Draft hall page ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    // A draft lives in the versions table; the published page is unchanged.
    await payload.update({
      collection: 'pages',
      data: {
        layout: [{ blockType: LOCATION_HEADER_SLUG, location: hall.id }],
      } as never,
      draft: true,
      id: page.id,
      overrideAccess: true,
    })
    await expect(
      payload.delete({
        collection: 'locations',
        id: hall.id,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({
      message: expect.stringMatching(/Pages \(1\)/),
      status: 409,
    })
    // Only the newest draft counts: once a later draft drops the block, the
    // location can go.
    await payload.update({
      collection: 'pages',
      data: { layout: [{ blockType: 'content', columns: [] }] } as never,
      draft: true,
      id: page.id,
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'locations',
      id: hall.id,
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'pages',
      id: page.id,
      overrideAccess: true,
    })
  })

  it('counts a published page once though its record and its newest version both show it', async () => {
    const hall = await payload.create({
      collection: 'locations',
      data: {
        name: `Published hall ${stamp}`,
        slug: `published-hall-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const page = await payload.create({
      collection: 'pages',
      data: {
        _status: 'published',
        hero: { type: 'none' },
        layout: [{ blockType: LOCATION_HEADER_SLUG, location: hall.id }],
        slug: `published-hall-page-${stamp}`,
        title: `Published hall page ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    await expect(
      payload.delete({
        collection: 'locations',
        id: hall.id,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({
      message: expect.stringMatching(/Pages \(1\)/),
      status: 409,
    })
    await payload.delete({
      collection: 'pages',
      id: page.id,
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'locations',
      id: hall.id,
      overrideAccess: true,
    })
  })

  it('is not deleted while a draft of a global names it in a row', async () => {
    const hall = await payload.create({
      collection: 'locations',
      data: {
        name: `Linked hall ${stamp}`,
        slug: `linked-hall-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const attempt = () =>
      payload.delete({
        collection: 'locations',
        id: hall.id,
        overrideAccess: true,
      })
    // Saved as a draft only: the global's own record has no rows yet.
    await payload.updateGlobal({
      data: { links: [{ location: hall.id }] } as never,
      draft: true,
      overrideAccess: true,
      slug: 'branch-links' as never,
    })
    await expect(attempt()).rejects.toMatchObject({
      message: expect.stringMatching(/Branch Links: Links \(1\)/),
      status: 409,
    })
    // Published, the same row is in the record and the newest version.
    await payload.updateGlobal({
      data: { _status: 'published', links: [{ location: hall.id }] } as never,
      overrideAccess: true,
      slug: 'branch-links' as never,
    })
    await expect(attempt()).rejects.toMatchObject({
      message: expect.stringMatching(/Branch Links: Links \(1\)/),
      status: 409,
    })
    await payload.updateGlobal({
      data: { _status: 'published', links: [] } as never,
      overrideAccess: true,
      slug: 'branch-links' as never,
    })
    await attempt()
  })

  it('is not deleted while a row of another record requires it', async () => {
    const shop = await payload.create({
      collection: 'locations',
      data: { name: `Shop ${stamp}`, slug: `shop-${stamp}` } as never,
      overrideAccess: true,
    })
    const stock = (await payload.create({
      collection: 'stock-counts' as never,
      data: { rows: [{ location: shop.id }] } as never,
      overrideAccess: true,
    })) as { id: string }
    await expect(
      payload.delete({
        collection: 'locations',
        id: shop.id,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({
      message: expect.stringMatching(/Stock Counts \(1\)/),
      status: 409,
    })
    await payload.delete({
      collection: 'stock-counts' as never,
      id: stock.id,
      overrideAccess: true,
    })
  })
})

describe('what recurs at a location', () => {
  it('is laid out on the days it falls on, at the clock time of its place and its season', async () => {
    const center = await payload.create({
      collection: 'locations',
      data: {
        name: `Guest House ${stamp}`,
        slug: `guest-house-${stamp}`,
        timezone: 'America/Chicago',
      } as never,
      overrideAccess: true,
    })
    const evening = await payload.create({
      collection: 'activities',
      data: {
        attendance: 'both',
        location: center.id,
        name: `Evening class ${stamp}`,
        repeats: {
          days: [
            'Monday',
            'Tuesday',
            'Wednesday',
            'Thursday',
            'Friday',
            'Saturday',
            'Sunday',
          ],
          every: 'week',
        },
        times: [
          { from: '11', start: '18:00', until: '4' },
          { from: '5', start: '19:00', until: '10' },
        ],
      } as never,
      overrideAccess: true,
    })
    await expect(
      payload.create({
        collection: 'activities',
        data: {
          location: center.id,
          name: `Half a season ${stamp}`,
          repeats: { days: ['Sunday'], every: 'week' },
          times: [{ from: '11', start: '18:00' }],
        } as never,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({ status: 400 })

    const items = await getListingItems(
      payload,
      {
        collection: 'activities',
        filters: { activities: { location: [center.id] } },
        limit: 10,
        populateBy: 'collection',
        view: 'schedule',
        window: {
          from: '2026-10-30T17:00:00.000Z',
          until: '2026-11-02T17:00:00.000Z',
        },
      },
      { locale: 'en' },
    )
    expect(
      items.map((item) => [item.title, item.schedule?.start, item.timezone]),
    ).toEqual([
      [`Evening class ${stamp}`, '2026-10-31T00:00:00.000Z', 'America/Chicago'],
      [`Evening class ${stamp}`, '2026-11-01T00:00:00.000Z', 'America/Chicago'],
      [`Evening class ${stamp}`, '2026-11-02T00:00:00.000Z', 'America/Chicago'],
      [`Evening class ${stamp}`, '2026-11-03T00:00:00.000Z', 'America/Chicago'],
    ])
    expect(items[0]).toMatchObject({
      id: `${evening.id}@2026-10-31T00:00:00.000Z`,
      kind: { value: 'both' },
      location: `Guest House ${stamp}`,
    })
    expect(
      getOfferedViews(
        payload.config,
        getListableEntry(payload.config, 'activities')!,
      ),
    ).toEqual(expect.arrayContaining(['schedule', 'calendar']))

    // A day off, on the calendar of its place, is left out of the listing.
    await payload.update({
      collection: 'activities',
      data: { daysOff: [{ day: '2026-11-01T12:00:00.000Z' }] } as never,
      id: evening.id,
      overrideAccess: true,
    })
    const held = await getListingItems(
      payload,
      {
        collection: 'activities',
        filters: { activities: { location: [center.id] } },
        limit: 10,
        populateBy: 'collection',
        view: 'schedule',
        window: {
          from: '2026-10-30T17:00:00.000Z',
          until: '2026-11-02T17:00:00.000Z',
        },
      },
      { locale: 'en' },
    )
    expect(held.map((item) => item.schedule?.start)).toEqual([
      '2026-10-31T00:00:00.000Z',
      '2026-11-01T00:00:00.000Z',
      '2026-11-03T00:00:00.000Z',
    ])
  })

  it('refuses an activity whose last day is before its first', async () => {
    const hall = await payload.create({
      collection: 'locations',
      data: { name: `Day hall ${stamp}`, slug: `day-hall-${stamp}` } as never,
      overrideAccess: true,
    })
    const save = (firstDay: string, lastDay: string) =>
      payload
        .create({
          collection: 'activities',
          data: {
            location: hall.id,
            name: `Summer class ${stamp}`,
            repeats: { days: ['Monday'], every: 'week' },
            times: [{ firstDay, lastDay, start: '18:00' }],
          } as never,
          overrideAccess: true,
        })
        .then(
          () => 'saved',
          (error: { data?: { errors?: { message: string }[] } }) =>
            error.data?.errors?.[0]?.message,
        )
    expect(
      await save('2027-08-14T12:00:00.000Z', '2027-08-01T12:00:00.000Z'),
    ).toBe('The last day must not be before the first day.')
    // One day, picked in two time zones.
    expect(
      await save('2027-08-14T18:00:00.000Z', '2027-08-14T12:00:00.000Z'),
    ).toBe('saved')
  })

  it('leaves the activities of a location that is not active off the schedules', async () => {
    const closed = await payload.create({
      collection: 'locations',
      data: {
        active: false,
        name: `Old Hall ${stamp}`,
        slug: `old-hall-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'activities',
      data: {
        location: closed.id,
        name: `Old class ${stamp}`,
        repeats: { days: ['Monday'], every: 'week' },
        times: [{ start: '18:00' }],
      } as never,
      overrideAccess: true,
    })
    const items = await getListingItems(
      payload,
      {
        collection: 'activities',
        limit: 50,
        populateBy: 'collection',
        view: 'schedule',
        window: {
          from: '2026-11-01T12:00:00.000Z',
          until: '2026-11-09T12:00:00.000Z',
        },
      },
      { locale: 'en' },
    )
    expect(items.map((item) => item.title)).not.toContain(`Old class ${stamp}`)
  })
})

describe('the first locations', () => {
  it('makes one of two created at the same moment the main one', async () => {
    // As on a new site: no location is main yet.
    const before = await payload.find({
      collection: 'locations',
      limit: 0,
      overrideAccess: true,
      pagination: false,
      where: { main: { equals: true } },
    })
    await payload.db.updateMany({
      collection: 'locations',
      data: { main: false, mainKey: null },
      where: { main: { equals: true } },
    })
    try {
      const first = await createPayloadRequest({ payload })
      await initTransaction(first)
      const one = await payload.create({
        collection: 'locations',
        data: { name: `First ${stamp}`, slug: `first-${stamp}` } as never,
        overrideAccess: true,
        req: first,
      })
      const other = payload
        .create({
          collection: 'locations',
          data: { name: `Second ${stamp}`, slug: `second-${stamp}` } as never,
          overrideAccess: true,
        })
        .catch(() => null)
      await new Promise((resolve) => setTimeout(resolve, 300))
      await commitTransaction(first).catch(() => killTransaction(first))
      await other
      const mains = await payload.find({
        collection: 'locations',
        limit: 0,
        overrideAccess: true,
        pagination: false,
        where: { main: { equals: true } },
      })
      expect(mains.docs.map(({ id }) => id)).toEqual([one.id])
    } finally {
      await payload.db.updateMany({
        collection: 'locations',
        data: { main: false, mainKey: null },
        where: { main: { equals: true } },
      })
      for (const { id } of before.docs) {
        await payload.db.updateOne({
          collection: 'locations',
          data: { main: true, mainKey: 'main' },
          id,
        })
      }
    }
  })
})

describe('more rows than one read used to hold', () => {
  it('lists every active location, past 1000, for the footer and for static generation', async () => {
    const made: string[] = []
    for (let at = 0; at < 1001; at += 1) {
      const slug = `many-${at}-${stamp}`
      await payload.create({
        collection: 'locations',
        data: { name: `Many ${at} ${stamp}`, slug } as never,
        overrideAccess: true,
      })
      made.push(slug)
    }

    const listed = (await server.getLocations('en')).map(({ slug }) => slug)
    expect(made.filter((slug) => !listed.includes(slug))).toEqual([])
    const slugs = await server.getActiveLocationSlugs()
    expect(made.filter((slug) => !slugs.includes(slug))).toEqual([])
  }, 600_000)

  it('says how many documents name a location when it lists only some', async () => {
    const busy = await payload.create({
      collection: 'locations',
      data: { name: `Busy ${stamp}`, slug: `busy-${stamp}` } as never,
      overrideAccess: true,
    })
    for (let at = 0; at < 51; at += 1) {
      await payload.create({
        collection: 'posts',
        data: {
          _status: 'published',
          content: {
            root: {
              children: [
                {
                  children: [
                    { format: 0, text: 'News.', type: 'text', version: 1 },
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
          location: busy.id,
          slug: `busy-news-${at}-${stamp}`,
          title: `Busy news ${at} ${stamp}`,
        } as never,
        overrideAccess: true,
      })
    }

    // A draft names it too, and is not the visitor's to count.
    await payload.create({
      collection: 'posts',
      data: {
        _status: 'draft',
        location: busy.id,
        slug: `busy-draft-${stamp}`,
        title: `Busy draft ${stamp}`,
      } as never,
      draft: true,
      overrideAccess: true,
    })

    const [posts] = await server.getRelatedDocuments({ id: busy.id }, 'en')
    expect(posts!.collection).toBe('posts')
    expect(posts!.items).toHaveLength(50)
    expect(posts!.totalDocs).toBe(51)
  }, 120_000)
})
