import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import type { fakeProvider } from '../../dev/provider'
import { FILLING_CONTEXT } from '../../src/hooks'
import { getTranslateOptions } from '../../src/options'
import { refreshTranslationEndpoint } from '../../src/refresh-translation'
import { warnOfUnknownSourceLocales } from '../../src/warn-of-unknown-source-locales'

/**
 * A document's source locale against a real database: set by the save that
 * creates the document, kept by every later save, and what the job
 * translates from, whatever the app's default locale is by then.
 */

let payload: Payload
let provider: ReturnType<typeof fakeProvider>
let editor: Record<string, unknown>
const stamp = Date.now().toString(36)

type Note = {
  body?: null | string
  id: string
  localeUpdatedAt?: null | string
  sourceLocale?: null | string
  sourceUpdatedAt?: null | string
  title?: null | string
}

const runAllJobs = async () => {
  for (let round = 0; round < 5; round += 1) {
    const { noJobsRemaining } = await payload.jobs.run({
      allQueues: true,
      overrideAccess: true,
    })
    if (noJobsRemaining) return
  }
}

/** Publishes a new note in `locale`, or in the default locale with none. */
const publish = async (data: Record<string, unknown>, locale?: string) =>
  (await payload.create({
    collection: 'notes',
    data: { _status: 'published', ...data },
    ...(locale ? { locale } : {}),
    overrideAccess: true,
  } as never)) as unknown as Note

/** Publishes a change to a note in `locale`. */
const save = async (
  id: string,
  locale: string,
  data: Record<string, unknown>,
) =>
  (await payload.update({
    collection: 'notes',
    data: { _status: 'published', ...data },
    id,
    locale,
    overrideAccess: true,
  } as never)) as unknown as Note

/** One locale of a note as published, with no fallback. */
const published = async (id: string, locale: string) =>
  (await payload.findByID({
    collection: 'notes',
    fallbackLocale: false,
    id,
    locale,
    overrideAccess: true,
  } as never)) as unknown as Note

/** Asks the endpoint, as the editor, for a new translation of `locale`. */
const ask = (id: string, locale: string) =>
  createPayloadRequest({ user: editor as never, payload }).then((req) => {
    req.data = { id, kind: 'collection', locale, slug: 'notes' }
    return refreshTranslationEndpoint.handler(req)
  })

/** Runs `run` on an app whose default locale has become `locale`. */
const withDefaultLocale = async (locale: string, run: () => Promise<void>) => {
  const localization = payload.config.localization as { defaultLocale: string }
  const before = localization.defaultLocale
  localization.defaultLocale = locale
  try {
    await run()
  } finally {
    localization.defaultLocale = before
  }
}

/** Runs `run` on an app that no longer has `locale` among its locales. */
const withoutLocale = async (locale: string, run: () => Promise<void>) => {
  const localization = payload.config.localization as { localeCodes: string[] }
  const before = localization.localeCodes
  localization.localeCodes = before.filter((code) => code !== locale)
  try {
    await run()
  } finally {
    localization.localeCodes = before
  }
}

beforeAll(async () => {
  payload = await getPayload({ config })
  provider = getTranslateOptions(payload).provider as typeof provider
  editor = {
    ...(await payload.create({
      collection: 'users',
      data: {
        editor: true,
        email: `source-${stamp}@example.test`,
        password: 'int-test-password-1',
      },
      overrideAccess: true,
    })),
    collection: 'users',
  }
})

