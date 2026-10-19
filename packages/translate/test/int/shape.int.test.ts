import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  createPayloadRequest,
  getLocalI18n,
  getPayload,
  type Payload,
} from 'payload'

import config from '../../dev/payload.config'
import { translateOptions } from '../../src/options'
import { refreshTranslationEndpoint } from '../../src/refresh'

/**
 * The plugin on its own development site: the site's list and vendor held
 * on the config, its strings, and a collection with drafts translated on
 * publish and not before, and anew at an editor's ask.
 */

let payload: Payload
const stamp = Date.now().toString(36)

const runAllJobs = async () => {
  for (let round = 0; round < 5; round += 1) {
    const { noJobsRemaining } = await payload.jobs.run({
      allQueues: true,
      overrideAccess: true,
    })
    if (noJobsRemaining) return
  }
}

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('translatePlugin() on an app with drafts', () => {
  it('holds the app’s list and the vendor', () => {
    const options = translateOptions(payload)
    expect(options.collections.notes?.requiresPublished).toBe(true)
    expect(options.provider?.name).toBe('fake')
  })

  it('words the two stamps from its namespace', async () => {
    const i18n = await getLocalI18n({ config: payload.config, language: 'en' })
    const t = i18n.t as (key: string) => string
    expect(t('translate:sourceUpdatedAtDescription')).toMatch(/default locale/)
    expect(t('translate:localeSyncedAtDescription')).toMatch(/THIS locale/)
  })

  it('translates a drafted document on publish, not on a draft save', async () => {
    const draft = (await payload.create({
      collection: 'notes',
      data: { _status: 'draft', body: 'Draft body', title: `Draft ${stamp}` },
      draft: true,
      locale: 'en',
      overrideAccess: true,
    })) as { id: string }
    await runAllJobs()
    const untouched = (await payload.findByID({
      collection: 'notes',
      draft: true,
      fallbackLocale: false,
      id: draft.id,
      locale: 'es',
      overrideAccess: true,
    })) as { title?: string | null }
    expect(untouched.title ?? null).toBeNull()

    await payload.update({
      collection: 'notes',
      data: { _status: 'published' },
      id: draft.id,
      locale: 'en',
      overrideAccess: true,
    })
    await runAllJobs()
    const es = (await payload.findByID({
      collection: 'notes',
      fallbackLocale: false,
      id: draft.id,
      locale: 'es',
      overrideAccess: true,
    })) as { body?: string; title?: string }
    expect(es.title).toBe(`DRAFT ${stamp.toUpperCase()} [es]`)
    expect(es.body).toBe('DRAFT BODY [es]')
  })

  it('fills into a draft saved after the publish that queued it, leaving what is published alone', async () => {
    const note = (await payload.create({
      collection: 'notes',
      data: {
        _status: 'published',
        body: 'Live body',
        title: `Live ${stamp}`,
      },
      locale: 'en',
      overrideAccess: true,
    })) as { id: string }
    // The editor drafts the next version before the queued job runs.
    await payload.update({
      collection: 'notes',
      data: { title: `Pending ${stamp}` },
      draft: true,
      id: note.id,
      locale: 'en',
      overrideAccess: true,
    })
    await runAllJobs()

    const live = (await payload.findByID({
      collection: 'notes',
      fallbackLocale: false,
      id: note.id,
      locale: 'en',
      overrideAccess: true,
    })) as { _status?: string; title?: string }
    expect(live._status).toBe('published')
    expect(live.title).toBe(`Live ${stamp}`)
    const pending = (await payload.findByID({
      collection: 'notes',
      draft: true,
      fallbackLocale: false,
      id: note.id,
      locale: 'es',
      overrideAccess: true,
    })) as { _status?: string; title?: string }
    expect(pending._status).toBe('draft')
    expect(pending.title).toBe(`PENDING ${stamp.toUpperCase()} [es]`)
  })

  it('translates one locale anew at an editor’s ask, as a draft beside what is published', async () => {
    const note = (await payload.create({
      collection: 'notes',
      data: {
        _status: 'published',
        body: 'First body',
        title: `Refresh ${stamp}`,
      },
      locale: 'en',
      overrideAccess: true,
    })) as { id: string }
    await runAllJobs()
    // A person's own words in Spanish, then a substantial edit in English.
    await payload.update({
      collection: 'notes',
      id: note.id,
      data: { _status: 'published', title: 'Mi título' },
      locale: 'es',
      overrideAccess: true,
    })
    await payload.update({
      collection: 'notes',
      id: note.id,
      data: { _status: 'published', title: `Refreshed ${stamp}` },
      locale: 'en',
      overrideAccess: true,
    })
    await runAllJobs()
    const kept = (await payload.findByID({
      collection: 'notes',
      id: note.id,
      locale: 'es',
      overrideAccess: true,
    })) as { title?: string }
    expect(kept.title).toBe('Mi título')

    const ask = (user: unknown, locale: string) =>
      createPayloadRequest({ user: user as never, payload }).then((req) => {
        req.data = {
          id: note.id,
          kind: 'collection',
          locale,
          slug: 'notes',
        }
        return refreshTranslationEndpoint.handler(req)
      })
    await expect(ask(null, 'es')).rejects.toThrow(/Sign in/)
    const editor = await payload.create({
      collection: 'users',
      data: {
        email: `refresh-${stamp}@example.test`,
        password: 'int-test-password-1',
      },
      overrideAccess: true,
    })
    await expect(ask({ ...editor, collection: 'users' }, 'en')).rejects.toThrow(
      /other than the default/,
    )
    const answered = await ask({ ...editor, collection: 'users' }, 'es')
    expect(await answered.json()).toEqual({ draft: true, queued: true })
    await runAllJobs()

    const published = (await payload.findByID({
      collection: 'notes',
      id: note.id,
      locale: 'es',
      overrideAccess: true,
    })) as { title?: string }
    expect(published.title).toBe('Mi título')
    const draft = (await payload.findByID({
      collection: 'notes',
      draft: true,
      id: note.id,
      locale: 'es',
      overrideAccess: true,
    })) as { title?: string }
    expect(draft.title).toBe(`REFRESHED ${stamp.toUpperCase()} [es]`)
  })
})
