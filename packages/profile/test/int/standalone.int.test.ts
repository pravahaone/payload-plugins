import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { configToJSONSchema, getPayload, type Payload } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { buildSiteEmailContext } from '@pravahaone/payload-messaging/server'

import config from '../../dev/standalone.config'
import {
  getHeldRecordFields,
  countProfileRecords,
} from '../../src/account/records-registry'
import { getProfileOptions } from '../../src/options'

/**
 * The plugin in a site that is not Pravaha: it
 * installs its collections, the users extension and its endpoints, and
 * registers nothing with a platform that is not there.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('profilePlugin() without pravaha()', () => {
  it('boots with no Pravaha registry on the config', () => {
    expect(
      (payload.config.custom as { pravaha?: unknown } | undefined)?.pravaha,
    ).toBeUndefined()
  })

  it('brings a users collection and extends it', () => {
    const users = payload.collections.users!.config
    const names = users.fields
      .map((field) => (fieldAffectsData(field) ? field.name : ''))
      .filter(Boolean)
    expect(names).toEqual(expect.arrayContaining(['name', 'emails', 'phones']))
    expect(users.auth.disableLocalStrategy).toBeTruthy()
    expect(users.versions).toBeFalsy()
  })

  it('installs its own collections and the auth ones', () => {
    for (const slug of [
      'pending-email-links',
      'user-documents',
      'user-journal',
      'user-merge-requests',
      'user-notes',
      'sessions',
      'accounts',
    ] as const) {
      expect(payload.collections[slug], slug).toBeDefined()
    }
  })

  it('holds the options it was given on the config, with defaults for the rest', () => {
    const options = getProfileOptions(payload)
    expect(
      (payload.config.custom as Record<string, unknown>)['pravaha.profile'],
    ).toBe(options)
    expect(options.recovery.windowDays).toBe(7)
    expect(options.site.defaultCountry).toBe('US')
    expect(options.crypto.encryptionKeys).toEqual([])
  })

  it("takes an app's override of a collection it owns, keeping its own fields", () => {
    const notes = payload.collections['user-notes']!.config
    expect(notes.admin.group).toBe('Standalone')
    expect(
      notes.fields.some((f) => fieldAffectsData(f) && f.name === 'appField'),
    ).toBe(true)
    expect(
      notes.fields.some((f) => fieldAffectsData(f) && f.name === 'user'),
    ).toBe(true)
    // The author, Payload's stamp through its builder, keeps the hooks that
    // set it beside the site's own.
    const author = notes.fields.find(
      (f) => fieldAffectsData(f) && f.name === 'createdBy',
    ) as { hooks?: { beforeChange?: unknown[] } } | undefined
    expect(author?.hooks?.beforeChange?.length).toBeGreaterThan(0)
    expect(notes.hooks.beforeChange).toHaveLength(1)
  })

  it("merges its panel strings into the app's translations, its own under the app's", () => {
    const en = (
      payload.config.i18n.translations as Record<
        string,
        { profile?: Record<string, string> }
      >
    ).en
    expect(en?.profile?.journalDescription).toMatch(/append-only/i)
    const journal = payload.collections['user-journal']!.config
    const description = journal.admin.description
    expect(typeof description).toBe('function')
    const t = (key: string) => en?.profile?.[key.replace('profile:', '')] ?? key
    expect((description as (args: { t: unknown }) => string)({ t })).toMatch(
      /append-only/i,
    )
  })

  it('leaves the generated types as Payload writes them', () => {
    // The generator's own `t`: a namespaced key walked on `:` through the
    // config's merged translations, as `initI18n` builds it.
    const en = (payload.config.i18n.translations as Record<string, unknown>)
      .en as Record<string, unknown>
    const t = (key: string): string =>
      (key
        .split(':')
        .reduce<unknown>(
          (acc, part) => (acc as Record<string, unknown> | undefined)?.[part],
          en,
        ) as string | undefined) ?? key
    const { jsonSchema } = configToJSONSchema(payload.config, 'text', {
      language: 'en',
      t,
    } as never)
    const defs = jsonSchema.$defs as Record<
      string,
      {
        description?: string
        properties?: Record<string, { description?: string }>
      }
    >
    // A translated description is a function, which Payload leaves out;
    // only `pravaha()` writes it back.
    expect(defs['user-journal']?.description).toBeUndefined()
    expect(
      defs['users']?.properties?.emailVerified?.description,
    ).toBeUndefined()
    expect(defs['users']?.properties?.emails).toBeDefined()
  })

  it('answers by the app’s permissions', () => {
    const { updateUsers } = getProfileOptions(payload).access
    const asking = (user: unknown) => ({
      req: { payload, user: user as never },
    })
    expect(updateUsers(asking({ id: 1 }))).toBe(true)
    expect(updateUsers(asking(null))).toBe(false)
  })

  it('renders its mail with messaging’s plain context: the site URL, the default theme', async () => {
    const context = await buildSiteEmailContext(payload, 'en')
    expect(context.site).toEqual({
      locale: 'en',
      name: 'localhost:3000',
      url: 'http://localhost:3000',
    })
    expect(context.theme.colors).toBeDefined()
  })

  it('scans the records a person holds, leaving out what the account keeps about them', async () => {
    const held = getHeldRecordFields(payload)
    expect(held).toContainEqual({
      collection: 'user-documents',
      field: 'owner',
    })
    expect(held).not.toContainEqual({ collection: 'user-notes', field: 'user' })
    const user = await payload.create({
      collection: 'users',
      data: {
        email: `standalone-records-${Date.now()}@example.org`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    await expect(countProfileRecords(payload, user.id)).resolves.toEqual([])
  })

  it('composes a display name from the name parts on save', async () => {
    const user = await payload.create({
      collection: 'users',
      data: {
        email: `standalone-${Date.now()}@example.org`,
        password: 'int-test-password-1',
        givenName: 'Ada',
        familyName: 'Lovelace',
      } as never,
      overrideAccess: true,
    })
    expect((user as { name?: string }).name).toBe('Ada Lovelace')
  })
})
