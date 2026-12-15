import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import { getMessagingOptions } from '@pravahaone/payload-messaging'

import config, { STAFF_DOMAIN } from '../../dev/payload.config'
import { resumeIssueEndpoint } from '../../src/issues/resume-endpoint'
import { getSubscriptionOptions } from '../../src/options'

/**
 * A send queued while the plugin was enabled, run after the app started
 * again with `disabled: true`: it mails nobody, and the issue waits, failed,
 * until staff resume it with the plugin enabled. The suite turns the option
 * on the options the app holds, as a restart with it would.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('a send queued before the plugin was disabled', () => {
  it('mails nobody, fails, and is sent once resumed with the plugin enabled', async () => {
    const mark = Date.now().toString(36)
    const tag = await payload.create({
      collection: 'tags',
      data: {
        newsletter: { frequency: 'immediate', subscribable: true },
        slug: `disabled-${mark}`,
        title: `Disabled ${mark}`,
      } as never,
      overrideAccess: true,
    })
    const reader = `reader-${mark}@real.tld`
    await payload.create({
      collection: 'subscribers',
      data: {
        email: reader,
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
    const options = getSubscriptionOptions(payload)
    const { cancelWindowMinutes } = options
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
        slug: `disabled-${mark}`,
        tags: [tag.id],
        title: `Disabled ${mark}`,
      } as never,
      overrideAccess: true,
    })
    options.cancelWindowMinutes = cancelWindowMinutes
    const issue = (
      await payload.find({
        collection: 'issues',
        depth: 0,
        overrideAccess: true,
        where: { tags: { equals: tag.id } },
      })
    ).docs[0]!
    const queued = async () =>
      (
        await payload.find({
          collection: 'payload-jobs',
          depth: 0,
          overrideAccess: true,
          where: {
            and: [
              { taskSlug: { equals: 'subscriptionSendIssue' } },
              { completedAt: { exists: false } },
              { hasError: { not_equals: true } },
            ],
          },
        })
      ).docs.find(
        (job) =>
          String((job.input as { issueId?: string }).issueId) ===
          String(issue.id),
      )!
    const read = () =>
      payload.findByID({
        collection: 'issues',
        id: issue.id,
        depth: 0,
        overrideAccess: true,
      })

    const mail = getMessagingOptions(payload).mail as {
      bulk?: unknown
      sender: { address?: string }
    }
    const { bulk } = mail
    const { address } = mail.sender
    const sent: string[] = []
    mail.sender.address = 'news@real.tld'
    mail.bulk = {
      batchMax: 100,
      name: 'int',
      sendBatch: async ({ messages }: { messages: { to: string }[] }) => {
        sent.push(...messages.map((message) => message.to))
        return { accepted: messages.map((message) => message.to) }
      },
    }
    try {
      options.disabled = true
      await payload.jobs.runByID({
        id: (await queued()).id,
        overrideAccess: true,
      })
      expect(sent).toEqual([])
      expect(await read()).toMatchObject({
        lastError:
          'the subscription plugin is disabled; resume the issue once it is enabled',
        status: 'failed',
      })

      options.disabled = false
      const staff = await payload.create({
        collection: 'users',
        data: {
          email: `resumes-${mark}${STAFF_DOMAIN}`,
          name: 'Staff',
          password: 'int-test-password-1',
        } as never,
        overrideAccess: true,
      })
      const req = await createPayloadRequest({
        payload,
        user: { ...staff, collection: 'users' } as never,
      })
      req.routeParams = { id: String(issue.id) }
      expect(
        ((await resumeIssueEndpoint.handler(req)) as Response).status,
      ).toBe(200)
      await payload.jobs.runByID({
        id: (await queued()).id,
        overrideAccess: true,
      })
      expect(await read()).toMatchObject({ status: 'sent' })
      expect(sent).toEqual([reader])
    } finally {
      options.disabled = false
      mail.bulk = bulk
      mail.sender.address = address
    }
  })
})
