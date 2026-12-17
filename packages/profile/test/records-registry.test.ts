import { describe, expect, it, vi } from 'vitest'

import { flattenAllFields, type Field, type Payload } from 'payload'

import { getHeldRecordFields, countProfileRecords } from '../src/account'
import {
  hasAnyProfileRecords,
  reassignRecords,
  getUserRecordFields,
} from '../src/account/records-registry'

/**
 * Two questions are asked of the relationships that point at a profile, and
 * they have different answers. "What moves with this person" is all of them.
 * "What does this person hold" leaves out what the platform and staff keep
 * about them, because closing an account writes to its own journal: a scan
 * that counted the journal found that every closed account held something,
 * and no closed account's secondary address was ever released.
 */

const toUsers = (name: string, custom?: Record<string, unknown>) => ({
  name,
  type: 'relationship',
  relationTo: 'users',
  ...(custom ? { custom } : {}),
})

/** A collection as the sanitized config holds it, its fields flattened as Payload does. */
const collection = <T extends { fields: unknown[] }>(config: T) => ({
  ...config,
  flattenedFields: flattenAllFields({ fields: config.fields as Field[] }),
})

const makePayload = (rows: Record<string, number>) => {
  const count = vi.fn(({ collection }: { collection: string }) =>
    Promise.resolve({ totalDocs: rows[collection] ?? 0 }),
  )

  const payload = {
    // A Payload instance is told from a config by having both.
    collections: {},
    config: {
      collections: [
        { slug: 'user-journal', fields: [toUsers('user')] },
        {
          slug: 'user-notes',
          fields: [
            toUsers('user'),
            toUsers('author', { excludeFromRecordsRegistry: true }),
          ],
        },
        { slug: 'twoFactors', fields: [toUsers('user')] },
        { slug: 'user-documents', fields: [toUsers('owner')] },
        { slug: 'memberships', fields: [toUsers('member')] },
        // Payload's authorship stamps: polymorphic, and who wrote the page.
        {
          slug: 'pages',
          authorship: { createdBy: true, updatedBy: true },
          fields: [
            { ...toUsers('createdBy'), relationTo: ['users'] },
            { ...toUsers('updatedBy'), relationTo: ['users'] },
          ],
        },
        // A field of the stamp's name where authorship is off is the
        // collection's own.
        {
          slug: 'tasks',
          authorship: { createdBy: false, updatedBy: false },
          fields: [toUsers('createdBy')],
        },
        { slug: 'payload-preferences', fields: [toUsers('user')] },
      ].map(collection),
    },
    count,
  } as unknown as Payload

  return { count, payload }
}

const keys = (fields: { collection: string; field: string }[]) =>
  fields.map(({ collection, field }) => `${collection}.${field}`)

describe('the records registry', () => {
  it('moves everything that points at a person, the incidental rows included', () => {
    const { payload } = makePayload({})

    expect(keys(getUserRecordFields(payload))).toEqual([
      'user-journal.user',
      'user-notes.user',
      'twoFactors.user',
      'user-documents.owner',
      'memberships.member',
      'tasks.createdBy',
    ])
  })

  it("carries a module's own export reader where the field names one", () => {
    const exportWith = () => Promise.resolve([])
    const payload = {
      collections: {},
      config: {
        collections: [
          {
            slug: 'bookings',
            fields: [
              toUsers('customer'),
              {
                name: 'party',
                type: 'array',
                fields: [toUsers('account', { exportWith })],
              },
            ],
          },
        ].map(collection),
      },
    } as unknown as Payload

    expect(getUserRecordFields(payload)).toEqual([
      { collection: 'bookings', field: 'customer' },
      { collection: 'bookings', exportWith, field: 'party.account' },
    ])
  })

  it('leaves out the authorship stamps, which say who wrote a document', () => {
    const { payload } = makePayload({})

    expect(keys(getUserRecordFields(payload))).not.toContain('pages.createdBy')
    expect(keys(getUserRecordFields(payload))).not.toContain('pages.updatedBy')
  })

  it('counts as held what is not named incidental, a collection profile has never heard of included', () => {
    const { payload } = makePayload({})

    expect(keys(getHeldRecordFields(payload))).toEqual([
      'user-documents.owner',
      'memberships.member',
      'tasks.createdBy',
    ])
  })

  it('finds nothing to lose on a profile with only its own journal, notes and sign-in factor', async () => {
    const { count, payload } = makePayload({
      twoFactors: 1,
      'user-journal': 2,
      'user-notes': 1,
    })

    expect(await hasAnyProfileRecords(payload, 7)).toBe(false)
    expect(await countProfileRecords(payload, 7)).toEqual([])
    // It does not ask after them at all.
    expect(count.mock.calls.map(([query]) => query.collection).sort()).toEqual([
      'memberships',
      'memberships',
      'tasks',
      'tasks',
      'user-documents',
      'user-documents',
    ])
  })

  it('refuses a relationship that may point at a person among other collections', () => {
    const payload = {
      collections: {},
      config: {
        collections: [
          {
            slug: 'notes',
            fields: [{ ...toUsers('about'), relationTo: ['users', 'pages'] }],
          },
        ].map(collection),
      },
    } as unknown as Payload

    expect(() => getUserRecordFields(payload)).toThrow(/notes\.about/)
  })

  it('finds what a person holds, with the words its module registered', async () => {
    const { payload } = makePayload({
      memberships: 1,
      'user-documents': 3,
      'user-journal': 2,
    })

    expect(await hasAnyProfileRecords(payload, 7)).toBe(true)
    expect(await countProfileRecords(payload, 7)).toEqual([
      {
        collection: 'user-documents',
        count: 3,
        field: 'owner',
        label: 'profile.records.documents',
      },
      { collection: 'memberships', count: 1, field: 'member' },
    ])
  })
})

