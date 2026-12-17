import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import {
  buildConfig,
  createPayloadRequest,
  getPayload,
  type Payload,
} from 'payload'

import { profilePlugin } from '../../src'
import { mergeUsers } from '../../src/account/merge-users'

/**
 * A merge, or "reassign records", over a document with drafts leaves the
 * published page published with its published text, and the waiting draft
 * waiting with its own; both name the person who stays. `articles` stands
 * in for posts and publications: drafts on, `authors` a list of people.
 */

const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)
const stamp = Date.now().toString(36)

type Collection = 'articles' | 'letters' | 'notices'

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({
    config: buildConfig({
      collections: [
        {
          slug: 'articles',
          fields: [
            { name: 'title', type: 'text' },
            {
              name: 'authors',
              type: 'relationship',
              relationTo: 'users',
              hasMany: true,
            },
          ],
          versions: { drafts: { autosave: true } },
        },
        {
          slug: 'notices',
          fields: [
            { name: 'title', type: 'text' },
            { name: 'owner', type: 'relationship', relationTo: 'users' },
          ],
          versions: { drafts: true },
        },
        {
          slug: 'letters',
          fields: [
            { name: 'title', type: 'text' },
            {
              name: 'byline',
              type: 'group',
              fields: [
                { name: 'person', type: 'relationship', relationTo: 'users' },
                { name: 'note', type: 'text', localized: true },
              ],
            },
          ],
          versions: { drafts: true },
        },
      ],
      db: postgresAdapter({
        idType: 'uuidv7',
        pool: {
          connectionString:
            process.env.PRAVAHA_PROFILE_DATABASE_URL ||
            'postgresql://localhost:5432/pravaha_profile',
        },
        push: true,
        schemaName: 'merge_drafts',
      }),
      localization: { defaultLocale: 'en', locales: ['en', 'es'] },
      plugins: [
        profilePlugin({
          access: {
            manageCredentials: signedIn,
            updateUsers: signedIn,
            eraseUsers: signedIn,
            writeUserRecords: signedIn,
            manageUserRecords: signedIn,
            memorializeUsers: signedIn,
            mergeUsers: signedIn,
            readUsers: signedIn,
            reassignUserRecords: signedIn,
          },
        }),
      ],
      secret: 'pravaha-profile-merge-drafts',
      telemetry: false,
      typescript: { autoGenerate: false },
    }),
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const createUser = (name: string) =>
  payload.create({
    collection: 'users',
    data: {
      email: `${name}-${stamp}@pravaha-int.org`,
      emailVerified: true,
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })

/** A published document, then a newer draft of it. */
const publishedWithDraft = async (
  collection: Collection,
  data: Record<string, unknown>,
  draft: Record<string, unknown> = { title: 'Unpublished draft text' },
) => {
  const doc = (await payload.create({
    collection: collection as never,
    data: { ...data, title: 'Published text', _status: 'published' } as never,
    overrideAccess: true,
  })) as unknown as { id: string }
  await payload.update({
    collection: collection as never,
    id: doc.id,
    data: draft as never,
    draft: true,
    overrideAccess: true,
  })
  return doc.id
}

/** The live row as the public site reads it, or the newest draft. */
const readRow = (collection: Collection, id: string, draft: boolean) =>
  payload.findByID({
    collection: collection as never,
    depth: 0,
    draft,
    id,
    locale: 'all',
    overrideAccess: true,
  }) as unknown as Promise<Record<string, unknown>>

const merge = async (loser: { id: unknown }, survivor: { id: unknown }) =>
  mergeUsers({
    loserId: String(loser.id),
    payload,
    req: await createPayloadRequest({ payload }),
    survivorId: String(survivor.id),
  })

describe('a merge over a document with a waiting draft', () => {
  it('keeps a published article published and its draft waiting, both naming the survivor', async () => {
    const survivor = await createUser('survivor')
    const loser = await createUser('loser')
    const id = await publishedWithDraft('articles', { authors: [loser.id] })

    await merge(loser, survivor)

    const live = await readRow('articles', id, false)
    expect({
      _status: live._status,
      authors: (live.authors as unknown[]).map(String),
      title: live.title,
    }).toEqual({
      _status: 'published',
      authors: [String(survivor.id)],
      title: 'Published text',
    })
    const draft = await readRow('articles', id, true)
    expect({
      authors: (draft.authors as unknown[]).map(String),
      title: draft.title,
    }).toEqual({
      authors: [String(survivor.id)],
      title: 'Unpublished draft text',
    })
  })

  it('keeps a document with a single link published, and its draft the newest', async () => {
    const survivor = await createUser('single-survivor')
    const loser = await createUser('single-loser')
    const id = await publishedWithDraft('notices', { owner: loser.id })

    await merge(loser, survivor)

    const live = await readRow('notices', id, false)
    expect({
      _status: live._status,
      owner: String(live.owner),
      title: live.title,
    }).toEqual({
      _status: 'published',
      owner: String(survivor.id),
      title: 'Published text',
    })
    const draft = await readRow('notices', id, true)
    expect({ owner: String(draft.owner), title: draft.title }).toEqual({
      owner: String(survivor.id),
      title: 'Unpublished draft text',
    })
  })

  it('keeps every language of a field beside the person in a group', async () => {
    const survivor = await createUser('group-survivor')
    const loser = await createUser('group-loser')
    const id = await publishedWithDraft('letters', {
      byline: { note: 'Published note', person: loser.id },
    })
    await payload.update({
      collection: 'letters' as never,
      data: {
        byline: { note: 'Nota publicada' },
        _status: 'published',
      } as never,
      id,
      locale: 'es',
      overrideAccess: true,
    })
    await payload.update({
      collection: 'letters' as never,
      data: { byline: { note: 'Draft note' } } as never,
      draft: true,
      id,
      overrideAccess: true,
    })
    const before = await readRow('letters', id, false)
    expect(before._status).toEqual({ en: 'published', es: 'published' })

    await merge(loser, survivor)

    const live = await readRow('letters', id, false)
    expect(live._status).toEqual({ en: 'published', es: 'published' })
    expect(live.byline).toMatchObject({
      note: { en: 'Published note', es: 'Nota publicada' },
      person: survivor.id,
    })
    const draft = await readRow('letters', id, true)
    expect(draft.byline).toMatchObject({
      note: { en: 'Draft note', es: 'Nota publicada' },
      person: survivor.id,
    })
  })
})

describe('"reassign records" over a document with a waiting draft', () => {
  it('keeps a published article published and its draft waiting', async () => {
    const from = await createUser('from')
    const to = await createUser('to')
    const id = await publishedWithDraft('articles', { authors: [from.id] })

    const req = await createPayloadRequest({ payload })
    Object.assign(req, {
      data: { reason: 'one person, two profiles', toUserId: String(to.id) },
      routeParams: { id: String(from.id) },
      user: { ...to, collection: 'users' },
    })
    const endpoint = (payload.collections.users!.config.endpoints || []).find(
      (candidate) => candidate.path === '/:id/reassign-records',
    )!
    const answer = (await endpoint.handler(req)) as Response
    expect(answer.status).toBe(200)

    const live = await readRow('articles', id, false)
    expect({ _status: live._status, title: live.title }).toEqual({
      _status: 'published',
      title: 'Published text',
    })
    const draft = await readRow('articles', id, true)
    expect({
      authors: (draft.authors as unknown[]).map(String),
      title: draft.title,
    }).toEqual({ authors: [String(to.id)], title: 'Unpublished draft text' })
  })
})