// No test leaves a job for the next one's count of what was translated.
afterEach(async () => {
  await runAllJobs()
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('a document’s source locale', () => {
  it('is the locale the document is created in, and the job translates from it', async () => {
    const note = await publish({ title: `Fuente ${stamp}` }, 'es')
    expect(note.sourceLocale).toBe('es')
    expect(note.sourceUpdatedAt).toBeTruthy()
    expect(note.localeUpdatedAt ?? null).toBeNull()

    provider.pairs.length = 0
    await runAllJobs()
    expect(provider.pairs.sort()).toEqual(['es>en', 'es>fr'])
    const en = await published(note.id, 'en')
    expect(en.title).toBe(`FUENTE ${stamp.toUpperCase()} [en]`)
    expect(en.localeUpdatedAt).toBeTruthy()
    // The third locale has a date of its own, not the default locale's.
    expect((await published(note.id, 'fr')).localeUpdatedAt).toBeTruthy()
    expect((await published(note.id, 'es')).title).toBe(`Fuente ${stamp}`)
  })

  it('stays as it is on a save in another locale, which is never translated from', async () => {
    const note = await publish({ title: `Origen ${stamp}` }, 'es')
    await runAllJobs()

    provider.pairs.length = 0
    const saved = await save(note.id, 'en', { title: 'Written in English' })
    expect(saved.sourceLocale).toBe('es')
    await runAllJobs()
    expect(provider.pairs).toEqual([])
    expect((await published(note.id, 'es')).title).toBe(`Origen ${stamp}`)
  })

  it('refuses a new translation of the source locale and gives one of the default', async () => {
    const note = await publish({ title: `Pedido ${stamp}` }, 'es')
    await runAllJobs()

    await expect(ask(note.id, 'es')).rejects.toMatchObject({
      message:
        'Choose a language other than the one this document was written in.',
      status: 400,
    })
    const answered = await ask(note.id, 'en')
    expect(await answered.json()).toEqual({ draft: true, queued: true })

    // Where the source is the default locale, the words are the older ones.
    const plain = await publish({ title: `Request ${stamp}` })
    await expect(ask(plain.id, 'en')).rejects.toMatchObject({
      message: 'Choose a language other than the default.',
      status: 400,
    })
  })

  it('is the default locale for a document created with no locale named', async () => {
    const note = await publish({ title: `Plain ${stamp}` })
    expect(note.sourceLocale).toBe('en')
  })

  it('goes with a copy of the document, whatever locale the copy is made in', async () => {
    const note = await publish({ title: `Copia ${stamp}` }, 'es')
    await runAllJobs()
    const copy = (await payload.duplicate({
      collection: 'notes',
      id: note.id,
      locale: 'en',
      overrideAccess: true,
    } as never)) as unknown as Note
    expect(copy.id).not.toBe(note.id)
    expect(copy.sourceLocale).toBe('es')
  })

  it('leaves a locale never written without a date of its own, though a read falls back to the default one’s', async () => {
    // Written by people in Spanish and English, with nothing translated.
    const quiet = { disableAutoTranslate: true }
    const note = (await payload.create({
      collection: 'notes',
      context: quiet,
      data: { _status: 'published', title: `Sin ${stamp}` },
      locale: 'es',
      overrideAccess: true,
    } as never)) as unknown as Note
    await payload.update({
      collection: 'notes',
      context: quiet,
      data: { _status: 'published', title: 'In English' },
      id: note.id,
      locale: 'en',
      overrideAccess: true,
    } as never)
    const en = await published(note.id, 'en')
    expect(en.localeUpdatedAt).toBeTruthy()
    expect((await published(note.id, 'fr')).localeUpdatedAt ?? null).toBeNull()
    const fallen = (await payload.findByID({
      collection: 'notes',
      id: note.id,
      locale: 'fr',
      overrideAccess: true,
    } as never)) as unknown as Note
    expect(fallen.localeUpdatedAt).toBe(en.localeUpdatedAt)
  })

  it('is read as the default locale, with a warning at init, once the app no longer has it', async () => {
    const note = await publish({ title: `Gone ${stamp}` }, 'es')
    await runAllJobs()
    const options = getTranslateOptions(payload)
    const warn = vi.spyOn(payload.logger, 'warn').mockImplementation(() => {})
    await warnOfUnknownSourceLocales(payload, options)
    expect(warn).not.toHaveBeenCalled()

    const { totalDocs } = await payload.count({
      collection: 'notes',
      overrideAccess: true,
      where: { sourceLocale: { equals: 'es' } },
    } as never)
    await withoutLocale('es', async () => {
      await warnOfUnknownSourceLocales(payload, options)
      expect(warn).toHaveBeenCalledTimes(1)
      expect(String(warn.mock.calls[0]?.[0])).toMatch(
        new RegExp(`^translate: ${totalDocs} document`),
      )

      // A save in the default locale is then a save of the source.
      provider.pairs.length = 0
      const saved = await save(note.id, 'en', { body: 'From English' })
      expect(saved.sourceLocale).toBe('es')
      await runAllJobs()
      expect(provider.pairs).toEqual(['en>fr'])
    })
    warn.mockRestore()
  })

  it('keeps a document’s source when the app’s default locale changes', async () => {
    const note = await publish({ title: `Kept ${stamp}` }, 'en')
    await runAllJobs()
    expect((await published(note.id, 'es')).title).toBe(
      `KEPT ${stamp.toUpperCase()} [es]`,
    )

    await withDefaultLocale('es', async () => {
      // A person's edit of the original is still what the job reads.
      provider.pairs.length = 0
      const saved = await save(note.id, 'en', { body: 'A new body' })
      expect(saved.sourceLocale).toBe('en')
      await runAllJobs()
      expect(provider.pairs.sort()).toEqual(['en>es', 'en>fr'])
      expect((await published(note.id, 'es')).body).toBe('A NEW BODY [es]')
      expect((await published(note.id, 'en')).body).toBe('A new body')
      expect((await published(note.id, 'fr')).localeUpdatedAt).toBeTruthy()

      // The original is never translated over; the new default may be.
      await expect(ask(note.id, 'en')).rejects.toMatchObject({
        message:
          'Choose a language other than the one this document was written in.',
        status: 400,
      })
      const answered = await ask(note.id, 'es')
      expect(await answered.json()).toEqual({ draft: true, queued: true })
      await runAllJobs()

      // A document created now takes the new default.
      expect((await publish({ title: `Nuevo ${stamp}` })).sourceLocale).toBe(
        'es',
      )
    })
  })

  it('dates a global’s third locale when the job fills it, after the default locale changed', async () => {
    const banner = (locale: string) =>
      payload.findGlobal({
        slug: 'banner',
        fallbackLocale: false,
        locale,
        overrideAccess: true,
      } as never) as unknown as Promise<{
        localeUpdatedAt?: null | string
        message?: null | string
        sourceLocale?: null | string
        sourceUpdatedAt?: string
      }>
    const write = (
      locale: string,
      data: Record<string, unknown>,
      context: Record<string, unknown> = {},
    ) =>
      payload.updateGlobal({
        slug: 'banner',
        context,
        data: { _status: 'published', ...data },
        locale,
        overrideAccess: true,
      } as never)

    // Written in English, and in Spanish by a person; French as never
    // written, which only a write that stamps nothing can leave behind.
    const quiet = { disableAutoTranslate: true }
    const unwrite = (locale: string) =>
      write(
        locale,
        { localeUpdatedAt: null, message: null },
        { ...quiet, [FILLING_CONTEXT]: true },
      )
    await write('en', { message: `Open ${stamp}` }, quiet)
    await write('es', { message: 'Abierto' }, quiet)
    await unwrite('fr')
    expect((await banner('en')).sourceLocale).toBe('en')
    expect((await banner('es')).localeUpdatedAt).toBeTruthy()
    expect((await banner('fr')).localeUpdatedAt ?? null).toBeNull()

    await withDefaultLocale('es', async () => {
      provider.pairs.length = 0
      await write('en', { message: `Open again ${stamp}` })
      await runAllJobs()
      expect(provider.pairs).toEqual(['en>fr'])
      const fr = await banner('fr')
      expect(fr.message).toBe(`OPEN AGAIN ${stamp.toUpperCase()} [fr]`)
      // A date of its own, from the fill: not the default locale's older
      // one, which a read of the global with fallback would hand over.
      expect(Date.parse(fr.localeUpdatedAt!)).toBeGreaterThanOrEqual(
        Date.parse(fr.sourceUpdatedAt!),
      )
      // The source locale is the one locale with no such date.
      expect((await banner('en')).localeUpdatedAt ?? null).toBeNull()
    })

    // The other locales as a new database has them, for the next file.
    await unwrite('es')
    await unwrite('fr')
  })
})
