import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type CollectionConfig, type Payload } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import config from '../../dev/standalone.config'
import { getLocationOptions } from '../../src/options'

/**
 * The plugin alone, without the content module: it
 * installs its collections and the relationship it was asked for, answers
 * writes by the site's permissions, and keeps nothing of a platform's.
 */

let payload: Payload
const stamp = Date.now().toString(36)

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('locationPlugin() alone', () => {
  it('boots with no platform registry on the config', () => {
    expect(
      (payload.config.custom as { pravaha?: unknown } | undefined)?.pravaha,
    ).toBeUndefined()
  })

  it('installs its two collections, the images from the app’s own upload collection', () => {
    expect(payload.collections.locations).toBeDefined()
    expect(payload.collections['legal-entities']).toBeDefined()
    const hero = payload.collections.locations!.config.fields.find(
      (field) => fieldAffectsData(field) && field.name === 'heroImage',
    )
    expect(hero && 'relationTo' in hero && hero.relationTo).toBe('pictures')
  })

  it('holds the options it was given, with defaults for the rest', () => {
    const options = getLocationOptions(payload)
    expect(options.pages).toBe('module')
    expect(options.collections).toEqual(['notes'])
    expect(options.slugMap.media).toBe('pictures')
    const asking = (user: unknown) => ({
      req: { payload, user: user as never },
    })
    expect(options.access.manageLocations(asking({ id: 1 }))).toBe(true)
    expect(options.access.manageLocations(asking(null))).toBe(false)
  })

  it('adds the location relationship to the collection the app named', () => {
    const notes = (
      payload.collections as Record<string, { config: CollectionConfig }>
    ).notes!.config
    expect(
      notes.fields.some(
        (field) => fieldAffectsData(field) && field.name === 'location',
      ),
    ).toBe(true)
  })

  it("takes an app's override of a collection it owns, keeping its own hooks", () => {
    const entities = payload.collections['legal-entities']!.config
    expect(entities.admin.group).toBe('Standalone')
    expect(
      entities.fields.some((f) => fieldAffectsData(f) && f.name === 'appField'),
    ).toBe(true)
    expect(entities.hooks.beforeDelete.length).toBeGreaterThan(0)
  })

  it('reads for everyone, refuses a visitor’s write, and lets any signed-in account write', async () => {
    const created = await payload.create({
      collection: 'locations',
      data: {
        name: `Standalone ${stamp}`,
        slug: `standalone-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const anonymous = await payload.find({
      collection: 'locations',
      overrideAccess: false,
      where: { id: { equals: created.id } },
    })
    expect(anonymous.totalDocs).toBe(1)
    // Left unnamed, the zone is the site's default.
    expect(created.timezone).toBe('America/New_York')
    await expect(
      payload.create({
        collection: 'locations',
        data: { name: 'Nobody', slug: `nobody-${stamp}` } as never,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    const access = payload.collections.locations!.config.access
    await expect(
      access.create({
        req: { payload, user: { id: 'someone' } } as never,
      } as never),
    ).resolves.toBe(true)
  })

  it("merges its panel strings into the app's translations, its own under the app's", () => {
    const en = (
      payload.config.i18n.translations as Record<
        string,
        { location?: Record<string, string> }
      >
    ).en
    expect(en?.location?.locationsDescription).toMatch(/operates from/i)
    const description = payload.collections.locations!.config.admin.description
    expect(typeof description).toBe('function')
    const t = (key: string) =>
      en?.location?.[key.replace('location:', '')] ?? key
    expect((description as (args: { t: unknown }) => string)({ t })).toMatch(
      /operates from/i,
    )
  })

  it('keeps exactly one main location without a platform to tell it so', async () => {
    const first = await payload.create({
      collection: 'locations',
      data: {
        main: true,
        name: `Main ${stamp}`,
        slug: `main-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const second = await payload.create({
      collection: 'locations',
      data: {
        main: true,
        name: `Other ${stamp}`,
        slug: `other-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const again = await payload.findByID({
      collection: 'locations',
      id: first.id,
      overrideAccess: true,
    })
    expect((again as { main?: boolean }).main).toBe(false)
    expect((second as { main?: boolean }).main).toBe(true)
  })
})
