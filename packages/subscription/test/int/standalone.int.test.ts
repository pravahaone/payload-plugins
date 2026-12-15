import { Webhook } from 'svix'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  getPayload,
  type CollectionConfig,
  type CollectionSlug,
  type Payload,
  type PayloadRequest,
} from 'payload'
import { fieldAffectsData } from 'payload/shared'

import config from '../../dev/standalone.config'
import { countRecipientsUntil } from '../../src/issues/recipients'
import { getSubscriptionOptions } from '../../src/options'
import {
  RESEND_WEBHOOK_PATH,
  resendWebhookEndpoint,
} from '../../src/webhook/resend-webhook'

/**
 * The plugin in a site that is not Pravaha, shaped as Payload's website
 * template: it installs its collections, extends the
 * site's users, categories and posts, mails a post to its categories'
 * subscribers, answers checks by the fallback predicate, carries the
 * options it was given, and registers nothing with a platform that is not
 * there.
 */

let payload: Payload

// The template's taxonomy, which the generated types do not name.
const CATEGORIES = 'categories' as CollectionSlug

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const collection = (slug: string): CollectionConfig =>
  (payload.collections as Record<string, { config: CollectionConfig }>)[slug]!
    .config

const fieldNames = (slug: string): string[] =>
  collection(slug).fields.map((field) =>
    fieldAffectsData(field) ? field.name : '',
  )

