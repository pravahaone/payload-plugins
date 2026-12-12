import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type CollectionSlug, type Payload } from 'payload'

import config from '../../dev/payload.config'

/**
 * Payload's authorship stamps name staff accounts: read by whoever may
 * change the document, never by a visitor or a member.
 */

let payload: Payload
const stamp = Date.now().toString(36)

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const STAMPS = ['createdBy', 'updatedBy']

describe('who reads the authorship stamps', () => {
  it('keeps them from a visitor and a member on every collection and global the plugin builds', async () => {
    const editor = await payload.create({
      collection: 'users',
      data: {
        email: `stamps-editor-${stamp}@example.test`,
        grants: [{ role: 'superuser' }],
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `stamps-member-${stamp}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const as = {
      overrideAccess: true,
      user: { ...editor, collection: 'users' } as never,
    }
    const made: [CollectionSlug, number | string][] = []
    const make = async (collection: string, data: Record<string, unknown>) => {
      const doc = await payload.create({
        collection: collection as CollectionSlug,
        data: data as never,
        ...as,
      })
      made.push([collection as CollectionSlug, doc.id])
    }
    await make('tags', { slug: `stamped-${stamp}`, title: `Stamped ${stamp}` })
    await make('posts', {
      _status: 'published',
      content: {
        root: {
          children: [
            {
              children: [
                { format: 0, text: 'Hello', type: 'text', version: 1 },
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
      slug: `stamped-${stamp}`,
      title: 'Stamped post',
    })
    await make('pages', {
      _status: 'published',
      hero: { type: 'none' },
      layout: [{ blockType: 'content', columns: [] }],
      slug: `stamped-${stamp}`,
      title: 'Stamped page',
    })
    await make('biographies', {
      _status: 'published',
      name: 'Stamped person',
      slug: `stamped-${stamp}`,
    })
    await payload.updateGlobal({
      slug: 'footer',
      data: {} as never,
      ...as,
    })

    for (const user of [null, { ...member, collection: 'users' }]) {
      for (const [collection, id] of made) {
        const found = await payload.find({
          collection,
          depth: 0,
          overrideAccess: false,
          user: user as never,
          where: { id: { equals: id } },
        })
        expect(found.totalDocs, collection).toBe(1)
        for (const name of STAMPS) {
          expect(found.docs[0], `${collection}.${name}`).not.toHaveProperty(
            name,
          )
        }
      }
      for (const slug of ['header', 'footer'] as const) {
        const global = await payload.findGlobal({
          slug,
          depth: 0,
          overrideAccess: false,
          user: user as never,
        })
        for (const name of STAMPS) {
          expect(global, `${slug}.${name}`).not.toHaveProperty(name)
        }
      }
    }

    const [collection, id] = made[1]!
    const staff = await payload.findByID({
      collection,
      depth: 0,
      id,
      overrideAccess: false,
      user: { ...editor, collection: 'users' } as never,
    })
    expect(staff).toHaveProperty('createdBy')
  })
})
