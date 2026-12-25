import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getPublications, hasDownloads } from '../../src/server'

/**
 * Whether a list of publications has anything to download, which is what
 * the list's page says of them: a digitized publication's original, or a
 * generated ePub.
 */

let payload: Payload
const stamp = Date.now().toString(36)

/** Runs the queue until nothing is pending. */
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
  // Other suites count the publications, so these are taken away: entries
  // and files first, since a publication with either is not deleted.
  const ids = made.map(({ id }) => id)
  for (const collection of ['publication-entries', 'publication-files']) {
    await payload.delete({
      collection: collection as never,
      overrideAccess: true,
      where: { publication: { in: ids } },
    })
  }
  await payload.delete({
    collection: 'publications',
    overrideAccess: true,
    where: { id: { in: ids } },
  })
  await payload.db.destroy?.()
})

/** Returns the answer for the one publication of this test, as a visitor. */
const offered = async (slug: string) => {
  const context = { locale: 'en', payload, user: null }
  const { docs } = await getPublications(context, { limit: 0 })
  return hasDownloads(
    context,
    docs.filter((publication) => publication.slug === slug),
  )
}

const made: { id: number | string }[] = []

const publish = async (slug: string) => {
  const publication = await payload.create({
    collection: 'publications',
    data: {
      _status: 'published',
      access: 'public',
      kind: 'book',
      slug,
      title: `A book ${slug}`,
    } as never,
    overrideAccess: true,
  })
  made.push(publication)
  return publication
}

describe('whether a list of publications has a download', () => {
  it('is no for none, and for a publication whose ePub is not made yet', async () => {
    const slug = `unmade-${stamp}`
    await publish(slug)
    expect(await hasDownloads({ locale: 'en', payload, user: null }, [])).toBe(
      false,
    )
    expect(await offered(slug)).toBe(false)
  })

  it('is yes once a publication has its ePub', async () => {
    const slug = `made-${stamp}`
    const publication = await publish(slug)
    await payload.create({
      collection: 'publication-entries',
      data: {
        _status: 'published',
        publication: publication.id,
        slug: 'first',
        title: 'First',
      } as never,
      overrideAccess: true,
    })
    await runAllJobs()
    expect(await offered(slug)).toBe(true)
  })

  it('is yes for a digitized publication with its original', async () => {
    const slug = `digitized-${stamp}`
    const bytes = Buffer.from('%PDF-1.4\nxref\n0 0\ntrailer\n<<>>\n%%EOF\n')
    const publication = await publish(slug)
    const original = await payload.create({
      collection: 'publication-files',
      data: {
        access: 'public',
        kind: 'original',
        publication: publication.id,
      } as never,
      file: {
        data: bytes,
        mimetype: 'application/pdf',
        name: `original-${stamp}.pdf`,
        size: bytes.length,
      },
      overrideAccess: true,
    })
    await payload.update({
      collection: 'publications',
      data: { original: original.id, provenance: 'digitized' } as never,
      id: publication.id,
      overrideAccess: true,
    })
    expect(await offered(slug)).toBe(true)
  })
})