describe('subscriptionPlugin() without pravaha()', () => {
  it('boots with no Pravaha registry on the config', () => {
    expect(
      (payload.config.custom as { pravaha?: unknown } | undefined)?.pravaha,
    ).toBeUndefined()
  })

  it('installs its collections and the jobs', () => {
    for (const slug of ['issues', 'subscribers', 'suppressions']) {
      expect(payload.collections[slug as 'issues'], slug).toBeDefined()
    }
    expect((payload.config.jobs.tasks ?? []).map((task) => task.slug)).toEqual(
      expect.arrayContaining([
        'subscriptionSendIssue',
        'subscriptionCollectDigests',
      ]),
    )
  })

  it('extends the app’s categories and listed collection, and links subscribers to its users', () => {
    expect(fieldNames('users')).not.toContain('subscriptions')
    expect(fieldNames('categories')).toContain('newsletter')
    expect(fieldNames('posts')).toContain('newsletter')
    const account = collection('subscribers').fields.find(
      (field) => fieldAffectsData(field) && field.name === 'account',
    )
    expect(account).toMatchObject({ relationTo: 'users' })
    const endpoints = collection('subscribers').endpoints
    expect(
      (Array.isArray(endpoints) ? endpoints : []).map(
        (endpoint) => `${endpoint.method.toUpperCase()} ${endpoint.path}`,
      ),
    ).toEqual(expect.arrayContaining(['POST /subscribe', 'POST /preferences']))
  })

  it('counts a subscriber linked to an account that has no lifecycle stamps', async () => {
    const stamp = Date.now().toString(36)
    const tag = await payload.create({
      collection: CATEGORIES,
      data: { slug: `standalone-${stamp}`, title: 'Standalone' },
      overrideAccess: true,
    })
    const email = `linked-${stamp}@standalone.test`
    const account = await payload.create({
      collection: 'users',
      data: { email, password: 'standalone-password-1' } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'subscribers',
      data: {
        account: account.id,
        email,
        subscriptions: [{ status: 'subscribed', tag: tag.id }],
      },
      overrideAccess: true,
    })
    expect(
      (await countRecipientsUntil({ payload, tagIds: [tag.id] })).total,
    ).toBe(1)
  })

  it('records an issue when a post is first published, from the categories it names', async () => {
    const stamp = Date.now().toString(36)
    const category = await payload.create({
      collection: CATEGORIES,
      data: {
        newsletter: { frequency: 'immediate', subscribable: true },
        slug: `mails-${stamp}`,
        title: 'Mails',
      } as never,
      overrideAccess: true,
    })
    const post = await payload.create({
      collection: 'posts',
      data: {
        _status: 'published',
        categories: [category.id],
        slug: `mailed-${stamp}`,
        title: `Mailed ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const issues = await payload.find({
      collection: 'issues',
      depth: 0,
      overrideAccess: true,
      where: { 'source.value': { equals: post.id } },
    })
    expect(issues.totalDocs).toBe(1)
  })

  it('holds the options it was given, with defaults for the rest', () => {
    const options = getSubscriptionOptions(payload)
    expect(options.collections.map(({ slug }) => slug)).toEqual(['posts'])
    expect(options.replyTo).toBe('replies@standalone.test')
    expect(options.webhook.secret).toBe(
      'whsec_cml2ZXJzaWRlIHN0YW5kYWxvbmUga2V5',
    )
    expect(options.cancelWindowMinutes).toBe(15)
    expect(options.slugMap.tags).toBe('categories')
    expect(options.collections[0]?.tagsField).toBe('categories')
    const asking = (user: unknown) => ({
      req: { payload, user: user as never },
    })
    expect(options.access.readIssues(asking({ id: 1 }))).toBe(true)
    expect(options.access.readIssues(asking(null))).toBe(false)
  })

  it('mounts the provider webhook as its own endpoint, verified against the secret it was given', async () => {
    expect(
      payload.config.endpoints.map(({ method, path }) => `${method} ${path}`),
    ).toContain(`post ${RESEND_WEBHOOK_PATH}`)

    const email = `bounced-${Date.now()}@standalone.test`
    const body = JSON.stringify({
      created_at: '2026-09-26T00:00:00.000Z',
      data: { email_id: 'em_1', to: [email] },
      type: 'email.bounced',
    })
    // One moment for the signature and its header: two clocks read a
    // second apart would sign one time and send another.
    const sentAt = new Date(Math.floor(Date.now() / 1000) * 1000)
    const request = (signature: string) =>
      ({
        headers: new Headers({
          'svix-id': 'msg_1',
          'svix-signature': signature,
          'svix-timestamp': String(sentAt.getTime() / 1000),
        }),
        payload,
        text: async () => body,
      }) as unknown as PayloadRequest
    const signed = new Webhook(
      getSubscriptionOptions(payload).webhook.secret,
    ).sign('msg_1', sentAt, body)

    const forged = await resendWebhookEndpoint.handler(request('v1,forged'))
    expect(forged.status).toBe(400)

    const accepted = await resendWebhookEndpoint.handler(request(signed))
    expect(accepted.status).toBe(200)
    const suppressed = await payload.find({
      collection: 'suppressions',
      where: { email: { equals: email } },
      overrideAccess: true,
    })
    expect(suppressed.docs.map((doc) => doc.reason)).toEqual(['bounced'])

    // A transient bounce, a full mailbox, blocks nothing.
    const full = `full-${Date.now()}@standalone.test`
    const transient = JSON.stringify({
      data: { bounce: { type: 'Transient' }, email_id: 'em_2', to: [full] },
      type: 'email.bounced',
    })
    const sentAgain = new Date(Math.floor(Date.now() / 1000) * 1000)
    const again = await resendWebhookEndpoint.handler({
      headers: new Headers({
        'svix-id': 'msg_2',
        'svix-signature': new Webhook(
          getSubscriptionOptions(payload).webhook.secret,
        ).sign('msg_2', sentAgain, transient),
        'svix-timestamp': String(sentAgain.getTime() / 1000),
      }),
      payload,
      text: async () => transient,
    } as unknown as PayloadRequest)
    expect(again.status).toBe(200)
    const kept = await payload.count({
      collection: 'suppressions',
      where: { email: { equals: full } },
      overrideAccess: true,
    })
    expect(kept.totalDocs).toBe(0)
  })

  it('answers a verified event whose recipients are not a list with 200, suppressing nobody', async () => {
    const messageId = 'msg_not_a_list'
    const address = `not-a-list-${Date.now()}@standalone.test`
    const body = JSON.stringify({
      data: { email_id: 'em_not_a_list', to: address },
      type: 'email.bounced',
    })
    const sentAt = new Date(Math.floor(Date.now() / 1000) * 1000)
    const answer = await resendWebhookEndpoint.handler({
      headers: new Headers({
        'svix-id': messageId,
        'svix-signature': new Webhook(
          getSubscriptionOptions(payload).webhook.secret,
        ).sign(messageId, sentAt, body),
        'svix-timestamp': String(sentAt.getTime() / 1000),
      }),
      payload,
      text: async () => body,
    } as unknown as PayloadRequest)

    expect(answer.status).toBe(200)
    const suppressed = await payload.count({
      collection: 'suppressions',
      where: { email: { equals: address } },
      overrideAccess: true,
    })
    expect(suppressed.totalDocs).toBe(0)
  })

  it('records an address Resend suppressed on its own list, so the site stops mailing it', async () => {
    const messageId = 'msg_suppressed'
    const address = `suppressed-${Date.now()}@standalone.test`
    const body = JSON.stringify({
      created_at: '2026-12-01T00:00:00.000Z',
      data: {
        email_id: 'em_suppressed',
        suppressed: {
          message: 'On the account-level suppression list',
          type: 'OnAccountSuppressionList',
        },
        to: [address],
      },
      type: 'email.suppressed',
    })
    const sentAt = new Date(Math.floor(Date.now() / 1000) * 1000)
    const answer = await resendWebhookEndpoint.handler({
      headers: new Headers({
        'svix-id': messageId,
        'svix-signature': new Webhook(
          getSubscriptionOptions(payload).webhook.secret,
        ).sign(messageId, sentAt, body),
        'svix-timestamp': String(sentAt.getTime() / 1000),
      }),
      payload,
      text: async () => body,
    } as unknown as PayloadRequest)

    expect(answer.status).toBe(200)
    const suppressed = await payload.find({
      collection: 'suppressions',
      overrideAccess: true,
      where: { email: { equals: address } },
    })
    expect(suppressed.docs.map((doc) => doc.reason)).toEqual(['bounced'])
  })

  it('lets a signed-in user read issues and refuses a visitor, by the fallback predicate', async () => {
    const read = collection('issues').access?.read
    expect(read).toBeDefined()
    const req = (user: unknown) =>
      ({ payload, user }) as unknown as Parameters<
        NonNullable<typeof read>
      >[0]['req']
    expect(await read!({ req: req({ id: 'someone' }), slug: 'issues' })).toBe(
      true,
    )
    expect(await read!({ req: req(null), slug: 'issues' })).toBe(false)
  })
})
