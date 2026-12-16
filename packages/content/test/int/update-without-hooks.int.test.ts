import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import {
  buildConfig,
  createPayloadRequest,
  getPayload,
  type CollectionSlug,
  type Payload,
  type PayloadRequest,
} from 'payload'

import { updateWithoutHooks } from '../../src/lib/update-without-hooks'

/**
 * Against a real database: a field written without hooks reaches the stored
 * row and the latest version, in a collection that keeps versions with or
 * without drafts, and leaves a pending draft pending. A config of its own,
 * under its own Postgres schema, since neither shape is in the module.
 */

const NOTES = 'quiet-notes' as CollectionSlug
const DRAFTED = 'quiet-drafted' as CollectionSlug

const fields = [
  { name: 'title', type: 'text' as const },
  { name: 'note', type: 'text' as const },
]

let payload: Payload
let req: PayloadRequest

beforeAll(async () => {
  payload = await getPayload({
    config: buildConfig({
      collections: [
        { slug: NOTES, fields, versions: true },
        { slug: DRAFTED, fields, versions: { drafts: true } },
      ],
      db: postgresAdapter({
        pool: {
          connectionString:
            process.env.PRAVAHA_CONTENT_DATABASE_URL ||
            'postgresql://localhost:5432/pravaha_content',
        },
        push: true,
        schemaName: 'quiet',
      }),
      secret: process.env.PAYLOAD_SECRET || 'pravaha-content-quiet',
      telemetry: false,
      typescript: { autoGenerate: false },
    }),
    key: 'write-quietly',
  })
  req = await createPayloadRequest({ payload })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const latestVersion = async (collection: CollectionSlug, id: number | string) =>
  (
    await payload.db.findVersions({
      collection,
      limit: 1,
      pagination: false,
      sort: '-updatedAt',
      where: { parent: { equals: id } },
    })
  ).docs[0]?.version as { note?: string; title?: string } | undefined

const versionCount = async (collection: CollectionSlug, id: number | string) =>
  (
    await payload.db.findVersions({
      collection,
      limit: 0,
      where: { parent: { equals: id } },
    })
  ).totalDocs

describe('updateWithoutHooks', () => {
  it('keeps a fresh value in the latest version of a collection with versions and no drafts', async () => {
    const doc = await payload.create({
      collection: NOTES,
      data: { note: 'old', title: 'Notes' } as never,
      overrideAccess: true,
    })
    const before = await versionCount(NOTES, doc.id)

    await updateWithoutHooks({
      collection: NOTES,
      data: { note: 'fresh' },
      id: doc.id,
      req,
    })

    const row = (await payload.db.findOne({
      collection: NOTES,
      where: { id: { equals: doc.id } },
    })) as { note?: string } | null
    expect(row?.note).toBe('fresh')
    expect((await latestVersion(NOTES, doc.id))?.note).toBe('fresh')
    expect(await versionCount(NOTES, doc.id)).toBe(before)
  })

  it('writes the pending draft as well, and leaves it pending', async () => {
    const doc = await payload.create({
      collection: DRAFTED,
      data: { _status: 'published', note: 'old', title: 'Published' } as never,
      overrideAccess: true,
    })
    await payload.update({
      collection: DRAFTED,
      data: { title: 'Draft' } as never,
      draft: true,
      id: doc.id,
      overrideAccess: true,
    })
    const before = await versionCount(DRAFTED, doc.id)

    await updateWithoutHooks({
      collection: DRAFTED,
      data: { note: 'fresh' },
      id: doc.id,
      req,
    })

    const published = (await payload.findByID({
      collection: DRAFTED,
      depth: 0,
      id: doc.id,
      overrideAccess: true,
    })) as { note?: string; title?: string }
    expect(published).toMatchObject({ note: 'fresh', title: 'Published' })
    expect(await latestVersion(DRAFTED, doc.id)).toMatchObject({
      note: 'fresh',
      title: 'Draft',
    })
    expect(await versionCount(DRAFTED, doc.id)).toBe(before)
  })
})
