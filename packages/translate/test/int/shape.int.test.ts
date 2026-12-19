import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  createPayloadRequest,
  getLocalI18n,
  getPayload,
  type Payload,
} from 'payload'

import config from '../../dev/payload.config'
import { getTranslateOptions } from '../../src/options'
import { refreshTranslationEndpoint } from '../../src/refresh-translation'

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

/** Queues an editor's refresh of one locale and runs it. */
const refresh = async (id: string, locale: string) => {
  await payload.jobs.queue({
    input: { id, kind: 'collection', locale, mode: 'refresh', slug: 'notes' },
    overrideAccess: true,
    task: 'translateContent',
  } as never)
  await runAllJobs()
}

type Read = {
  _status?: string
  body?: null | string
  title?: null | string
}

/** One locale of a note's newest version, draft or not, with no fallback. */
const latest = async (id: string, locale: string) =>
  (await payload.findByID({
    collection: 'notes',
    draft: true,
    fallbackLocale: false,
    id,
    locale,
    overrideAccess: true,
  })) as Read

/** One locale of a note as published, with no fallback. */
const published = async (id: string, locale: string) =>
  (await payload.findByID({
    collection: 'notes',
    fallbackLocale: false,
    id,
    locale,
    overrideAccess: true,
  })) as Read

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('translatePlugin() on an app with drafts', () => {
  it('holds the app’s list and the vendor', () => {
    const options = getTranslateOptions(payload)
    expect(options.collections.notes?.requiresPublished).toBe(true)
    expect(options.provider?.name).toBe('fake')
  })

  it('words the two stamps from its namespace', async () => {
    const i18n = await getLocalI18n({ config: payload.config, language: 'en' })
    const t = i18n.t as (key: string) => string
    expect(t('translate:sourceUpdatedAtDescription')).toMatch(/default locale/)
    expect(t('translate:localeUpdatedAtDescription')).toMatch(/THIS locale/)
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

  it('sends no draft: a draft saved after the publish waits for the next one', async () => {
    const provider = getTranslateOptions(payload).provider as unknown as {
      calls: string[]
    }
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
    expect(provider.calls).not.toContain(`Pending ${stamp}`)
    const waiting = (await payload.findByID({
      collection: 'notes',
      draft: true,
      fallbackLocale: false,
      id: note.id,
      locale: 'es',
      overrideAccess: true,
    })) as { title?: null | string }
    expect(waiting.title ?? null).toBeNull()

    await payload.update({
      collection: 'notes',
      data: { _status: 'published' },
      id: note.id,
      locale: 'en',
      overrideAccess: true,
    })
    await runAllJobs()
    const es = (await payload.findByID({
      collection: 'notes',
      fallbackLocale: false,
      id: note.id,
      locale: 'es',
      overrideAccess: true,
    })) as { title?: string }
    expect(es.title).toBe(`PENDING ${stamp.toUpperCase()} [es]`)
  })

  it('keeps a row added while the provider was answering', async () => {
    const provider = getTranslateOptions(payload).provider as unknown as {
      translate: (...args: unknown[]) => Promise<string[]>
    }
    const note = (await payload.create({
      collection: 'notes',
      data: {
        _status: 'published',
        sections: [{ heading: 'First' }],
        title: `Rows ${stamp}`,
      },
      locale: 'en',
      overrideAccess: true,
    })) as { id: string }
    const answer = provider.translate
    provider.translate = async (...args) => {
      provider.translate = answer
      // An editor publishes a second row in that moment.
      await payload.update({
        collection: 'notes',
        data: {
          _status: 'published',
          sections: [{ heading: 'First' }, { heading: 'Second' }],
        },
        id: note.id,
        locale: 'en',
        overrideAccess: true,
      })
      return answer.apply(provider, args)
    }
    try {
      await runAllJobs()
    } finally {
      provider.translate = answer
    }
    const en = (await payload.findByID({
      collection: 'notes',
      id: note.id,
      locale: 'en',
      overrideAccess: true,
    })) as { sections?: { heading?: string }[] }
    expect(en.sections?.map((row) => row.heading)).toEqual(['First', 'Second'])
  })

  it('leaves the source’s stamp alone on a publish that changes no text', async () => {
    const note = (await payload.create({
      collection: 'notes',
      data: { _status: 'published', title: `Same ${stamp}` },
      locale: 'en',
      overrideAccess: true,
    })) as { id: string; sourceUpdatedAt?: string }
    await payload.update({
      collection: 'notes',
      data: { _status: 'published' },
      id: note.id,
      locale: 'en',
      overrideAccess: true,
    })
    const after = (await payload.findByID({
      collection: 'notes',
      id: note.id,
      locale: 'en',
      overrideAccess: true,
    })) as { sourceUpdatedAt?: string }
    expect(after.sourceUpdatedAt).toBe(note.sourceUpdatedAt)
  })

  it('keeps a locale flagged after the job fills a new field in it', async () => {
    type Stamped = {
      localeUpdatedAt?: null | string
      sourceUpdatedAt?: null | string
    }
    const note = (await payload.create({
      collection: 'notes',
      data: { _status: 'published', title: `Stale ${stamp}` },
      locale: 'en',
      overrideAccess: true,
    })) as { id: string }
    await runAllJobs()
    const read = async (locale: string) =>
      (await payload.findByID({
        collection: 'notes',
        id: note.id,
        locale,
        overrideAccess: true,
      })) as Stamped
    const first = await read('es')
    expect(first.localeUpdatedAt).toBeTruthy()

    // The title changes and a body is added: Spanish gets the body, and
    // its old title stays flagged.
    await payload.update({
      collection: 'notes',
      data: {
        _status: 'published',
        body: 'New body',
        title: `Stale again ${stamp}`,
      },
      id: note.id,
      locale: 'en',
      overrideAccess: true,
    })
    await runAllJobs()
    const es = (await read('es')) as Stamped & { body?: string }
    expect(es.body).toBe('NEW BODY [es]')
    expect(es.localeUpdatedAt).toBe(first.localeUpdatedAt)
    expect(
      new Date(es.localeUpdatedAt!) <
        new Date((await read('en')).sourceUpdatedAt!),
    ).toBe(true)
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
    // An account that may not change the document may not ask either.
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `member-${stamp}@example.test`,
        password: 'int-test-password-1',
      },
      overrideAccess: true,
    })
    await expect(
      ask({ ...member, collection: 'users' }, 'es'),
    ).rejects.toMatchObject({ status: 403 })
    const editor = await payload.create({
      collection: 'users',
      data: {
        editor: true,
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

  it('translates anew on a second ask while the first draft is unpublished', async () => {
    const note = (await payload.create({
      collection: 'notes',
      data: { _status: 'published', title: `Again ${stamp}` },
      locale: 'en',
      overrideAccess: true,
    })) as { id: string }
    await runAllJobs()
    await refresh(note.id, 'es')
    // The editor rewrites the machine draft by hand, then asks again to
    // start over.
    await payload.update({
      collection: 'notes',
      data: { title: 'Mi borrador' },
      draft: true,
      id: note.id,
      locale: 'es',
      overrideAccess: true,
    })
    await refresh(note.id, 'es')
    expect((await latest(note.id, 'es')).title).toBe(
      `AGAIN ${stamp.toUpperCase()} [es]`,
    )
  })

  it('translates the published text anew while the default locale has a draft', async () => {
    const provider = getTranslateOptions(payload).provider as unknown as {
      calls: string[]
    }
    const note = (await payload.create({
      collection: 'notes',
      data: { _status: 'published', title: `Settled ${stamp}` },
      locale: 'en',
      overrideAccess: true,
    })) as { id: string }
    await runAllJobs()
    await payload.update({
      collection: 'notes',
      data: { title: 'Mi título' },
      id: note.id,
      locale: 'es',
      overrideAccess: true,
    })
    await payload.update({
      collection: 'notes',
      data: { title: `Unsettled ${stamp}` },
      draft: true,
      id: note.id,
      locale: 'en',
      overrideAccess: true,
    })
    await refresh(note.id, 'es')
    expect(provider.calls).not.toContain(`Unsettled ${stamp}`)
    expect((await latest(note.id, 'es')).title).toBe(
      `SETTLED ${stamp.toUpperCase()} [es]`,
    )
    expect((await published(note.id, 'es')).title).toBe('Mi título')
    expect((await latest(note.id, 'en')).title).toBe(`Unsettled ${stamp}`)
    expect((await published(note.id, 'en')).title).toBe(`Settled ${stamp}`)
  })

  it('fills a refreshed draft on the next publish, not what is published', async () => {
    const note = (await payload.create({
      collection: 'notes',
      data: { _status: 'published', title: `Kept ${stamp}` },
      locale: 'en',
      overrideAccess: true,
    })) as { id: string }
    await runAllJobs()
    await payload.update({
      collection: 'notes',
      data: { _status: 'published', title: 'Mi título' },
      id: note.id,
      locale: 'es',
      overrideAccess: true,
    })
    await refresh(note.id, 'es')
    // Another editor publishes the English text with a new field, which
    // the job fills in Spanish.
    await payload.update({
      collection: 'notes',
      data: { _status: 'published', body: 'New body' },
      id: note.id,
      locale: 'en',
      overrideAccess: true,
    })
    await runAllJobs()
    expect(await published(note.id, 'es')).toMatchObject({
      _status: 'published',
      body: null,
      title: 'Mi título',
    })
    expect(await latest(note.id, 'es')).toMatchObject({
      _status: 'draft',
      body: 'NEW BODY [es]',
      title: `KEPT ${stamp.toUpperCase()} [es]`,
    })
  })

  it('fills a person’s draft on the next publish, not what is published', async () => {
    const note = (await payload.create({
      collection: 'notes',
      data: { _status: 'published', title: `Human ${stamp}` },
      locale: 'en',
      overrideAccess: true,
    })) as { id: string }
    await runAllJobs()
    await payload.update({
      collection: 'notes',
      data: { title: 'Mi borrador' },
      draft: true,
      id: note.id,
      locale: 'es',
      overrideAccess: true,
    })
    await payload.update({
      collection: 'notes',
      data: { _status: 'published', body: 'Added body' },
      id: note.id,
      locale: 'en',
      overrideAccess: true,
    })
    await runAllJobs()
    expect(await published(note.id, 'es')).toMatchObject({
      _status: 'published',
      body: null,
      title: `HUMAN ${stamp.toUpperCase()} [es]`,
    })
    expect(await latest(note.id, 'es')).toMatchObject({
      _status: 'draft',
      body: 'ADDED BODY [es]',
      title: 'Mi borrador',
    })
  })

  it('translates a second locale while the first one’s refresh is a draft', async () => {
    const note = (await payload.create({
      collection: 'notes',
      data: { _status: 'published', title: `Both ${stamp}` },
      locale: 'en',
      overrideAccess: true,
    })) as { id: string }
    await runAllJobs()
    await payload.update({
      collection: 'notes',
      data: { _status: 'published', title: 'Mon titre' },
      id: note.id,
      locale: 'fr',
      overrideAccess: true,
    })
    await refresh(note.id, 'es')
    await refresh(note.id, 'fr')
    expect((await latest(note.id, 'fr')).title).toBe(
      `BOTH ${stamp.toUpperCase()} [fr]`,
    )
  })

  it('keeps a filled locale published after the next publish of the default one', async () => {
    const note = (await payload.create({
      collection: 'notes',
      data: { _status: 'published', title: `Lasting ${stamp}` },
      locale: 'en',
      overrideAccess: true,
    })) as { id: string }
    await runAllJobs()
    expect((await published(note.id, 'es')).title).toBe(
      `LASTING ${stamp.toUpperCase()} [es]`,
    )
    // The admin's "Publish in English": that locale alone.
    await payload.update({
      collection: 'notes',
      data: { _status: 'published', title: `Lasting edit ${stamp}` },
      id: note.id,
      locale: 'en',
      overrideAccess: true,
    })
    await runAllJobs()
    // Stale until someone re-translates it, but still there.
    expect((await published(note.id, 'es')).title).toBe(
      `LASTING ${stamp.toUpperCase()} [es]`,
    )
  })

  it('fills a locale drafted before the first publish in that draft', async () => {
    const note = (await payload.create({
      collection: 'notes',
      data: { _status: 'draft', title: `Early ${stamp}` },
      draft: true,
      locale: 'en',
      overrideAccess: true,
    })) as { id: string }
    await payload.update({
      collection: 'notes',
      data: { title: 'Borrador temprano' },
      draft: true,
      id: note.id,
      locale: 'es',
      overrideAccess: true,
    })
    await payload.update({
      collection: 'notes',
      data: { _status: 'published', body: 'Early body' },
      id: note.id,
      locale: 'en',
      overrideAccess: true,
    })
    await runAllJobs()
    expect((await published(note.id, 'es')).title ?? null).toBeNull()
    expect(await latest(note.id, 'es')).toMatchObject({
      _status: 'draft',
      body: 'EARLY BODY [es]',
      title: 'Borrador temprano',
    })
  })

  it('keeps a filled locale of a global published after the next publish', async () => {
    const read = async (locale: string) =>
      (await payload.findGlobal({
        slug: 'banner',
        fallbackLocale: false,
        locale,
        overrideAccess: true,
      })) as { message?: null | string }
    await payload.updateGlobal({
      slug: 'banner',
      data: { _status: 'published', message: `Banner ${stamp}` },
      locale: 'en',
      overrideAccess: true,
    })
    await runAllJobs()
    expect((await read('es')).message).toBe(
      `BANNER ${stamp.toUpperCase()} [es]`,
    )
    await payload.updateGlobal({
      slug: 'banner',
      data: { _status: 'published', message: `Banner edit ${stamp}` },
      locale: 'en',
      overrideAccess: true,
    })
    await runAllJobs()
    expect((await read('es')).message).toBe(
      `BANNER ${stamp.toUpperCase()} [es]`,
    )
  })
})
