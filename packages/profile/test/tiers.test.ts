import { describe, expect, it, vi } from 'vitest'

import type { CollectionConfig, Config, Field } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { GENDER_OPTIONS } from '@pravahaone/payload-fields/gender'

import { journalTiers, tiersField } from '../src/fields/tiers'
import {
  checkedTiers,
  mostSpecificTiers,
  tierLabelIn,
  withAncestors,
} from '../src/lib/tiers'
import { resolveProfileOptions } from '../src/options'
import { usersExtension } from '../src/users/extend'
import { payloadWith, testPermissions } from './options'

const TIERS = [
  { label: 'Member', value: 'member' },
  { label: 'Volunteer', value: 'volunteer' },
  { label: 'Coordinator', parent: 'volunteer', value: 'coordinator' },
  { label: 'Lead', parent: 'coordinator', value: 'lead' },
]

describe('the tiers an app declares', () => {
  it('are none unless said', () => {
    expect(resolveProfileOptions().tiers).toEqual([])
  })

  it('refuse a code that is not one, one declared twice, and an empty label', () => {
    expect(() => checkedTiers([{ label: 'X', value: 'Core' }])).toThrow(
      /"Core"/,
    )
    expect(() =>
      checkedTiers([
        { label: 'A', value: 'member' },
        { label: 'B', value: 'member' },
      ]),
    ).toThrow(/declared twice/)
    expect(() => checkedTiers([{ label: ' ', value: 'member' }])).toThrow(
      /label/,
    )
    expect(() =>
      checkedTiers([{ label: { en: '' }, value: 'member' }]),
    ).toThrow(/label/)
  })

  it('refuse a parent that is not declared, and parents that come back on themselves', () => {
    expect(() =>
      resolveProfileOptions({
        tiers: [{ label: 'C', parent: 'volunteer', value: 'coordinator' }],
      }),
    ).toThrow(/"volunteer", is not a declared tier/)
    expect(() =>
      checkedTiers([
        { label: 'A', parent: 'b', value: 'a' },
        { label: 'B', parent: 'a', value: 'b' },
      ]),
    ).toThrow(/come back/)
    expect(() =>
      checkedTiers([{ label: 'A', parent: 'a', value: 'a' }]),
    ).toThrow(/come back/)
  })

  it('close a held list upward, in declared order', () => {
    expect(withAncestors(['lead'], TIERS)).toEqual([
      'volunteer',
      'coordinator',
      'lead',
    ])
    expect(withAncestors(['member', 'coordinator'], TIERS)).toEqual([
      'member',
      'volunteer',
      'coordinator',
    ])
    expect(withAncestors([], TIERS)).toEqual([])
  })

  it('show a person the most specific of what they hold', () => {
    expect(
      mostSpecificTiers(['volunteer', 'coordinator', 'member'], TIERS),
    ).toEqual(['Member', 'Coordinator'])
    expect(mostSpecificTiers(['volunteer'], TIERS)).toEqual(['Volunteer'])
    expect(mostSpecificTiers(['retired'], TIERS)).toEqual(['retired'])
  })

  it('read a label in the page’s language, falling back to English', () => {
    expect(tierLabelIn('Member', 'fr')).toBe('Member')
    expect(tierLabelIn({ en: 'Member', fr: 'Membre' }, 'fr')).toBe('Membre')
    expect(tierLabelIn({ en: 'Member', fr: 'Membre' }, 'hi')).toBe('Member')
  })
})

const extend = (tiers: typeof TIERS | [] = []) =>
  usersExtension({
    contact: { defaultCountry: 'US', google: {} },
    currentTermsVersion: () => undefined,
    genders: GENDER_OPTIONS,
    honorifics: [],
    locales: ['en'],
    tiers,
  } as never)({
    collections: [{ auth: true, fields: [], slug: 'users' }],
  } as unknown as Config) as Config

