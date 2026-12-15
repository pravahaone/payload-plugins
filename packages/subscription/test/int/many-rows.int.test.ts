import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import { getSiteTimezone } from '@pravahaone/shared'
import { throwOnBulkErrors } from '@pravahaone/shared/payload'

import config from '../../dev/payload.config'
import { getLatestDigestSlot } from '../../src/digests/digest-schedule'
import { getSubscriptionOptions } from '../../src/options'
import { getSubscribableTags } from '../../src/subscribers/consent-fields'

/**
 * Reads that must see every row see every row: more rows than one read of
 * them used to hold are made, and none is missed.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

const stamp = Date.now()

afterAll(async () => {
  // What this file made, so the suite's other files read as before.
  const made = { like: String(stamp) }
  const tags = (
    await payload.find({
      collection: 'tags',
      depth: 0,
      limit: 0,
      overrideAccess: true,
      pagination: false,
      where: { slug: made },
    })
  ).docs.map((tag) => tag.id)
  throwOnBulkErrors(
    await payload.delete({
      collection: 'issues',
      overrideAccess: true,
      where: { tags: { in: tags } },
    }),
  )
  throwOnBulkErrors(
    await payload.delete({
      collection: 'subscribers',
      overrideAccess: true,
      where: { email: made },
    }),
  )
  throwOnBulkErrors(
    await payload.delete({
      collection: 'posts',
      overrideAccess: true,
      where: { slug: made },
    }),
  )
  throwOnBulkErrors(
    await payload.delete({
      collection: 'tags',
      overrideAccess: true,
      where: { id: { in: tags } },
    }),
  )
  await payload.db.destroy?.()
}, 300_000)

/** `count` subscribable tags with `frequency`, made one after another. */
const makeTags = async (
  count: number,
  name: string,
  frequency: 'daily' | 'immediate',
) => {
  const ids: string[] = []
  for (let index = 0; index < count; index += 1) {
    const number = String(index).padStart(4, '0')
    const tag = (await payload.create({
      collection: 'tags',
      data: {
        // Sorts before every other test's tags, by title.
        title: `0000 ${name} ${stamp} ${number}`,
        slug: `${name}-${stamp}-${number}`,
        newsletter: { subscribable: true, frequency },
      } as never,
      overrideAccess: true,
    })) as { id: string }
    ids.push(tag.id)
  }
  return ids
}

/** A published post under `tags`, first published before the latest slot. */
const postBeforeSlot = async (tags: string[], number: number) => {
  const post = (await payload.create({
    collection: 'posts',
    data: {
      _status: 'published',
      content: {
        root: {
          children: [
            {
              children: [{ text: 'A story.', type: 'text', version: 1 }],
              type: 'paragraph',
              version: 1,
            },
          ],
          type: 'root',
          version: 1,
        },
      },
      slug: `cap-${stamp}-${number}`,
      tags,
      title: `Cap ${stamp} ${number}`,
    } as never,
    overrideAccess: true,
  })) as { id: string }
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
  return post.id
}

/** The digest collection, run once as the hourly schedule runs it. */
const collectDigests = async () => {
  const job = await payload.jobs.queue({
    input: {},
    overrideAccess: true,
    task: 'subscriptionCollectDigests',
  })
  await payload.jobs.runByID({ id: job.id, overrideAccess: true })
}

/** The digests made for `tag`. */
const getDigests = async (tag: string) =>
  (
    await payload.find({
      collection: 'issues',
      depth: 0,
      overrideAccess: true,
      where: {
        and: [{ kind: { equals: 'digest' } }, { tags: { equals: tag } }],
      },
    })
  ).docs as unknown as { items?: { value: string }[] }[]

describe('more rows than one read used to hold', () => {
  it('lists every subscribable tag, past 100', async () => {
    const made = await makeTags(101, 'listed', 'immediate')
    const listed = new Set(
      (await getSubscribableTags({ payload })).map((tag) => String(tag.id)),
    )
    expect(made.filter((id) => !listed.has(id))).toEqual([])
  })

  it('collects a digest for every digest tag, past 200', async () => {
    // The oldest of 201: the newest are read first.
    const [first] = await makeTags(1, 'digest-first', 'daily')
    await postBeforeSlot([first!], 0)
    await makeTags(200, 'digest-rest', 'daily')

    await collectDigests()

    expect(await getDigests(first!)).toHaveLength(1)
  }, 300_000)

  it('collects every document a digest tag published, past 200', async () => {
    const [tag] = await makeTags(1, 'digest-full', 'daily')
    const posts: string[] = []
    for (let number = 1; number <= 201; number += 1) {
      posts.push(await postBeforeSlot([tag!], number))
    }

    await collectDigests()

    const [digest] = await getDigests(tag!)
    const items = new Set(digest?.items?.map((item) => String(item.value)))
    expect(posts.filter((id) => !items.has(id))).toEqual([])
  }, 300_000)

  it('deletes an address that never confirmed behind 1000 it keeps', async () => {
    const [asked, held] = await makeTags(2, 'unconfirmed', 'immediate')
    const expired = new Date(Date.now() - 8 * 86_400_000).toISOString()
    const row = (name: string, subscriptions: unknown[]) =>
      payload.create({
        collection: 'subscribers',
        data: {
          confirmationExpiresAt: expired,
          email: `${name}-${stamp}@pravaha-int.org`,
          subscriptions,
        } as never,
        overrideAccess: true,
      })
    // The oldest: the newest are read first.
    const stale = await row('stale', [{ status: 'pending', tag: asked }])
    // Each asked for a tag it never confirmed and keeps one it did.
    for (let number = 0; number < 1000; number += 1) {
      await row(`kept-${number}`, [
        { status: 'pending', tag: asked },
        { status: 'subscribed', tag: held },
      ])
    }

    const job = await payload.jobs.queue({
      input: {},
      overrideAccess: true,
      task: 'subscriptionDeleteUnconfirmed',
    } as never)
    await payload.jobs.runByID({ id: job.id, overrideAccess: true })

    const { totalDocs } = await payload.count({
      collection: 'subscribers',
      overrideAccess: true,
      where: { id: { equals: stale.id } },
    })
    expect(totalDocs).toBe(0)
  }, 300_000)
})