describe('a relationship to a person inside a group, an array, a tab or a block', () => {
  const nested = {
    collections: {},
    config: {
      collections: [
        {
          slug: 'bookings',
          fields: [
            {
              name: 'payment',
              type: 'group',
              fields: [
                {
                  name: 'entries',
                  type: 'array',
                  fields: [
                    toUsers('payer'),
                    toUsers('enteredBy', { excludeFromRecordsRegistry: true }),
                  ],
                },
              ],
            },
            {
              type: 'tabs',
              tabs: [
                { label: 'Unnamed', fields: [toUsers('host')] },
                { name: 'party', fields: [toUsers('guest')] },
              ],
            },
            {
              name: 'layout',
              type: 'blocks',
              blocks: [{ slug: 'thanks', fields: [toUsers('to')] }],
            },
          ],
        },
      ].map(collection),
    },
  } as unknown as Payload

  it('is found by its path, and its marker is read where it is', () => {
    expect(keys(getUserRecordFields(nested))).toEqual([
      'bookings.payment.entries.payer',
      'bookings.host',
      'bookings.party.guest',
      'bookings.layout.to',
    ])
  })

  it('is moved document by document, every row of the array that named the person', async () => {
    const doc = {
      id: 1,
      payment: {
        entries: [
          { enteredBy: 7, payer: 7 },
          { enteredBy: 7, payer: 8 },
        ],
      },
    }
    const find = vi.fn(() => Promise.resolve({ docs: [doc] }))
    const update = vi.fn(() => Promise.resolve({}))
    const payload = { collections: {}, find, update } as unknown as Payload

    expect(
      await reassignRecords(
        payload,
        { collection: 'bookings', field: 'payment.entries.payer' },
        7,
        9,
      ),
    ).toBe(1)
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { 'payment.entries.payer': { equals: 7 } },
      }),
    )
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          payment: {
            entries: [
              { enteredBy: 7, payer: 9 },
              { enteredBy: 7, payer: 8 },
            ],
          },
        },
        id: 1,
      }),
    )
  })
})

describe('a relationship that holds several people', () => {
  it('keeps everyone beside the person it moves', async () => {
    const doc = { authors: [7, 8], id: 2 }
    const find = vi.fn(() => Promise.resolve({ docs: [doc] }))
    const update = vi.fn(() => Promise.resolve({}))
    const payload = { collections: {}, find, update } as unknown as Payload

    expect(
      await reassignRecords(
        payload,
        { collection: 'posts', field: 'authors', hasMany: true },
        7,
        9,
      ),
    ).toBe(1)
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { authors: [9, 8] }, id: 2 }),
    )
  })

  it('holds the survivor once where it held both people', async () => {
    const doc = { authors: [7, 9], id: 3 }
    const find = vi.fn(() => Promise.resolve({ docs: [doc] }))
    const update = vi.fn(() => Promise.resolve({}))
    const payload = { collections: {}, find, update } as unknown as Payload

    await reassignRecords(
      payload,
      { collection: 'posts', field: 'authors', hasMany: true },
      7,
      9,
    )
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { authors: [9] }, id: 3 }),
    )
  })
})