const tiersOf = (config: Config) =>
  (config.collections![0] as CollectionConfig).fields.find(
    (field) => fieldAffectsData(field) && field.name === 'tiers',
  )

describe('the users collection’s tiers', () => {
  it('are no field at all where the app lists none', async () => {
    const config = await extend()
    expect(tiersOf(config)).toBeUndefined()
    expect(
      (config.collections![0] as CollectionConfig).hooks?.afterChange,
    ).not.toContain(journalTiers)
  })

  it('are a select of several, written by whoever edits people and never by the person', async () => {
    const config = await extend(TIERS)
    const field = tiersOf(config) as Extract<Field, { type: 'select' }>
    expect(field).toMatchObject({ hasMany: true, type: 'select' })
    expect(field.options).toEqual(
      TIERS.map(({ label, value }) => ({ label, value })),
    )
    // Reading is the collection's rule, the person's and whoever reads people.
    expect(field.access?.read).toBeUndefined()
    const asking = (may: 'all' | readonly string[]) => ({
      req: { payload: payloadWith({ access: testPermissions }), user: { may } },
    })
    expect(field.access?.update?.(asking(['updateUsers']) as never)).toBe(true)
    expect(field.access?.create?.(asking(['updateUsers']) as never)).toBe(true)
    expect(field.access?.update?.(asking([]) as never)).toBe(false)
    expect(field.access?.update?.(asking(['readUsers']) as never)).toBe(false)
    expect(
      (config.collections![0] as CollectionConfig).hooks?.afterChange,
    ).toContain(journalTiers)
  })

  it('are stored with every tier each one implies', () => {
    const [close] = (tiersField(TIERS) as Extract<Field, { type: 'select' }>)
      .hooks!.beforeChange!
    expect(close!({ value: ['lead', 'member'] } as never)).toEqual([
      'member',
      'volunteer',
      'coordinator',
      'lead',
    ])
    expect(close!({ value: undefined } as never)).toBeUndefined()
  })
})

describe('journalTiers', () => {
  const run = (args: {
    data?: Record<string, unknown>
    doc: Record<string, unknown>
    previousDoc?: Record<string, unknown>
    stored?: string[]
  }) => {
    const create = vi.fn()
    const findByID = vi.fn(async () => ({ tiers: args.stored }))
    return {
      create,
      findByID,
      done: journalTiers({
        data: args.data ?? {},
        doc: { id: 'u1', ...args.doc },
        previousDoc: args.previousDoc ?? {},
        req: { payload: { create, findByID } },
      } as never),
    }
  }

  it('writes what is stored now and what was, when they differ', async () => {
    const { create, done } = run({
      doc: { tiers: ['volunteer', 'coordinator'] },
      previousDoc: { tiers: ['volunteer'] },
    })
    await done
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'user-journal',
        data: {
          detail: 'Tiers now volunteer, coordinator (were volunteer).',
          event: 'tiers-changed',
          user: 'u1',
        },
      }),
    )
  })

  it('writes nothing when the tiers are the same, in any order', async () => {
    const { create, done } = run({
      doc: { tiers: ['coordinator', 'volunteer'] },
      previousDoc: { tiers: ['volunteer', 'coordinator'] },
    })
    await done
    expect(create).not.toHaveBeenCalled()
  })

  it('reads the stored tiers back where the writer may not read them', async () => {
    const { create, done, findByID } = run({
      data: { tiers: ['member'] },
      doc: {},
      stored: ['member'],
    })
    await done
    expect(findByID).toHaveBeenCalled()
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          detail: 'Tiers now member (were none).',
        }),
      }),
    )
  })

  it('leaves an erasure to the erasure’s own entry', async () => {
    const { create, done } = run({
      data: { erasedAt: '2026-12-09T00:00:00.000Z', tiers: [] },
      doc: { tiers: [] },
      previousDoc: { tiers: ['member'] },
    })
    await done
    expect(create).not.toHaveBeenCalled()
  })
})
