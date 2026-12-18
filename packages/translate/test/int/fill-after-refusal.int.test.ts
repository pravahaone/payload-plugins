import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getTranslateOptions } from '../../src/options'

/**
 * When the provider refuses one locale, the locales after it are still
 * filled. The dev app's locales are en (default), es, fr; the provider
 * refuses es.
 */

let payload: Payload
const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

/** Publishes a note in English, runs its fill jobs three times, and reads its French title. */
const fillAndReadFrench = async (title: string) => {
  const note = await payload.create({
    collection: 'notes',
    data: { _status: 'published', title } as never,
    locale: 'en',
    overrideAccess: true,
  })
  const jobs = await payload.find({
    collection: 'payload-jobs',
    depth: 0,
    overrideAccess: true,
    where: {
      and: [
        { taskSlug: { equals: 'translateContent' } },
        { 'input.id': { equals: String(note.id) } },
        { completedAt: { exists: false } },
      ],
    },
  })
  // Precondition: publishing queued the fill.
  expect(jobs.docs.length).toBeGreaterThan(0)
  // Each run, and each retry, as the queue would.
  for (let run = 0; run < 3; run += 1) {
    for (const job of jobs.docs) {
      await payload.jobs
        .runByID({ id: job.id, overrideAccess: true })
        .catch(() => undefined)
    }
  }
  for (const job of jobs.docs) {
    await payload
      .delete({ collection: 'payload-jobs', id: job.id, overrideAccess: true })
      .catch(() => undefined)
  }
  const french = (await payload.findByID({
    collection: 'notes',
    draft: true,
    fallbackLocale: false,
    id: note.id,
    locale: 'fr',
    overrideAccess: true,
  })) as { title?: null | string }
  return french.title ?? null
}

describe('one locale the provider refuses', () => {
  it('does not stop the locales after it', async () => {
    expect(
      payload.config.localization && payload.config.localization.localeCodes,
    ).toEqual(['en', 'es', 'fr'])
    const provider = getTranslateOptions(payload).provider!
    const original = provider.translate.bind(provider)
    // Control: with no refusal, the same fill writes the French title.
    const control = await fillAndReadFrench(`Fill control ${stamp}`)
    expect(control).toBe(`FILL CONTROL ${stamp.toUpperCase()} [fr]`)
    provider.translate = async (texts, from, to) => {
      if (to === 'es') throw new Error('provider refuses es')
      return original(texts, from, to)
    }
    try {
      expect
        .soft(
          await fillAndReadFrench(`Fill ${stamp}`),
          'French title after es was refused',
        )
        .toBe(`FILL ${stamp.toUpperCase()} [fr]`)
    } finally {
      provider.translate = original
    }
  })
})
