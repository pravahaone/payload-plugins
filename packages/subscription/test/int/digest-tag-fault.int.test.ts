import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { getPayload, type Payload } from 'payload'

import { getSiteTimezone } from '@pravahaone/shared'

import config from '../../dev/payload.config'
import { getLatestDigestSlot } from '../../src/digests/digest-schedule'
import { getSubscriptionOptions } from '../../src/options'

/**
 * When the content of one post under one daily tag cannot be read (here the
 * read throws, as a database fault or an app's own hook would), the hourly
 * digest run still issues the digests of the other tags.
 */

let payload: Payload
const mark = `${Date.now().toString(36)}tagfault`

const body = (text: string) => ({
  root: {
    children: [
      {
        children: [{ format: 0, text, type: 'text', version: 1 }],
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
})

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  vi.restoreAllMocks()
  await payload.db.destroy?.()
})

const dailyTagWithPost = async (name: string) => {
  const tag = await payload.create({
    collection: 'tags',
    data: {
      newsletter: { frequency: 'daily', subscribable: true },
      slug: `int-${mark}-${name}`,
      title: `int-${mark} ${name}`,
    } as never,
    overrideAccess: true,
  })
  const post = await payload.create({
    collection: 'posts',
    data: {
      _status: 'published',
      content: body(`${name}, in full.`),
      slug: `int-${mark}-${name}-post`,
      tags: [tag.id],
      title: `int-${mark} ${name} post`,
    } as never,
    overrideAccess: true,
  })
  const slot = getLatestDigestSlot(
    'daily',
    new Date(),
    getSubscriptionOptions(payload).digest,
    getSiteTimezone(payload),
  )
  await payload.update({
    collection: 'posts',
    data: {
      newsletter: {
        firstPublishedAt: new Date(slot.getTime() - 60_000).toISOString(),
      },
    } as never,
    id: post.id,
    overrideAccess: true,
  })
  return { post, tag }
}

const digestsOf = async (tagId: number | string) =>
  (
    await payload.find({
      collection: 'issues',
      depth: 0,
      overrideAccess: true,
      where: {
        and: [{ kind: { equals: 'digest' } }, { tags: { equals: tagId } }],
      },
    })
  ).totalDocs

describe('one digest tag whose content cannot be read', () => {
  it('does not keep the other tags from their digest', async () => {
    // The run reads tags newest first: the broken tag is made last, so it
    // comes before the other one. (Made first, it comes after, and the other
    // gets its digest.)
    const fine = await dailyTagWithPost('fine')
    const broken = await dailyTagWithPost('broken')
    const findByID = payload.findByID.bind(payload)
    vi.spyOn(payload, 'findByID').mockImplementation((async (
      args: Parameters<Payload['findByID']>[0],
    ) => {
      if (
        args.collection === 'posts' &&
        String(args.id) === String(broken.post.id)
      ) {
        throw new Error('The content of this post cannot be read.')
      }
      return findByID(args)
    }) as never)
    try {
      const job = await payload.jobs.queue({
        input: {},
        overrideAccess: true,
        task: 'subscriptionCollectDigests',
      })
      await payload.jobs.runByID({ id: job.id, overrideAccess: true })
    } finally {
      vi.restoreAllMocks()
    }
    // Control: the broken tag gets none.
    expect(await digestsOf(broken.tag.id)).toBe(0)
    expect
      .soft(await digestsOf(fine.tag.id), 'digests of the other daily tag')
      .toBe(1)
  })
})
