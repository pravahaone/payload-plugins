import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import { getMessagingOptions } from '@pravahaone/payload-messaging'
import { hasBulkTransport } from '@pravahaone/payload-messaging/server'

import config from '../../dev/payload.config'
import { getSubscriptionOptions } from '../../src/options'

/**
 * A site whose mail goes by a mailer that sends one message at a time has
 * no bulk mailer, and a production build has no sink. An issue is still
 * made and scheduled there; the send job is what stops, and it says why on
 * the issue.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('an issue on a site with no bulk mailer and no sink', () => {
  it('is scheduled, then fails with the reason kept, and mails nobody', async () => {
    const mark = Date.now().toString(36)
    const mail = getMessagingOptions(payload).mail as {
      bulk?: unknown
      sender: { address?: string }
      sink?: string
    }
    const { bulk, sink } = mail
    const { address } = mail.sender
    const options = getSubscriptionOptions(payload)
    const { cancelWindowMinutes } = options
    try {
      mail.bulk = undefined
      mail.sink = undefined
      mail.sender.address = 'news@real.tld'
      expect(hasBulkTransport(payload)).toBe(false)

      const tag = await payload.create({
        collection: 'tags',
        data: {
          newsletter: { frequency: 'immediate', subscribable: true },
          slug: `no-mailer-${mark}`,
          title: `No mailer ${mark}`,
        } as never,
        overrideAccess: true,
      })
      await payload.create({
        collection: 'subscribers',
        data: {
          email: `reader-${mark}@real.tld`,
          subscriptions: [
            {
              confirmedAt: new Date().toISOString(),
              status: 'subscribed',
              tag: tag.id,
            },
          ],
        } as never,
        overrideAccess: true,
      })
      // No cancel window, so the job the publish queued is due at once.
      options.cancelWindowMinutes = 0
      await payload.create({
        collection: 'posts',
        data: {
          _status: 'published',
          content: {
            root: {
              children: [
                {
                  children: [
                    { format: 0, text: 'Hello.', type: 'text', version: 1 },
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
          slug: `no-mailer-${mark}`,
          tags: [tag.id],
          title: `No mailer ${mark}`,
        } as never,
        overrideAccess: true,
      })
      const issue = (
        await payload.find({
          collection: 'issues',
          depth: 0,
          overrideAccess: true,
          where: { tags: { equals: tag.id } },
        })
      ).docs[0]!
      // Nothing stops the issue from being made and promised.
      expect(issue).toMatchObject({ status: 'scheduled' })

      const job = (
        await payload.find({
          collection: 'payload-jobs',
          depth: 0,
          limit: 100,
          overrideAccess: true,
          sort: '-createdAt',
          where: {
            and: [
              { taskSlug: { equals: 'subscriptionSendIssue' } },
              { completedAt: { exists: false } },
              { hasError: { not_equals: true } },
            ],
          },
        })
      ).docs.find(
        (queued) =>
          String((queued.input as { issueId?: string }).issueId) ===
          String(issue.id),
      )!
      await payload.jobs.runByID({ id: job.id, overrideAccess: true })

      const after = await payload.findByID({
        collection: 'issues',
        id: issue.id,
        depth: 0,
        overrideAccess: true,
      })
      expect(after).toMatchObject({
        lastError:
          'no bulk transport: give the messaging module a bulk mailer, or a mail sink in development',
        status: 'failed',
      })
      // Nobody was counted as reached, and the send never started.
      expect(after.sentCount ?? 0).toBe(0)
      expect(after.startedAt ?? null).toBeNull()
      expect(after.sentAt ?? null).toBeNull()
    } finally {
      options.cancelWindowMinutes = cancelWindowMinutes
      mail.bulk = bulk
      mail.sink = sink
      mail.sender.address = address
    }
  })
})
