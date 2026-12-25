import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  commitTransaction,
  createPayloadRequest,
  getPayload,
  initTransaction,
  type Payload,
} from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { getMessagingOptions, resendBulk } from '@pravahaone/payload-messaging'
import { getSiteTimezone } from '@pravahaone/shared'
import { lockRow } from '@pravahaone/shared/payload'

import config, { AUTHOR_DOMAIN, STAFF_DOMAIN } from '../../dev/payload.config'
import { getLatestDigestSlot } from '../../src/digests/digest-schedule'
import { cancelIssueEndpoint } from '../../src/issues/cancel-endpoint'
import { scheduleIssue } from '../../src/issues/create-issue'
import { countRecipientsUntil } from '../../src/issues/recipients'
import { resumeIssueEndpoint } from '../../src/issues/resume-endpoint'
import { getHardSuppression } from '../../src/lib/suppress'
import { hashToken, createUnsubscribeToken } from '../../src/lib/tokens'
import { getSubscriptionOptions } from '../../src/options'
import { CONFIRM_PATH } from '../../src/paths'
import { sendConfirmationRequest } from '../../src/subscribers/confirmation-request'
import { getSubscribableTags } from '../../src/subscribers/consent-fields'
import { unsubscribeRedirectEndpoint } from '../../src/subscribers/endpoints/unsubscribe-redirect'

/**
 * The plugin with the account model and delivery, in a site that is not
 * Pravaha, against a real database: what `subscriptionPlugin()` installs and
 * does. Staff and authors are decided by address, as the site decides them.
 */

let payload: Payload

/** The least a post body can be. */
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

/** A tag people subscribe to, mailing on publish. */
const immediateTag = (mark: string) =>
  payload.create({
    collection: 'tags',
    data: {
      title: `int-${mark} tag`,
      slug: `int-${mark}-tag`,
      newsletter: { subscribable: true, frequency: 'immediate' },
    } as never,
    overrideAccess: true,
  }) as Promise<{ id: string; slug: string }>

/** The send of an issue, run once as the queue runs it. */
const runSend = async (issueId: string) => {
  const job = await payload.jobs.queue({
    input: { issueId },
    overrideAccess: true,
    task: 'subscriptionSendIssue',
  } as never)
  await payload.jobs.runByID({ id: job.id, overrideAccess: true })
}

/** A message as a send hands it to the bulk mailer. */
type Caught = { html: string; text: string; to: string; unsubscribeUrl: string }

/** What a send hands its mailer, caught, with the sender and mailer put back after. */
const catchingMailings = async (
  work: (sent: string[]) => Promise<void>,
  caught: Caught[] = [],
): Promise<string[]> => {
  const mail = getMessagingOptions(payload).mail as {
    bulk?: unknown
    sender: { address?: string }
  }
  const { bulk } = mail
  const { address } = mail.sender
  const sent: string[] = []
  mail.sender.address = 'news@pravaha-int.org'
  mail.bulk = {
    batchMax: 100,
    name: 'int',
    sendBatch: async ({ messages }: { messages: Caught[] }) => {
      sent.push(...messages.map((message) => message.to))
      caught.push(...messages)
      return { accepted: messages.map((message) => message.to) }
    },
  }
  try {
    await work(sent)
  } finally {
    mail.bulk = bulk
    mail.sender.address = address
  }
  return sent
}

/** One of the subscribers endpoints, called as `user` or as a visitor. */
const callSubscribers = async (
  method: 'get' | 'post',
  path: string,
  data?: Record<string, unknown>,
  user?: unknown,
): Promise<Response> => {
  const endpoint = (
    payload.collections.subscribers!.config.endpoints || []
  ).find((candidate) => candidate.method === method && candidate.path === path)!
  const req = await createPayloadRequest({
    payload,
    ...(user
      ? { user: { ...(user as object), collection: 'users' } as never }
      : {}),
  })
  if (data) Object.assign(req, { data })
  return (await endpoint.handler(req)) as Response
}

/** Queued mail, sent as the scheduled run sends it. */
const sendQueuedMail = () =>
  payload.jobs.run({ overrideAccess: true, queue: 'mail' })

/** Work the subscribe form left for after its answer, while answers are held. */
const afterAnswers: (() => Promise<void>)[] = []

/** Runs the work held for after the answers, as Next's `after` would. */
const runSubscribes = async () => {
  while (afterAnswers.length > 0) await afterAnswers.shift()!()
}

/** Runs `work` with every after-answer task held in `afterAnswers`. */
const holdingAnswers = async (work: () => Promise<void>) => {
  const mail = getMessagingOptions(payload).mail as {
    afterResponse?: (task: () => Promise<void>) => void
  }
  const { afterResponse } = mail
  mail.afterResponse = (task) => void afterAnswers.push(task)
  try {
    await work()
  } finally {
    mail.afterResponse = afterResponse
  }
}

/** The messages a spied `sendEmail` was given for one address. */
const mailTo = (spy: { mock: { calls: unknown[][] } }, to: string) =>
  spy.mock.calls
    .map(([message]) => message as { text?: string; to?: string })
    .filter((message) => message.to === to)

/** The digest collection, run once as the hourly schedule runs it. */
const collectDigests = async () => {
  const job = await payload.jobs.queue({
    input: {},
    overrideAccess: true,
    task: 'subscriptionCollectDigests',
  })
  await payload.jobs.runByID({ id: job.id, overrideAccess: true })
}

/** Moves a post's first publish to `minutes` before the latest daily digest slot. */
const publishedBeforeSlot = async (id: string, minutes: number) => {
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
        firstPublishedAt: new Date(
          slot.getTime() - minutes * 60_000,
        ).toISOString(),
      },
    } as never,
    id,
    overrideAccess: true,
  })
}

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('subscription()', () => {
  it('installs its collections, unversioned', () => {
    for (const slug of ['issues', 'subscribers', 'suppressions'] as const) {
      expect(payload.collections[slug], slug).toBeDefined()
      expect(payload.collections[slug]!.config.versions, slug).toBeFalsy()
    }
  })

  it('keeps the consent record on subscribers, linked to an account, and adds nothing to users', () => {
    const names = (slug: 'subscribers' | 'users') =>
      payload.collections[slug]!.config.fields.map((field) =>
        fieldAffectsData(field) ? field.name : '',
      )
    expect(names('subscribers')).toEqual(
      expect.arrayContaining(['account', 'email', 'subscriptions']),
    )
    // The unsubscribe link is signed, never stored.
    expect(names('subscribers')).not.toContain('unsubscribeToken')
    expect(names('users')).not.toContain('subscriptions')
  })

  it('adds the subscriber endpoints to the subscribers collection', () => {
    const endpoints = payload.collections.subscribers!.config.endpoints
    const paths = (Array.isArray(endpoints) ? endpoints : []).map(
      (endpoint) => `${endpoint.method.toUpperCase()} ${endpoint.path}`,
    )
    expect(paths).toEqual(
      expect.arrayContaining([
        'POST /subscribe',
        'POST /confirm-subscription',
        'POST /unsubscribe',
        'GET /unsubscribe',
        'GET /preferences',
        'POST /preferences',
      ]),
    )
  })

  it('registers the send job and the hourly digest collection', () => {
    const tasks = payload.config.jobs.tasks ?? []
    expect(tasks.map((task) => task.slug)).toEqual(
      expect.arrayContaining([
        'subscriptionSendIssue',
        'subscriptionCollectDigests',
      ]),
    )
    const digests = tasks.find(
      (task) => task.slug === 'subscriptionCollectDigests',
    )
    expect(digests?.schedule?.[0]?.cron).toBe('0 0 * * * *')
  })

  it('extends the tags with the subscription fields and the listed collections with the newsletter group', () => {
    const names = (slug: 'posts' | 'tags') =>
      payload.collections[slug]!.config.fields.map((field) =>
        fieldAffectsData(field) ? field.name : '',
      )
    expect(names('tags')).toContain('newsletter')
    expect(names('posts')).toContain('newsletter')
  })
})

describe('publishing as the send', () => {
  const stamp = Date.now()
  let tagId: string
  let postId: string

  afterAll(async () => {
    await payload.delete({
      collection: 'issues',
      where: { title: { like: `int-${stamp}` } },
      overrideAccess: true,
    })
    if (postId) {
      await payload.delete({
        collection: 'posts',
        id: postId,
        overrideAccess: true,
      })
    }
    if (tagId) {
      await payload.delete({
        collection: 'tags',
        id: tagId,
        overrideAccess: true,
      })
    }
  })

  it('records one scheduled issue on the first publish, and none for later edits', async () => {
    const tag = await payload.create({
      collection: 'tags',
      data: {
        title: `int-${stamp} tag`,
        slug: `int-${stamp}-tag`,
        newsletter: { subscribable: true, frequency: 'immediate' },
      } as never,
      overrideAccess: true,
    })
    tagId = tag.id

    const draft = await payload.create({
      collection: 'posts',
      data: {
        title: `int-${stamp} post`,
        slug: `int-${stamp}-post`,
        content: body('Hello, subscribers.'),
        tags: [tagId],
        _status: 'draft',
      } as never,
      overrideAccess: true,
    })
    postId = draft.id

    const issuesFor = () =>
      payload.find({
        collection: 'issues',
        where: { 'source.value': { equals: postId } },
        depth: 0,
        overrideAccess: true,
      })

    expect((await issuesFor()).totalDocs).toBe(0)

    const before = Date.now()
    const published = await payload.update({
      collection: 'posts',
      id: postId,
      data: { _status: 'published' } as never,
      overrideAccess: true,
    })
    expect(
      (published as { newsletter?: { firstPublishedAt?: string } }).newsletter
        ?.firstPublishedAt,
    ).toBeTruthy()

    const first = await issuesFor()
    expect(first.totalDocs).toBe(1)
    const issue = first.docs[0]!
    expect(issue.status).toBe('scheduled')
    expect(issue.kind).toBe('publish')
    expect(issue.tags).toEqual([tagId])
    const sendAt = new Date(issue.sendAt!).getTime()
    expect(sendAt - before).toBeGreaterThanOrEqual(14 * 60_000)
    expect(sendAt - before).toBeLessThanOrEqual(16 * 60_000)

    await payload.update({
      collection: 'posts',
      id: postId,
      data: { title: `int-${stamp} post, corrected` } as never,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'posts',
      id: postId,
      data: { _status: 'draft' } as never,
      draft: true,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'posts',
      id: postId,
      data: { _status: 'published' } as never,
      overrideAccess: true,
    })
    expect((await issuesFor()).totalDocs).toBe(1)
  })

  it('records no issue, so mails nothing, for a publish that asks for no side effects', async () => {
    const post = await payload.create({
      collection: 'posts',
      context: { disableSideEffects: true },
      data: {
        title: `int-${stamp} quiet`,
        slug: `int-${stamp}-quiet`,
        content: body('Loaded, not sent.'),
        tags: [tagId],
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    const issues = await payload.find({
      collection: 'issues',
      where: { 'source.value': { equals: post.id } },
      depth: 0,
      overrideAccess: true,
    })
    expect(issues.totalDocs).toBe(0)
  })

  it('does not record an issue for a document that publishes to the site only', async () => {
    const post = await payload.create({
      collection: 'posts',
      data: {
        title: `int-${stamp} web only`,
        slug: `int-${stamp}-web-only`,
        content: body('Site only.'),
        tags: [tagId],
        newsletter: { visibility: 'web' },
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    const issues = await payload.find({
      collection: 'issues',
      where: { 'source.value': { equals: post.id } },
      depth: 0,
      overrideAccess: true,
    })
    expect(issues.totalDocs).toBe(0)
    await payload.delete({
      collection: 'posts',
      id: post.id,
      overrideAccess: true,
    })
  })

  it('hides an email-only document from readers who are not staff', async () => {
    const post = await payload.create({
      collection: 'posts',
      data: {
        title: `int-${stamp} email only`,
        slug: `int-${stamp}-email-only`,
        content: body('Email only.'),
        tags: [tagId],
        newsletter: { visibility: 'email' },
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    const anonymous = await payload.find({
      collection: 'posts',
      where: { id: { equals: post.id } },
      depth: 0,
      overrideAccess: false,
    })
    expect(anonymous.totalDocs).toBe(0)
    const staff = await payload.find({
      collection: 'posts',
      where: { id: { equals: post.id } },
      depth: 0,
      overrideAccess: true,
    })
    expect(staff.totalDocs).toBe(1)
    await payload.delete({
      collection: 'issues',
      where: { 'source.value': { equals: post.id } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'posts',
      id: post.id,
      overrideAccess: true,
    })
  })
})

describe('subscriptions', () => {
  const stamp = `${Date.now().toString(36)}u`
  const password = 'int-test-password-1'
  let tag: { id: string; slug: string }

  beforeAll(async () => {
    tag = await payload.create({
      collection: 'tags',
      data: {
        title: `int-${stamp} tag`,
        slug: `int-${stamp}-tag`,
        newsletter: { subscribable: true, frequency: 'immediate' },
      } as never,
      overrideAccess: true,
    })
  })

  /** One of the subscribers endpoints, called as `user` or as a visitor. */
  const call = async (
    method: 'get' | 'post',
    path: string,
    data?: Record<string, unknown>,
    user?: unknown,
  ): Promise<Response> => {
    const endpoint = (
      payload.collections.subscribers!.config.endpoints || []
    ).find(
      (candidate) => candidate.method === method && candidate.path === path,
    )!
    const req = await createPayloadRequest({
      payload,
      ...(user
        ? { user: { ...(user as object), collection: 'users' } as never }
        : {}),
    })
    if (data) Object.assign(req, { data })
    return (await endpoint.handler(req)) as Response
  }

  const rowAt = async (email: string) =>
    (
      await payload.find({
        collection: 'subscribers',
        depth: 0,
        overrideAccess: true,
        showHiddenFields: true,
        where: { email: { equals: email } },
      })
    ).docs[0]

  const account = (email: string, data: Record<string, unknown> = {}) =>
    payload.create({
      collection: 'users',
      data: { email, name: 'Member', password, ...data } as never,
      overrideAccess: true,
    })

  /** Mail stopped at the transport, and what it would have sent. */
  const muted = () =>
    vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined as never)

  it('answers every address before doing anything for it', async () => {
    const mailable = `same-open-${stamp}@pravaha-int.org`
    const suppressed = `same-held-${stamp}@pravaha-int.org`
    const restricted = `same-minor-${stamp}@pravaha-int.org`
    await payload.create({
      collection: 'suppressions',
      data: { email: suppressed, reason: 'manual' } as never,
      overrideAccess: true,
    })
    await account(restricted, { minorRestrictedAt: new Date().toISOString() })
    const addresses = [mailable, suppressed, restricted]
    const sent = muted()
    try {
      await holdingAnswers(async () => {
        for (const email of addresses) {
          expect(
            (await call('post', '/subscribe', { email, tags: [tag.slug] }))
              .status,
          ).toBe(200)
        }
      })
      // Every answer came before any work, and every address left one task.
      for (const email of addresses) expect(await rowAt(email)).toBeUndefined()
      expect(afterAnswers).toHaveLength(addresses.length)

      await runSubscribes()
      await sendQueuedMail()
      expect(await rowAt(mailable)).toBeDefined()
      expect(mailTo(sent, mailable)).toHaveLength(1)
      expect(await rowAt(suppressed)).toBeUndefined()
      expect(await rowAt(restricted)).toBeUndefined()
    } finally {
      sent.mockRestore()
    }
  })

  it('subscribes in the request where the site runs nothing after the answer', async () => {
    const email = `no-after-${stamp}@pravaha-int.org`
    const sent = muted()
    try {
      const mail = getMessagingOptions(payload).mail as {
        afterResponse?: unknown
      }
      expect(mail.afterResponse).toBeUndefined()
      await call('post', '/subscribe', { email, tags: [tag.slug] })
      // No scheduled run of the job queue in between.
      expect(await rowAt(email)).toBeDefined()
    } finally {
      sent.mockRestore()
    }
  })

  it('subscribes an address with no account, and confirms it by the link', async () => {
    const email = `Form-${stamp}@Pravaha-Int.org`
    const sent = muted()
    let mailed: string | undefined
    try {
      const asked = await call('post', '/subscribe', {
        email,
        locale: 'es',
        name: 'Form',
        tags: [tag.slug],
      })
      await runSubscribes()
      expect(asked.status).toBe(200)
      await sendQueuedMail()
      const messages = mailTo(sent, email.toLowerCase())
      expect(messages).toHaveLength(1)
      mailed = /token=([^&\s"]+)/.exec(String(messages[0]?.text))?.[1]
    } finally {
      sent.mockRestore()
    }
    const address = email.toLowerCase()
    const row = (await rowAt(address))!
    expect(row).toMatchObject({ name: 'Form', preferredLocale: 'es' })
    expect(row.subscriptions?.[0]?.status).toBe('pending')
    // What the person was shown: the notice's version and the page's language.
    expect(row.subscriptions?.[0]).toMatchObject({
      locale: 'es',
      noticeVersion: '2.1',
    })
    // Only the hash of the mailed token is stored.
    const token = decodeURIComponent(mailed!)
    expect(row.confirmationTokenHash).toBe(hashToken(token))
    expect(
      (
        await payload.count({
          collection: 'users',
          overrideAccess: true,
          where: { email: { equals: address } },
        })
      ).totalDocs,
    ).toBe(0)

    const confirmed = await call('post', '/confirm-subscription', {
      locale: 'en',
      token,
    })
    expect(confirmed.status).toBe(200)
    const after = (await rowAt(address))!
    expect(after.subscriptions?.[0]?.status).toBe('subscribed')
    expect(after.subscriptions?.[0]?.confirmedAt).toBeTruthy()
    expect(after.preferredLocale).toBe('en')
    expect(after.confirmationTokenHash ?? null).toBeNull()

    // The unsubscribe link is signed, not stored: a forged one changes
    // nothing, and the one mailed unsubscribes.
    const forged = `${after.id}.${'A'.repeat(22)}`
    expect((await call('post', '/unsubscribe', { token: forged })).status).toBe(
      200,
    )
    expect((await rowAt(address))!.subscriptions?.[0]?.status).toBe(
      'subscribed',
    )
    await call('post', '/unsubscribe', {
      token: createUnsubscribeToken(payload.secret, after.id),
    })
    expect((await rowAt(address))!.subscriptions?.[0]?.status).toBe(
      'unsubscribed',
    )
  })

  it('subscribes only from an account where one is required, and still confirms and unsubscribes by the link', async () => {
    const email = `needs-account-${stamp}@pravaha-int.org`
    const sent = muted()
    const options = getSubscriptionOptions(payload)
    options.requireAccount = true
    try {
      await holdingAnswers(async () => {
        await expect(
          call('post', '/subscribe', { email, tags: [tag.slug] }),
        ).rejects.toMatchObject({
          data: { refusal: { key: 'subscription.refusals.signInRequired' } },
          status: 401,
        })
      })
      // Nothing stored, nothing mailed and nothing left to do after it.
      expect(afterAnswers).toHaveLength(0)
      await sendQueuedMail()
      expect(await rowAt(email)).toBeUndefined()
      expect(mailTo(sent, email)).toHaveLength(0)

      const member = await account(email)
      const asked = await call(
        'post',
        '/subscribe',
        { email, tags: [tag.slug] },
        member,
      )
      expect(asked.status).toBe(200)
      await sendQueuedMail()
      const [message] = mailTo(sent, email)
      const token = /token=([^&\s"]+)/.exec(String(message?.text))![1]!
      await call('post', '/confirm-subscription', {
        token: decodeURIComponent(token),
      })
      const row = (await rowAt(email))!
      expect(row.subscriptions?.[0]?.status).toBe('subscribed')
      await call('post', '/unsubscribe', {
        token: createUnsubscribeToken(payload.secret, row.id),
      })
      expect((await rowAt(email))!.subscriptions?.[0]?.status).toBe(
        'unsubscribed',
      )
    } finally {
      options.requireAccount = false
      sent.mockRestore()
    }
  })

  it('lets no request set a confirmation token, or when and where the person asked', async () => {
    const staff = await account(`staff-forge-${stamp}${STAFF_DOMAIN}`)
    const email = `forged-${stamp}@pravaha-int.org`
    const req = await createPayloadRequest({
      payload,
      user: { ...staff, collection: 'users' } as never,
    })
    const created = await payload.create({
      collection: 'subscribers',
      data: {
        email,
        subscriptions: [
          {
            requestedAt: '2020-01-01T00:00:00.000Z',
            source: 'forged',
            tag: tag.id,
          },
        ],
        confirmationTokenHash: hashToken('chosen-by-staff'),
        confirmationExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
      } as never,
      overrideAccess: false,
      req,
    })
    expect(created.subscriptions?.[0]).toMatchObject({ status: 'pending' })
    expect(created.subscriptions?.[0]?.requestedAt ?? null).toBeNull()
    expect(
      (created.subscriptions?.[0] as { source?: null | string })?.source ??
        null,
    ).toBeNull()
    await expect(
      call('post', '/confirm-subscription', { token: 'chosen-by-staff' }),
    ).rejects.toMatchObject({ status: 400 })

    await payload.update({
      collection: 'subscribers',
      data: {
        confirmationTokenHash: hashToken('set-by-staff'),
        confirmationExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
      } as never,
      id: created.id,
      overrideAccess: false,
      req,
    })
    await expect(
      call('post', '/confirm-subscription', { token: 'set-by-staff' }),
    ).rejects.toMatchObject({ status: 400 })
    expect((await rowAt(email))!.subscriptions?.[0]?.status).toBe('pending')
  })

  it('lets no request mark an address subscribed or write its consent evidence', async () => {
    const staff = await account(`staff-consent-${stamp}${STAFF_DOMAIN}`)
    const email = `by-hand-${stamp}@pravaha-int.org`
    const req = await createPayloadRequest({
      payload,
      user: { ...staff, collection: 'users' } as never,
    })
    const created = await payload.create({
      collection: 'subscribers',
      data: {
        email,
        subscriptions: [
          {
            confirmedAt: new Date().toISOString(),
            noticeVersion: 'forged',
            status: 'subscribed',
            tag: tag.id,
          },
        ],
      } as never,
      overrideAccess: false,
      req,
    })
    expect(created.subscriptions?.[0]).toMatchObject({ status: 'pending' })
    expect(created.subscriptions?.[0]?.confirmedAt ?? null).toBeNull()
    expect(
      (created.subscriptions?.[0] as { noticeVersion?: null | string })
        ?.noticeVersion ?? null,
    ).toBeNull()

    const updated = await payload.update({
      collection: 'subscribers',
      data: {
        subscriptions: [
          {
            ...created.subscriptions![0],
            confirmedAt: new Date().toISOString(),
            status: 'subscribed',
          },
        ],
      } as never,
      id: created.id,
      overrideAccess: false,
      req,
    })
    expect(updated.subscriptions?.[0]).toMatchObject({ status: 'pending' })
    expect(updated.subscriptions?.[0]?.confirmedAt ?? null).toBeNull()

    // When and where the person asked, and when they left, stay as written.
    const asked = updated.subscriptions![0]!
    const moved = await payload.update({
      collection: 'subscribers',
      data: {
        subscriptions: [
          {
            ...asked,
            requestedAt: '2020-01-01T00:00:00.000Z',
            source: 'forged-form',
            unsubscribedAt: '2020-01-02T00:00:00.000Z',
          },
        ],
      } as never,
      id: created.id,
      overrideAccess: false,
      req,
    })
    const row = moved.subscriptions![0]! as Record<string, unknown>
    expect(row.requestedAt ?? null).toBe(asked.requestedAt ?? null)
    expect(row.source ?? null).toBe(
      (asked as { source?: null | string }).source ?? null,
    )
    expect(row.unsubscribedAt ?? null).toBeNull()
  })

  it('neither subscribes nor confirms an address whose account is restricted', async () => {
    const email = `restricted-${stamp}@pravaha-int.org`
    await account(email, { minorRestrictedAt: new Date().toISOString() })
    const sent = muted()
    try {
      const asked = await call('post', '/subscribe', {
        email,
        tags: [tag.slug],
      })
      await runSubscribes()
      expect(asked.status).toBe(200)
      expect(sent).not.toHaveBeenCalled()
    } finally {
      sent.mockRestore()
    }
    expect(await rowAt(email)).toBeUndefined()

    // A link mailed before the restriction no longer confirms.
    const token = `restricted-${stamp}`
    await payload.create({
      collection: 'subscribers',
      data: {
        confirmationExpiresAt: new Date(Date.now() + 60_000).toISOString(),
        confirmationTokenHash: hashToken(token),
        email,
        subscriptions: [{ status: 'pending', tag: tag.id }],
      } as never,
      overrideAccess: true,
    })
    await expect(
      call('post', '/confirm-subscription', { token }),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('mails an account’s confirmation in its own language, not the page’s', async () => {
    const email = `spanish-${stamp}@pravaha-int.org`
    await account(email, { name: 'Hablante', preferredLocale: 'es' })
    const sent = muted()
    try {
      const asked = await call('post', '/subscribe', {
        email,
        locale: 'en',
        tags: [tag.slug],
      })
      await runSubscribes()
      expect(asked.status).toBe(200)
      await sendQueuedMail()
      const [message] = mailTo(sent, email)
      // Opened where the account is signed in, the page keeps its token.
      expect(message?.text).toContain(`/es${CONFIRM_PATH}?token=`)
    } finally {
      sent.mockRestore()
    }
  })

  it('lets a member keep the row at their verified address and links it; an unverified address claims none', async () => {
    // Subscribed by the form before the account existed.
    const email = `member-${stamp}@pravaha-int.org`
    await payload.create({
      collection: 'subscribers',
      data: {
        email,
        subscriptions: [{ status: 'subscribed', tag: tag.id }],
      },
      overrideAccess: true,
    })
    const member = await account(email, { emailVerified: true })
    const read = await (
      await call('get', '/preferences', undefined, member)
    ).json()
    expect(read.subscriptions).toEqual([{ status: 'subscribed', tag: tag.id }])
    expect(
      (await call('post', '/preferences', { tags: [] }, member)).status,
    ).toBe(200)
    const left = (await rowAt(email))!
    expect(left.subscriptions?.[0]?.status).toBe('unsubscribed')
    expect(left.account).toBe(member.id)

    const held = `unverified-${stamp}@pravaha-int.org`
    await payload.create({
      collection: 'subscribers',
      data: {
        email: held,
        subscriptions: [{ status: 'subscribed', tag: tag.id }],
      },
      overrideAccess: true,
    })
    const unverified = await account(held, { emailVerified: false })
    expect(
      (await (await call('get', '/preferences', undefined, unverified)).json())
        .subscriptions,
    ).toEqual([])
    const refused = await (
      await call('post', '/preferences', { tags: [tag.slug] }, unverified)
    ).json()
    expect(refused.blockedTags).toEqual([tag.slug])
    expect((await rowAt(held))!.account ?? null).toBeNull()

    // A member with no row gets one, linked, pending its confirmation.
    const fresh = await account(`fresh-${stamp}@pravaha-int.org`, {
      emailVerified: true,
    })
    const sent = muted()
    try {
      await call('post', '/preferences', { tags: [tag.slug] }, fresh)
      await sendQueuedMail()
      expect(mailTo(sent, `fresh-${stamp}@pravaha-int.org`)).toHaveLength(1)
    } finally {
      sent.mockRestore()
    }
    expect(await rowAt(`fresh-${stamp}@pravaha-int.org`)).toMatchObject({
      account: fresh.id,
      subscriptions: [expect.objectContaining({ status: 'pending' })],
    })

    // An unverified member with no row gets one pending at the address,
    // linked to no account: whoever owns the mailbox confirms it.
    const claimed = `claimed-${stamp}@pravaha-int.org`
    const stranger = await account(claimed, { emailVerified: false })
    const quiet = muted()
    try {
      await call('post', '/preferences', { tags: [tag.slug] }, stranger)
    } finally {
      quiet.mockRestore()
    }
    expect((await rowAt(claimed))?.account ?? null).toBeNull()
  })

  it('moves a row with its account’s address, unsubscribes a memorialized account’s, deletes an erased one’s and skips a closed one’s', async () => {
    const email = `life-${stamp}@pravaha-int.org`
    const living = await account(email, { emailVerified: true })
    await payload.create({
      collection: 'subscribers',
      data: {
        account: living.id,
        email,
        subscriptions: [{ status: 'subscribed', tag: tag.id }],
      },
      overrideAccess: true,
    })
    const moved = `moved-${stamp}@pravaha-int.org`
    const sent = muted()
    try {
      await payload.update({
        collection: 'users',
        data: { email: moved } as never,
        id: living.id,
        overrideAccess: true,
      })
    } finally {
      sent.mockRestore()
    }
    expect(await rowAt(email)).toBeUndefined()
    expect((await rowAt(moved))!.subscriptions?.[0]?.status).toBe('subscribed')

    await payload.update({
      collection: 'users',
      data: { memorializedAt: new Date().toISOString() } as never,
      id: living.id,
      overrideAccess: true,
    })
    expect((await rowAt(moved))!.subscriptions?.[0]?.status).toBe(
      'unsubscribed',
    )

    const leaving = `erased-${stamp}@pravaha-int.org`
    const erased = await account(leaving)
    await payload.create({
      collection: 'subscribers',
      data: {
        account: erased.id,
        email: leaving,
        subscriptions: [{ status: 'subscribed', tag: tag.id }],
      },
      overrideAccess: true,
    })
    // An old reminder that left the person out, beside someone else.
    const reminder = await payload.create({
      collection: 'issues',
      data: {
        except: {
          accounts: [String(erased.id), 'someone-else'],
          emails: [leaving, `else-${stamp}@pravaha-int.org`],
        },
        kind: 'reminder',
        status: 'sent',
        tags: [tag.id],
        title: `int-${stamp} reminder`,
      } as never,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'users',
      data: { erasedAt: new Date().toISOString() } as never,
      id: erased.id,
      overrideAccess: true,
    })
    expect(await rowAt(leaving)).toBeUndefined()
    expect(
      (
        await payload.findByID({
          collection: 'issues',
          id: reminder.id,
          overrideAccess: true,
        })
      ).except,
    ).toEqual({
      accounts: ['someone-else'],
      emails: [`else-${stamp}@pravaha-int.org`],
    })
    const suppressed = await payload.find({
      collection: 'suppressions',
      overrideAccess: true,
      where: { email: { in: [moved, leaving] } },
    })
    expect(
      Object.fromEntries(suppressed.docs.map((row) => [row.email, row.reason])),
    ).toEqual({ [leaving]: 'erased', [moved]: 'manual' })

    // A closed account's row is skipped while the account is in the trash.
    const closing = `closed-${stamp}@pravaha-int.org`
    const closed = await account(closing)
    await payload.create({
      collection: 'subscribers',
      data: {
        account: closed.id,
        email: closing,
        subscriptions: [{ status: 'subscribed', tag: tag.id }],
      },
      overrideAccess: true,
    })
    const counted = async () =>
      (await countRecipientsUntil({ payload, tagIds: [tag.id] })).total
    const before = await counted()
    await payload.update({
      collection: 'users',
      data: { deletedAt: new Date().toISOString() } as never,
      id: closed.id,
      overrideAccess: true,
    })
    expect(await counted()).toBe(before - 1)
  })
})

describe('digests', () => {
  const stamp = Date.now()
  let tagId: string
  const postIds: string[] = []

  afterAll(async () => {
    await payload.delete({
      collection: 'issues',
      where: { kind: { equals: 'digest' } },
      overrideAccess: true,
    })
    for (const id of postIds) {
      await payload.delete({ collection: 'posts', id, overrideAccess: true })
    }
    if (tagId) {
      await payload.delete({
        collection: 'tags',
        id: tagId,
        overrideAccess: true,
      })
    }
  })

  it('collects what published under a daily tag into one issue, once per slot', async () => {
    const tag = await payload.create({
      collection: 'tags',
      data: {
        title: `int-${stamp} daily`,
        slug: `int-${stamp}-daily`,
        newsletter: { subscribable: true, frequency: 'daily' },
      } as never,
      overrideAccess: true,
    })
    tagId = tag.id

    for (const [title, visibility] of [
      ['First of the day', 'both'],
      ['Only by mail', 'email'],
    ] as const) {
      const post = await payload.create({
        collection: 'posts',
        data: {
          title: `int-${stamp} ${title}`,
          slug: `int-${stamp}-${title.toLowerCase().replace(/\s+/g, '-')}`,
          content: body(`${title}, in full.`),
          tags: [tagId],
          newsletter: { visibility },
          _status: 'published',
        } as never,
        overrideAccess: true,
      })
      postIds.push(post.id)
    }

    // Publishing under a digest tag records no issue of its own.
    const perPost = await payload.find({
      collection: 'issues',
      where: { 'source.value': { in: postIds } },
      depth: 0,
      overrideAccess: true,
    })
    expect(perPost.totalDocs).toBe(0)

    // Published before the latest slot, which is what a digest collects.
    for (const [index, id] of postIds.entries()) {
      await publishedBeforeSlot(id, postIds.length - index)
    }

    const run = async () => {
      const job = await payload.jobs.queue({
        task: 'subscriptionCollectDigests',
        input: {},
        overrideAccess: true,
      })
      await payload.jobs.runByID({ id: job.id, overrideAccess: true })
    }
    await run()

    const digests = await payload.find({
      collection: 'issues',
      where: {
        and: [{ kind: { equals: 'digest' } }, { tags: { equals: tagId } }],
      },
      depth: 0,
      overrideAccess: true,
    })
    expect(digests.totalDocs).toBe(1)
    const digest = digests.docs[0]!
    expect(digest.status).toBe('scheduled')
    expect(digest.items?.map((item) => item.value)).toEqual(postIds)
    expect(digest.title).toBe(`int-${stamp} daily: 2 new items`)
    const content = digest.content as Record<
      string,
      { html: string; subject: string; preheader?: string }
    >
    expect(content.en?.subject).toBe(`int-${stamp} daily: 2 new items`)
    expect(content.es?.subject).toMatch(/2 novedades/)
    expect(content.es?.preheader).toMatch(/Lo publicado en/)
    expect(content.en?.html).toContain('First of the day')
    // The one with a page links to it; the email-only one is inlined.
    expect(content.en?.html).toContain('Read more')
    expect(content.en?.html).toContain(
      `/en/posts/int-${stamp}-first-of-the-day`,
    )
    expect(content.en?.html).toContain('Only by mail, in full.')

    // A second run inside the same slot issues nothing more.
    await run()
    const again = await payload.find({
      collection: 'issues',
      where: {
        and: [{ kind: { equals: 'digest' } }, { tags: { equals: tagId } }],
      },
      depth: 0,
      overrideAccess: true,
    })
    expect(again.totalDocs).toBe(1)

    // Cancelled, the digest keeps its slot: the next run makes no other.
    const editor = await payload.create({
      collection: 'users',
      data: {
        email: `digest-editor-${stamp}${STAFF_DOMAIN}`,
        name: 'Editor',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const req = await createPayloadRequest({
      payload,
      user: { ...editor, collection: 'users' } as never,
    })
    req.routeParams = { id: String(digest.id) }
    const cancelled = (await cancelIssueEndpoint.handler(req)) as Response
    expect(cancelled.status).toBe(200)
    await run()
    const afterCancel = await payload.find({
      collection: 'issues',
      where: {
        and: [{ kind: { equals: 'digest' } }, { tags: { equals: tagId } }],
      },
      depth: 0,
      overrideAccess: true,
      trash: true,
    })
    expect(afterCancel.totalDocs).toBe(1)
    expect(afterCancel.docs[0]?.deletedAt).toBeTruthy()
  })
})

describe('who reaches what was mailed', () => {
  const stamp = `${Date.now().toString(36)}r`
  const account = (name: string, domain = '@example.test') =>
    payload.create({
      collection: 'users',
      data: {
        email: `${name}-${stamp}${domain}`,
        name,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
  const as = (user: unknown) => ({
    overrideAccess: false as const,
    user: user as never,
  })

  it('lets staff read issues and keep the subscriber and do-not-mail lists, never take an address off the latter, and an author or a member none of it', async () => {
    const staff = await account('news-staff', STAFF_DOMAIN)
    const author = await account('news-author', AUTHOR_DOMAIN)
    const member = await account('news-member')

    await payload.find({ collection: 'issues', ...as(staff) })
    await payload.find({ collection: 'subscribers', ...as(staff) })
    await expect(
      payload.find({ collection: 'issues', ...as(author) }),
    ).rejects.toThrow(/not allowed/)
    for (const reader of [author, member]) {
      for (const collection of ['subscribers', 'suppressions'] as const) {
        await expect(
          payload.find({ collection, ...as(reader) }),
          collection,
        ).rejects.toThrow(/not allowed/)
      }
    }

    const row = await payload.create({
      collection: 'suppressions',
      data: {
        email: `silence-${stamp}@example.test`,
        reason: 'manual',
      } as never,
      ...as(staff),
    })
    await expect(
      payload.delete({
        collection: 'suppressions',
        id: row.id,
        ...as(staff),
      }),
    ).rejects.toThrow(/not allowed/)
  })

  it('shows an email-only document to whoever works on its collection, and to no member', async () => {
    const author = await account('email-only-author', AUTHOR_DOMAIN)
    const member = await account('email-only-member')
    const post = await payload.create({
      collection: 'posts',
      data: {
        _status: 'published',
        content: body('Email only.'),
        newsletter: { visibility: 'email' },
        slug: `int-${stamp}-email-only-roles`,
        title: `int-${stamp} email only, by role`,
      } as never,
      overrideAccess: true,
    })
    const found = (user: unknown) =>
      payload.find({
        collection: 'posts',
        depth: 0,
        where: { id: { equals: post.id } },
        ...as(user),
      })
    expect((await found(author)).totalDocs).toBe(1)
    expect((await found(member)).totalDocs).toBe(0)
    await payload.delete({
      collection: 'issues',
      where: { 'source.value': { equals: post.id } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'posts',
      id: post.id,
      overrideAccess: true,
    })
  })
})

describe('sending an issue', () => {
  const stamp = `${Date.now()}s`

  it('mails a row made by hand, never one whose account is restricted, and carries on from its cursor in a job of its own', async () => {
    const tag = await payload.create({
      collection: 'tags',
      data: {
        title: `int-${stamp} tag`,
        slug: `int-${stamp}-tag`,
        newsletter: { subscribable: true, frequency: 'immediate' },
      } as never,
      overrideAccess: true,
    })
    // As a staff import leaves a row: subscribed, with no confirmation.
    const member = await payload.create({
      collection: 'subscribers',
      data: {
        email: `member-${stamp}@pravaha-int.org`,
        name: 'Member',
        subscriptions: [{ status: 'subscribed', tag: tag.id }],
      } as never,
      overrideAccess: true,
    })
    // An address whose account is restricted is never mailed nor counted.
    const restricted = `restricted-${stamp}@pravaha-int.org`
    const minor = await payload.create({
      collection: 'users',
      data: {
        email: restricted,
        minorRestrictedAt: new Date().toISOString(),
        name: 'Minor',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'subscribers',
      data: {
        account: minor.id,
        email: restricted,
        subscriptions: [{ status: 'subscribed', tag: tag.id }],
      },
      overrideAccess: true,
    })
    expect(
      (await countRecipientsUntil({ payload, tagIds: [tag.id] })).total,
    ).toBe(1)
    await payload.create({
      collection: 'posts',
      data: {
        title: `int-${stamp} post`,
        slug: `int-${stamp}-post`,
        content: body('For the member.'),
        tags: [tag.id],
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    const issue = (
      await payload.find({
        collection: 'issues',
        where: { tags: { equals: tag.id } },
        depth: 0,
        overrideAccess: true,
      })
    ).docs[0]!

    // A mailer that takes the first chunk and then lets the clock run past
    // the job's budget, as a long list would.
    const mail = getMessagingOptions(payload).mail as {
      bulk?: unknown
      sender: { address?: string }
    }
    const bulk = mail.bulk
    const address = mail.sender.address
    mail.sender.address = `news@pravaha-int.org`
    const sent: string[] = []
    const links: string[] = []
    const now = Date.now.bind(Date)
    let offset = 0
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now() + offset)
    mail.bulk = {
      batchMax: 100,
      name: 'int',
      sendBatch: async ({
        messages,
      }: {
        messages: { to: string; unsubscribeUrl: string }[]
      }) => {
        sent.push(...messages.map((message) => message.to))
        links.push(...messages.map((message) => message.unsubscribeUrl))
        offset = 61_000
        return { accepted: messages.map((message) => message.to) }
      },
    }
    const jobsFor = async () =>
      (
        await payload.find({
          collection: 'payload-jobs',
          where: { taskSlug: { equals: 'subscriptionSendIssue' } },
          depth: 0,
          limit: 100,
          overrideAccess: true,
        })
      ).docs.filter(
        (job) =>
          String((job.input as { issueId?: string })?.issueId) ===
          String(issue.id),
      )
    try {
      const first = await payload.jobs.queue({
        input: { issueId: String(issue.id) },
        overrideAccess: true,
        task: 'subscriptionSendIssue',
      } as never)
      await payload.jobs.runByID({ id: first.id, overrideAccess: true })
      expect(sent).toContain(`member-${stamp}@pravaha-int.org`)
      expect(sent).not.toContain(restricted)
      const paused = await payload.findByID({
        collection: 'issues',
        id: issue.id,
        overrideAccess: true,
      })
      expect(paused.status).toBe('sending')
      // The run queued its own continuation, from the cursor.
      expect(
        (await jobsFor()).some(
          (job) => (job.input as { pauses?: number }).pauses === 0,
        ),
      ).toBe(true)

      offset = 0
      const next = await payload.jobs.queue({
        input: { issueId: String(issue.id), pauses: 0 },
        overrideAccess: true,
        task: 'subscriptionSendIssue',
      } as never)
      await payload.jobs.runByID({ id: next.id, overrideAccess: true })
      const done = await payload.findByID({
        collection: 'issues',
        id: issue.id,
        overrideAccess: true,
      })
      expect(done.sentCount).toBe(1)
      expect(done.status).toBe('sent')
    } finally {
      clock.mockRestore()
      mail.bulk = bulk
      mail.sender.address = address
    }
    expect(links[0]).toContain(
      `token=${encodeURIComponent(createUnsubscribeToken(payload.secret, member.id))}`,
    )
  })

  it('mails a post its collection restricts only to subscribers who may read it', async () => {
    const mark = `${stamp}r`
    const tag = await payload.create({
      collection: 'tags',
      data: {
        title: `int-${mark} tag`,
        slug: `int-${mark}-tag`,
        newsletter: { subscribable: true, frequency: 'immediate' },
      } as never,
      overrideAccess: true,
    })
    // No account: reads as a visitor, who may not read a members' post.
    const visitor = `visitor-${mark}@pravaha-int.org`
    await payload.create({
      collection: 'subscribers',
      data: {
        email: visitor,
        subscriptions: [{ status: 'subscribed', tag: tag.id }],
      } as never,
      overrideAccess: true,
    })
    const reader = `reader-${mark}@pravaha-int.org`
    const member = await payload.create({
      collection: 'users',
      data: {
        email: reader,
        name: 'Reader',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'subscribers',
      data: {
        account: member.id,
        email: reader,
        subscriptions: [{ status: 'subscribed', tag: tag.id }],
      },
      overrideAccess: true,
    })
    await payload.create({
      collection: 'posts',
      data: {
        title: `int-${mark} post`,
        slug: `int-${mark}-post`,
        content: body('For members.'),
        membersOnly: true,
        tags: [tag.id],
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    const issue = (
      await payload.find({
        collection: 'issues',
        where: { tags: { equals: tag.id } },
        depth: 0,
        overrideAccess: true,
      })
    ).docs[0]!

    const mail = getMessagingOptions(payload).mail as {
      bulk?: unknown
      sender: { address?: string }
    }
    const bulk = mail.bulk
    const address = mail.sender.address
    mail.sender.address = `news@pravaha-int.org`
    const sent: string[] = []
    mail.bulk = {
      batchMax: 100,
      name: 'int',
      sendBatch: async ({ messages }: { messages: { to: string }[] }) => {
        sent.push(...messages.map((message) => message.to))
        return { accepted: messages.map((message) => message.to) }
      },
    }
    try {
      const job = await payload.jobs.queue({
        input: { issueId: String(issue.id) },
        overrideAccess: true,
        task: 'subscriptionSendIssue',
      } as never)
      await payload.jobs.runByID({ id: job.id, overrideAccess: true })
    } finally {
      mail.bulk = bulk
      mail.sender.address = address
    }
    expect(sent).toEqual([reader])
  })

  it('sends a retried chunk under the same key when its first reader leaves in between', async () => {
    const mark = `${stamp}k`
    const tag = await payload.create({
      collection: 'tags',
      data: {
        title: `int-${mark} tag`,
        slug: `int-${mark}-tag`,
        newsletter: { subscribable: true, frequency: 'immediate' },
      } as never,
      overrideAccess: true,
    })
    const readers = []
    for (const name of ['first', 'second', 'third']) {
      readers.push(
        await payload.create({
          collection: 'subscribers',
          data: {
            email: `${name}-${mark}@pravaha-int.org`,
            name,
            subscriptions: [{ status: 'subscribed', tag: tag.id }],
          } as never,
          overrideAccess: true,
        }),
      )
    }
    await payload.create({
      collection: 'posts',
      data: {
        title: `int-${mark} post`,
        slug: `int-${mark}-post`,
        content: body('For all three.'),
        tags: [tag.id],
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    const issue = (
      await payload.find({
        collection: 'issues',
        where: { tags: { equals: tag.id } },
        depth: 0,
        overrideAccess: true,
      })
    ).docs[0]!
    const run = async () => {
      const job = await payload.jobs.queue({
        input: { issueId: String(issue.id) },
        overrideAccess: true,
        task: 'subscriptionSendIssue',
      } as never)
      await payload.jobs.runByID({ id: job.id, overrideAccess: true })
    }
    const mail = getMessagingOptions(payload).mail as {
      bulk?: unknown
      sender: { address?: string }
    }
    const bulk = mail.bulk
    const address = mail.sender.address
    mail.sender.address = `news@pravaha-int.org`
    const keys: string[] = []
    mail.bulk = {
      batchMax: 100,
      name: 'int',
      sendBatch: async ({
        idempotencyKey,
        messages,
      }: {
        idempotencyKey: string
        messages: { to: string }[]
      }) => {
        keys.push(idempotencyKey)
        // The provider took the first try, but its answer was lost.
        return keys.length === 1
          ? { accepted: [], error: 'timed out', retryAfterSeconds: 5 }
          : { accepted: messages.map((message) => message.to) }
      },
    }
    try {
      await run()
      // The first reader, mailed already, leaves before the retry.
      const first = readers.sort((a, b) =>
        String(a.id).localeCompare(String(b.id)),
      )[0]!
      await payload.update({
        collection: 'subscribers',
        data: {
          subscriptions: [{ status: 'unsubscribed', tag: tag.id }],
        } as never,
        id: first.id,
        overrideAccess: true,
      })
      await run()
    } finally {
      mail.bulk = bulk
      mail.sender.address = address
    }
    expect(keys).toHaveLength(2)
    expect(keys[1]).toBe(keys[0])
  })

  it('counts only pauses in a row, fails an issue a throw stopped, and resumes it for those it had not reached', async () => {
    const mark = `${stamp}p`
    const tag = await payload.create({
      collection: 'tags',
      data: {
        title: `int-${mark} tag`,
        slug: `int-${mark}-tag`,
        newsletter: { subscribable: true, frequency: 'immediate' },
      } as never,
      overrideAccess: true,
    })
    for (const name of ['first', 'second']) {
      await payload.create({
        collection: 'subscribers',
        data: {
          email: `${name}-${mark}@pravaha-int.org`,
          name,
          subscriptions: [{ status: 'subscribed', tag: tag.id }],
        } as never,
        overrideAccess: true,
      })
    }
    await payload.create({
      collection: 'posts',
      data: {
        title: `int-${mark} post`,
        slug: `int-${mark}-post`,
        content: body('For both.'),
        tags: [tag.id],
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    const issue = (
      await payload.find({
        collection: 'issues',
        where: { tags: { equals: tag.id } },
        depth: 0,
        overrideAccess: true,
      })
    ).docs[0]!
    const getStatus = async () =>
      (
        await payload.findByID({
          collection: 'issues',
          id: issue.id,
          overrideAccess: true,
        })
      ).status
    const run = async (pauses: number) => {
      const job = await payload.jobs.queue({
        input: { issueId: String(issue.id), pauses },
        overrideAccess: true,
        task: 'subscriptionSendIssue',
      } as never)
      await payload.jobs.runByID({ id: job.id, overrideAccess: true })
    }

    const mail = getMessagingOptions(payload).mail as {
      bulk?: unknown
      sender: { address?: string }
    }
    const bulk = mail.bulk
    const address = mail.sender.address
    mail.sender.address = `news@pravaha-int.org`
    let calls = 0
    // One member a chunk: the first goes through, the second is refused.
    mail.bulk = {
      batchMax: 1,
      name: 'int',
      sendBatch: async ({ messages }: { messages: { to: string }[] }) => {
        calls += 1
        return calls === 1
          ? { accepted: messages.map((message) => message.to) }
          : { accepted: [], error: 'rate limited', retryAfterSeconds: 60 }
      },
    }
    // Subscribed inside the cancel window: after the issue was made, so
    // neither mailed nor counted.
    await payload.create({
      collection: 'subscribers',
      data: {
        email: `window-${mark}@pravaha-int.org`,
        name: 'window',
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
    try {
      // Thirty pauses so far, but a chunk went through before this one.
      await run(30)
      expect(await getStatus()).toBe('sending')
      const carried = await payload.find({
        collection: 'payload-jobs',
        where: { taskSlug: { equals: 'subscriptionSendIssue' } },
        depth: 0,
        limit: 100,
        overrideAccess: true,
      })
      expect(
        carried.docs.some(
          (job) =>
            String((job.input as { issueId?: string }).issueId) ===
              String(issue.id) &&
            (job.input as { pauses?: number }).pauses === 1,
        ),
      ).toBe(true)

      mail.bulk = {
        batchMax: 1,
        name: 'int',
        sendBatch: async () => {
          throw new Error('the provider is down')
        },
      }
      await run(0)
      expect(await getStatus()).toBe('failed')

      // Resumed by whoever may send again: the member it had not reached is
      // mailed, the one it had is not, nor one who subscribed since.
      await payload.create({
        collection: 'subscribers',
        data: {
          email: `late-${mark}@pravaha-int.org`,
          name: 'late',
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
      const sent: string[] = []
      mail.bulk = {
        batchMax: 1,
        name: 'int',
        sendBatch: async ({ messages }: { messages: { to: string }[] }) => {
          sent.push(...messages.map((message) => message.to))
          return { accepted: messages.map((message) => message.to) }
        },
      }
      const sender = await payload.create({
        collection: 'users',
        data: {
          email: `resumes-${mark}${STAFF_DOMAIN}`,
          name: 'Sender',
          password: 'int-test-password-1',
        } as never,
        overrideAccess: true,
      })
      const resume = async () => {
        const req = await createPayloadRequest({
          payload,
          user: { ...sender, collection: 'users' } as never,
        })
        req.routeParams = { id: String(issue.id) }
        return (await resumeIssueEndpoint.handler(req)) as Response
      }
      expect((await resume()).status).toBe(200)
      await expect(resume()).rejects.toMatchObject({ status: 409 })
      const queued = await payload.find({
        collection: 'payload-jobs',
        depth: 0,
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
      const job = queued.docs.find(
        (candidate) =>
          String((candidate.input as { issueId?: string }).issueId) ===
          String(issue.id),
      )!
      await payload.jobs.runByID({ id: job.id, overrideAccess: true })
      expect(await getStatus()).toBe('sent')
      expect(sent).toEqual([`second-${mark}@pravaha-int.org`])
      expect(
        await payload.findByID({
          collection: 'issues',
          id: issue.id,
          overrideAccess: true,
        }),
      ).toMatchObject({ recipientCount: 2, sentCount: 2 })
    } finally {
      mail.bulk = bulk
      mail.sender.address = address
    }
  })

  it('counts a list too long for one run across runs, then mails it', async () => {
    const mark = `${stamp}c`
    const tag = await payload.create({
      collection: 'tags',
      data: {
        title: `int-${mark} tag`,
        slug: `int-${mark}-tag`,
        newsletter: { subscribable: true, frequency: 'immediate' },
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'subscribers',
      data: {
        email: `counted-${mark}@pravaha-int.org`,
        name: 'counted',
        subscriptions: [{ status: 'subscribed', tag: tag.id }],
      } as never,
      overrideAccess: true,
    })
    const post = await payload.create({
      collection: 'posts',
      data: {
        title: `int-${mark} post`,
        slug: `int-${mark}-post`,
        content: body('Counted first.'),
        tags: [tag.id],
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    const issue = (
      await payload.find({
        collection: 'issues',
        where: { tags: { equals: tag.id } },
        depth: 0,
        overrideAccess: true,
      })
    ).docs[0]!
    const issueNow = () =>
      payload.findByID({
        collection: 'issues',
        id: issue.id,
        overrideAccess: true,
      })

    const mail = getMessagingOptions(payload).mail as {
      bulk?: unknown
      sender: { address?: string }
    }
    const bulk = mail.bulk
    const address = mail.sender.address
    mail.sender.address = `news@pravaha-int.org`
    const sent: string[] = []
    mail.bulk = {
      batchMax: 100,
      name: 'int',
      sendBatch: async ({ messages }: { messages: { to: string }[] }) => {
        sent.push(...messages.map((message) => message.to))
        return { accepted: messages.map((message) => message.to) }
      },
    }
    // The clock runs past the budget once the count has read its first
    // page, as a long list would; the count's reads select no locale.
    const now = Date.now.bind(Date)
    let offset = 0
    let stretched = false
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now() + offset)
    const find = payload.find.bind(payload)
    const pages = vi.spyOn(payload, 'find').mockImplementation((async (
      args: Parameters<typeof find>[0],
    ) => {
      const result = await find(args)
      const select = args.select as Record<string, unknown> | undefined
      if (
        !stretched &&
        args.collection === 'subscribers' &&
        select?.subscriptions &&
        !select.preferredLocale
      ) {
        stretched = true
        offset = 61_000
      }
      return result
    }) as never)
    try {
      const first = await payload.jobs.queue({
        input: { issueId: String(issue.id) },
        overrideAccess: true,
        task: 'subscriptionSendIssue',
      } as never)
      await payload.jobs.runByID({ id: first.id, overrideAccess: true })
      expect(sent).toEqual([])
      expect((await issueNow()).recipientCount ?? null).toBeNull()
      const carried = (
        await payload.find({
          collection: 'payload-jobs',
          where: {
            and: [
              { taskSlug: { equals: 'subscriptionSendIssue' } },
              { completedAt: { exists: false } },
            ],
          },
          depth: 0,
          limit: 100,
          overrideAccess: true,
        })
      ).docs.find(
        (job) =>
          String((job.input as { issueId?: string }).issueId) ===
            String(issue.id) &&
          (job.input as { counted?: number }).counted !== undefined,
      )!
      expect(carried.input).toMatchObject({ counted: 1 })

      // Run now, with what it carries, rather than at its `waitUntil`,
      // which the moved clock set a minute ahead.
      offset = 0
      const next = await payload.jobs.queue({
        input: carried.input,
        overrideAccess: true,
        task: 'subscriptionSendIssue',
      } as never)
      await payload.jobs.runByID({ id: next.id, overrideAccess: true })
      expect(sent).toEqual([`counted-${mark}@pravaha-int.org`])
      expect(await issueNow()).toMatchObject({
        recipientCount: 1,
        sentCount: 1,
        status: 'sent',
      })
    } finally {
      clock.mockRestore()
      pages.mockRestore()
      mail.bulk = bulk
      mail.sender.address = address
    }

    // A preview that cannot count in time confirms the subscribed rows,
    // which the send can only narrow, and says so.
    const staff = await payload.create({
      collection: 'users',
      data: {
        email: `previews-${mark}${STAFF_DOMAIN}`,
        name: 'Staff',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const req = await createPayloadRequest({
      payload,
      user: { ...staff, collection: 'users' } as never,
    })
    req.data = { collection: 'posts', id: post.id }
    const preview = (payload.collections.issues.config.endpoints || []).find(
      (endpoint) => endpoint.path === '/preview',
    )!
    let tick = 0
    const slow = vi
      .spyOn(Date, 'now')
      .mockImplementation(() => now() + (tick += 20_000))
    try {
      const answer = await ((await preview.handler(req)) as Response).json()
      expect(answer).toMatchObject({ estimated: true, recipients: 1 })
    } finally {
      slow.mockRestore()
    }
  })
})

describe('a post unpublished inside its cancel window', () => {
  it('is mailed to nobody, and its issue goes', async () => {
    const mark = `${Date.now().toString(36)}w`
    const tag = await immediateTag(mark)
    // A visitor, and an editor, who may read a draft.
    const editor = await payload.create({
      collection: 'users',
      data: {
        email: `editor-${mark}${STAFF_DOMAIN}`,
        name: 'Editor',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    for (const [email, account] of [
      [`reader-${mark}@pravaha-int.org`, undefined],
      [`editor-${mark}@pravaha-int.org`, editor.id],
    ]) {
      await payload.create({
        collection: 'subscribers',
        data: {
          account,
          email,
          subscriptions: [{ status: 'subscribed', tag: tag.id }],
        } as never,
        overrideAccess: true,
      })
    }
    const post = await payload.create({
      collection: 'posts',
      data: {
        title: `int-${mark} post`,
        slug: `int-${mark}-post`,
        content: body('Published by mistake.'),
        tags: [tag.id],
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    const getIssues = async () =>
      (
        await payload.find({
          collection: 'issues',
          where: { 'source.value': { equals: post.id } },
          depth: 0,
          overrideAccess: true,
        })
      ).docs
    const [issue] = await getIssues()
    // The panel's Unpublish.
    await payload.update({
      collection: 'posts',
      id: post.id,
      data: { _status: 'draft' } as never,
      overrideAccess: true,
    })
    const sent = await catchingMailings(() => runSend(String(issue!.id)))
    expect(sent).toEqual([])
    expect(await getIssues()).toEqual([])
  })

  it('names the sender in quotes when the name holds a comma', async () => {
    const mark = `${Date.now().toString(36)}q`
    const tag = await immediateTag(mark)
    await payload.create({
      collection: 'subscribers',
      data: {
        email: `quoted-${mark}@pravaha-int.org`,
        subscriptions: [{ status: 'subscribed', tag: tag.id }],
      } as never,
      overrideAccess: true,
    })
    const post = await payload.create({
      collection: 'posts',
      data: {
        title: `int-${mark} post`,
        slug: `int-${mark}-post`,
        content: body('From a named sender.'),
        tags: [tag.id],
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    const issue = (
      await payload.find({
        collection: 'issues',
        depth: 0,
        overrideAccess: true,
        where: { 'source.value': { equals: post.id } },
      })
    ).docs[0]!
    const mail = getMessagingOptions(payload).mail as {
      bulk?: unknown
      sender: { address?: string; name?: string }
    }
    const { bulk, sender } = mail
    const kept = { ...sender }
    let from: string | undefined
    mail.sender.address = 'news@pravaha-int.org'
    mail.sender.name = 'Example Organization, Inc.'
    mail.bulk = {
      batchMax: 100,
      name: 'int',
      sendBatch: async (request: { from: string; messages: Caught[] }) => {
        from = request.from
        return { accepted: request.messages.map((message) => message.to) }
      },
    }
    try {
      await runSend(String(issue.id))
    } finally {
      mail.bulk = bulk
      Object.assign(mail.sender, kept)
    }
    expect(from).toBe('"Example Organization, Inc." <news@pravaha-int.org>')
  })

  it('leaves out a language unpublished on its own', async () => {
    const mark = `${Date.now().toString(36)}v`
    const tag = await immediateTag(mark)
    await payload.create({
      collection: 'subscribers',
      data: {
        email: `lector-${mark}@pravaha-int.org`,
        preferredLocale: 'es',
        subscriptions: [{ status: 'subscribed', tag: tag.id }],
      } as never,
      overrideAccess: true,
    })
    const post = await payload.create({
      collection: 'posts',
      data: {
        title: `int-${mark} post`,
        slug: `int-${mark}-post`,
        content: body('In English.'),
        tags: [tag.id],
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    const issue = (
      await payload.find({
        collection: 'issues',
        depth: 0,
        overrideAccess: true,
        where: { 'source.value': { equals: post.id } },
      })
    ).docs[0]!
    // Its Spanish text saved without publishing it.
    await payload.update({
      collection: 'posts',
      data: {
        content: body('Borrador.'),
        title: `int-${mark} borrador`,
      } as never,
      id: post.id,
      locale: 'es',
      overrideAccess: true,
    })
    const sent = await catchingMailings(() => runSend(String(issue.id)))
    expect(sent).toEqual([`lector-${mark}@pravaha-int.org`])
    const content = (
      await payload.findByID({
        collection: 'issues',
        depth: 0,
        id: issue.id,
        overrideAccess: true,
      })
    ).content as Record<string, unknown>
    expect(Object.keys(content)).toEqual(['en'])
  })
})

describe('an issue’s footer', () => {
  it('names the reader’s topics and links to leave each one or all', async () => {
    const mark = `${Date.now().toString(36)}f`
    const tag = await immediateTag(mark)
    const other = await immediateTag(`${mark}o`)
    const reader = await payload.create({
      collection: 'subscribers',
      data: {
        email: `footer-${mark}@pravaha-int.org`,
        subscriptions: [{ status: 'subscribed', tag: tag.id }],
      } as never,
      overrideAccess: true,
    })
    const post = await payload.create({
      collection: 'posts',
      data: {
        title: `int-${mark} post`,
        slug: `int-${mark}-post`,
        content: body('Two topics.'),
        tags: [tag.id, other.id],
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    const issue = (
      await payload.find({
        collection: 'issues',
        depth: 0,
        overrideAccess: true,
        where: { 'source.value': { equals: post.id } },
      })
    ).docs[0]!
    const caught: Caught[] = []
    await catchingMailings(() => runSend(String(issue.id)), caught)
    const [mail] = caught
    const all =
      `/api/subscribers/unsubscribe?token=${encodeURIComponent(createUnsubscribeToken(payload.secret, reader.id))}` +
      '&locale=en'
    expect(mail?.unsubscribeUrl.endsWith(all)).toBe(true)
    expect(mail?.text).toContain(`because you subscribed to int-${mark} tag at`)
    expect(mail?.text).not.toContain(`int-${mark}o tag`)
    expect(mail?.text).toContain(
      `Unsubscribe from int-${mark} tag ${payload.config.serverURL}${all}&tag=${tag.id}`,
    )
    expect(mail?.text).toContain(
      `Unsubscribe from all ${payload.config.serverURL}${all}`,
    )

    // The topic's link opens the page that ends that one subscription.
    const redirect = (await unsubscribeRedirectEndpoint.handler({
      payload,
      url: `${payload.config.serverURL}${all}&tag=${tag.id}`,
    } as never)) as Response
    expect(redirect.headers.get('location')).toBe(
      `${payload.config.serverURL}/en/newsletter/unsubscribe?token=${encodeURIComponent(createUnsubscribeToken(payload.secret, reader.id))}&tag=${tag.id}`,
    )
  })
})

describe('a test mail', () => {
  it('mails staff a draft as an issue, marked as a test, and previews it without sending', async () => {
    const mark = `${Date.now().toString(36)}t`
    const tag = await immediateTag(mark)
    const user = (email: string) =>
      payload.create({
        collection: 'users',
        data: {
          email,
          name: 'Staff',
          password: 'int-test-password-1',
        } as never,
        overrideAccess: true,
      })
    const staff = await user(`tester-${mark}${STAFF_DOMAIN}`)
    const author = await user(`writer-${mark}${AUTHOR_DOMAIN}`)
    const post = await payload.create({
      collection: 'posts',
      data: {
        title: `int-${mark} draft`,
        slug: `int-${mark}-draft`,
        content: body('Not yet published.'),
        tags: [tag.id],
      } as never,
      draft: true,
      overrideAccess: true,
    })
    const test = (payload.collections.issues.config.endpoints || []).find(
      (endpoint) => endpoint.path === '/test',
    )!
    const ask = async (who: object, data: Record<string, unknown>) => {
      const req = await createPayloadRequest({
        payload,
        user: { ...who, collection: 'users' } as never,
      })
      req.data = { collection: 'posts', id: post.id, ...data }
      return (await test.handler(req)) as Response
    }
    const spy = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    try {
      await expect(ask(author, {})).rejects.toMatchObject({ status: 403 })

      const shown = await ask(staff, { locale: 'en', preview: true })
      expect(shown.status).toBe(200)
      const { html, subject } = (await shown.json()) as {
        html: string
        subject: string
      }
      expect(subject).toBe(`[Test] int-${mark} draft`)
      expect(html).toContain('Not yet published.')
      expect(html).toMatch(/href="#"[^>]*>Unsubscribe</)
      expect(mailTo(spy, staff.email as string)).toHaveLength(0)

      // The staff address is on a reserved domain, so the mailer logs the
      // message rather than sending it.
      const logged = vi.spyOn(payload.logger, 'info')
      try {
        expect((await ask(staff, { locale: 'en' })).status).toBe(200)
        await sendQueuedMail()
        expect(logged.mock.calls.map(([fields]) => fields)).toContainEqual({
          subject: `[Test] int-${mark} draft`,
          to: staff.email,
        })
      } finally {
        logged.mockRestore()
      }
    } finally {
      spy.mockRestore()
    }
    // Nothing was scheduled for subscribers.
    expect(
      (
        await payload.find({
          collection: 'issues',
          where: { 'source.value': { equals: post.id } },
          overrideAccess: true,
        })
      ).totalDocs,
    ).toBe(0)
  })
})

describe('a confirmed subscription staff edit', () => {
  it('keeps its tag and its address, which the consent was given for', async () => {
    const mark = `${Date.now().toString(36)}c`
    const tag = await immediateTag(mark)
    const other = await immediateTag(`${mark}o`)
    const staff = await payload.create({
      collection: 'users',
      data: {
        email: `consent-staff-${mark}${STAFF_DOMAIN}`,
        name: 'Staff',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const confirmedAt = new Date().toISOString()
    const row = await payload.create({
      collection: 'subscribers',
      data: {
        email: `jane-${mark}@pravaha-int.org`,
        subscriptions: [{ confirmedAt, status: 'subscribed', tag: tag.id }],
      } as never,
      depth: 0,
      overrideAccess: true,
    })
    const req = await createPayloadRequest({
      payload,
      user: { ...staff, collection: 'users' } as never,
    })
    const updated = await payload.update({
      collection: 'subscribers',
      data: {
        email: `bob-${mark}@pravaha-int.org`,
        subscriptions: [{ ...row.subscriptions![0], tag: other.id }],
      } as never,
      depth: 0,
      id: row.id,
      overrideAccess: false,
      req,
    })
    expect(updated.email).toBe(`jane-${mark}@pravaha-int.org`)
    expect(updated.subscriptions?.[0]).toMatchObject({
      confirmedAt,
      status: 'subscribed',
      tag: tag.id,
    })
  })
})

describe('a do-not-mail entry staff may not remove', () => {
  it('cannot be edited into another address or a reason a confirmation clears', async () => {
    const mark = `${Date.now().toString(36)}d`
    const staff = await payload.create({
      collection: 'users',
      data: {
        email: `list-staff-${mark}${STAFF_DOMAIN}`,
        name: 'Staff',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const entry = await payload.create({
      collection: 'suppressions',
      data: {
        email: `complained-${mark}@pravaha-int.org`,
        reason: 'complained',
      } as never,
      overrideAccess: true,
    })
    for (const data of [
      { reason: 'unsubscribed' },
      { email: `someone-else-${mark}@pravaha-int.org` },
    ]) {
      await expect(
        payload.update({
          collection: 'suppressions',
          data: data as never,
          id: entry.id,
          overrideAccess: false,
          user: staff as never,
        }),
      ).rejects.toThrow(/not allowed/)
    }
  })
})

describe('a do-not-mail entry typed by hand', () => {
  it('is kept in the spelling every lookup compares', async () => {
    const mark = `${Date.now().toString(36)}l`
    const entry = await payload.create({
      collection: 'suppressions',
      data: { email: `Jane-${mark}@Example.ORG`, reason: 'manual' } as never,
      overrideAccess: true,
    })
    expect(entry.email).toBe(`jane-${mark}@example.org`)
    expect(
      await getHardSuppression({ email: `jane-${mark}@example.org`, payload }),
    ).toBe('manual')
  })
})

describe('an unsubscribe link', () => {
  it('still unsubscribes after the secret it was signed under is rotated', async () => {
    const mark = `${Date.now().toString(36)}k`
    const tag = await immediateTag(mark)
    const row = await payload.create({
      collection: 'subscribers',
      data: {
        email: `rotated-${mark}@pravaha-int.org`,
        subscriptions: [{ status: 'subscribed', tag: tag.id }],
      } as never,
      overrideAccess: true,
    })
    const previous = payload.encryptionKeyring.all.at(-1)!.legacyKey
    expect(previous).not.toBe(payload.secret)
    await callSubscribers('post', '/unsubscribe', {
      token: createUnsubscribeToken(previous, row.id),
    })
    const after = await payload.findByID({
      collection: 'subscribers',
      depth: 0,
      id: row.id,
      overrideAccess: true,
    })
    expect(after.subscriptions?.[0]?.status).toBe('unsubscribed')
  })

  it('for one topic ends that topic, by the id it names, and a topic it no longer finds ends nothing', async () => {
    const mark = `${Date.now().toString(36)}t`
    const kept = await immediateTag(`${mark}a`)
    const left = await immediateTag(`${mark}b`)
    const row = await payload.create({
      collection: 'subscribers',
      data: {
        email: `topic-${mark}@pravaha-int.org`,
        subscriptions: [
          { status: 'subscribed', tag: kept.id },
          { status: 'subscribed', tag: left.id },
        ],
      } as never,
      overrideAccess: true,
    })
    const token = createUnsubscribeToken(payload.secret, row.id)
    const statuses = async () =>
      Object.fromEntries(
        (
          (
            await payload.findByID({
              collection: 'subscribers',
              depth: 0,
              id: row.id,
              overrideAccess: true,
            })
          ).subscriptions ?? []
        ).map((entry) => [String(entry.tag), entry.status]),
      )

    // A link sent before its tag's slug was changed.
    await callSubscribers('post', '/unsubscribe', {
      tag: `renamed-${mark}`,
      token,
    })
    expect(await statuses()).toEqual({
      [String(kept.id)]: 'subscribed',
      [String(left.id)]: 'subscribed',
    })
    expect(
      await getHardSuppression({
        email: `topic-${mark}@pravaha-int.org`,
        payload,
      }),
    ).toBeFalsy()

    await callSubscribers('post', '/unsubscribe', {
      tag: String(left.id),
      token,
    })
    expect(await statuses()).toEqual({
      [String(kept.id)]: 'subscribed',
      [String(left.id)]: 'unsubscribed',
    })
  })

  it('that cannot be read is logged', async () => {
    const warn = vi.spyOn(payload.logger, 'warn')
    try {
      await callSubscribers('post', '/unsubscribe', {
        token: `nobody.${'A'.repeat(22)}`,
      })
      expect(JSON.stringify(warn.mock.calls)).toMatch(/unsubscribe link/i)
    } finally {
      warn.mockRestore()
    }
  })
})

describe('the confirmation a request asks for', () => {
  const mark = `${Date.now().toString(36)}q`

  it('is queued with the request and sent after it, so every answer takes as long', async () => {
    const tag = await immediateTag(mark)
    const email = `queued-${mark}@pravaha-int.org`
    const sent = vi
      .spyOn(payload, 'sendEmail')
      .mockResolvedValue(undefined as never)
    try {
      const asked = await callSubscribers('post', '/subscribe', {
        email,
        tags: [tag.slug],
      })
      await runSubscribes()
      expect(asked.status).toBe(200)
      expect(sent).not.toHaveBeenCalled()
      await sendQueuedMail()
      expect(mailTo(sent, email)).toHaveLength(1)
    } finally {
      sent.mockRestore()
    }
  })

  it('confirms nothing when lifting an earlier unsubscribe fails', async () => {
    const tag = await immediateTag(`${mark}t`)
    const email = `confirm-whole-${mark}@pravaha-int.org`
    const token = `confirm-whole-${mark}`
    await payload.create({
      collection: 'suppressions',
      data: { email, reason: 'unsubscribed' } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'subscribers',
      data: {
        confirmationExpiresAt: new Date(Date.now() + 60_000).toISOString(),
        confirmationTokenHash: hashToken(token),
        email,
        subscriptions: [{ status: 'pending', tag: tag.id }],
      } as never,
      overrideAccess: true,
    })
    const remove = vi
      .spyOn(payload, 'delete')
      .mockRejectedValueOnce(new Error('the database went away'))
    try {
      await callSubscribers('post', '/confirm-subscription', { token }).catch(
        () => undefined,
      )
    } finally {
      remove.mockRestore()
    }
    const row = (
      await payload.find({
        collection: 'subscribers',
        depth: 0,
        overrideAccess: true,
        showHiddenFields: true,
        where: { email: { equals: email } },
      })
    ).docs[0]!
    expect(row.subscriptions?.[0]?.status).toBe('pending')
    expect(row.confirmationTokenHash).toBe(hashToken(token))
  })
})

describe('a digest slot', () => {
  it('collects only what published by the slot; what came after waits for the next', async () => {
    const mark = `${Date.now().toString(36)}g`
    const tag = await payload.create({
      collection: 'tags',
      data: {
        title: `int-${mark} daily`,
        slug: `int-${mark}-daily`,
        newsletter: { subscribable: true, frequency: 'daily' },
      } as never,
      overrideAccess: true,
    })
    const post = await payload.create({
      collection: 'posts',
      data: {
        title: `int-${mark} after the slot`,
        slug: `int-${mark}-after-the-slot`,
        content: body('Published after this morning’s digest hour.'),
        tags: [tag.id],
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    const getDigests = async () =>
      (
        await payload.find({
          collection: 'issues',
          depth: 0,
          overrideAccess: true,
          where: {
            and: [{ kind: { equals: 'digest' } }, { tags: { equals: tag.id } }],
          },
        })
      ).docs
    await collectDigests()
    expect(await getDigests()).toEqual([])

    await publishedBeforeSlot(post.id, 1)
    await collectDigests()
    const [digest] = await getDigests()
    expect(digest?.items?.map((item) => item.value)).toEqual([post.id])
  })
})

describe('two digest collections started together', () => {
  it('make one digest', async () => {
    const mark = `${Date.now().toString(36)}j`
    const tag = await payload.create({
      collection: 'tags',
      data: {
        title: `int-${mark} daily`,
        slug: `int-${mark}-daily`,
        newsletter: { subscribable: true, frequency: 'daily' },
      } as never,
      overrideAccess: true,
    })
    const post = await payload.create({
      collection: 'posts',
      data: {
        title: `int-${mark} post`,
        slug: `int-${mark}-post`,
        content: body('Collected once.'),
        tags: [tag.id],
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    await publishedBeforeSlot(post.id, 1)
    const jobs = await Promise.all(
      [0, 1].map(() =>
        payload.jobs.queue({
          input: {},
          overrideAccess: true,
          task: 'subscriptionCollectDigests',
        }),
      ),
    )
    const ids = jobs.map((job) => job.id)
    for (let run = 0; run < 2; run += 1) {
      await payload.jobs.run({
        overrideAccess: true,
        where: { id: { in: ids } },
      })
    }
    const digests = await payload.count({
      collection: 'issues',
      overrideAccess: true,
      where: {
        and: [{ kind: { equals: 'digest' } }, { tags: { equals: tag.id } }],
      },
    })
    expect(digests.totalDocs).toBe(1)
  })
})

describe('two publishes of one draft at the same moment', () => {
  it('record one issue, so the post is mailed once', async () => {
    const mark = `${Date.now().toString(36)}t`
    const tag = await immediateTag(mark)
    const draft = await payload.create({
      collection: 'posts',
      data: {
        title: `int-${mark} post`,
        slug: `int-${mark}-post`,
        content: body('Published twice at once.'),
        tags: [tag.id],
        _status: 'draft',
      } as never,
      overrideAccess: true,
    })
    await Promise.all(
      [0, 1].map(() =>
        payload.update({
          collection: 'posts',
          data: { _status: 'published' } as never,
          id: draft.id,
          overrideAccess: true,
        }),
      ),
    )
    const issues = await payload.count({
      collection: 'issues',
      overrideAccess: true,
      where: { 'source.value': { equals: draft.id } },
    })
    expect(issues.totalDocs).toBe(1)
  })
})

describe('an address that never confirmed', () => {
  it('is deleted a week after its link expired, unless it holds anything but a request', async () => {
    const mark = `${Date.now().toString(36)}n`
    const tag = await immediateTag(mark)
    const daysAgo = (days: number) =>
      new Date(Date.now() - days * 86_400_000).toISOString()
    const row = (email: string, expired: string, statuses: string[]) =>
      payload.create({
        collection: 'subscribers',
        data: {
          confirmationExpiresAt: expired,
          email,
          subscriptions: statuses.map((status) => ({ status, tag: tag.id })),
        } as never,
        overrideAccess: true,
      })
    const stale = await row(`stale-${mark}@pravaha-int.org`, daysAgo(8), [
      'pending',
    ])
    const recent = await row(`recent-${mark}@pravaha-int.org`, daysAgo(2), [
      'pending',
    ])
    const left = await row(`left-${mark}@pravaha-int.org`, daysAgo(8), [
      'unsubscribed',
    ])
    const job = await payload.jobs.queue({
      input: {},
      overrideAccess: true,
      task: 'subscriptionDeleteUnconfirmed',
    } as never)
    await payload.jobs.runByID({ id: job.id, overrideAccess: true })
    const kept = await payload.find({
      collection: 'subscribers',
      depth: 0,
      overrideAccess: true,
      where: { id: { in: [stale.id, recent.id, left.id] } },
    })
    expect(kept.docs.map((doc) => doc.id).sort()).toEqual(
      [recent.id, left.id].sort(),
    )
  })
})

describe('the public form, asked again for one address', () => {
  const mark = `${Date.now().toString(36)}h`

  it('mails it at most once an hour', async () => {
    const tag = await immediateTag(mark)
    const email = `asked-twice-${mark}@pravaha-int.org`
    const sent = vi
      .spyOn(payload, 'sendEmail')
      .mockResolvedValue(undefined as never)
    try {
      await callSubscribers('post', '/subscribe', { email, tags: [tag.slug] })
      await runSubscribes()
      // Asked ten minutes ago.
      const row = (
        await payload.find({
          collection: 'subscribers',
          depth: 0,
          overrideAccess: true,
          where: { email: { equals: email } },
        })
      ).docs[0]!
      await payload.update({
        collection: 'subscribers',
        data: {
          subscriptions: row.subscriptions!.map((each) => ({
            ...each,
            requestedAt: new Date(Date.now() - 10 * 60_000).toISOString(),
          })),
        } as never,
        id: row.id,
        overrideAccess: true,
      })
      await callSubscribers('post', '/subscribe', { email, tags: [tag.slug] })
      await runSubscribes()
      await sendQueuedMail()
      expect(mailTo(sent, email)).toHaveLength(1)
    } finally {
      sent.mockRestore()
    }
  })

  it('keeps 200 characters of a name', async () => {
    const tag = await immediateTag(`${mark}n`)
    const email = `long-name-${mark}@pravaha-int.org`
    const sent = vi
      .spyOn(payload, 'sendEmail')
      .mockResolvedValue(undefined as never)
    try {
      await callSubscribers('post', '/subscribe', {
        email,
        name: 'n'.repeat(5000),
        tags: [tag.slug],
      })
      await runSubscribes()
    } finally {
      sent.mockRestore()
    }
    const row = (
      await payload.find({
        collection: 'subscribers',
        depth: 0,
        overrideAccess: true,
        where: { email: { equals: email } },
      })
    ).docs[0]!
    expect(row.name).toHaveLength(200)
  })
})

describe('an issue cancelled as its send starts', () => {
  it('is refused once the send holds it, never put in the trash half sent', async () => {
    const mark = `${Date.now().toString(36)}x`
    const tag = await immediateTag(mark)
    const post = await payload.create({
      collection: 'posts',
      data: {
        title: `int-${mark} post`,
        slug: `int-${mark}-post`,
        content: body('Canceled late.'),
        tags: [tag.id],
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    const issue = (
      await payload.find({
        collection: 'issues',
        depth: 0,
        overrideAccess: true,
        where: { 'source.value': { equals: post.id } },
      })
    ).docs[0]!
    const staff = await payload.create({
      collection: 'users',
      data: {
        email: `cancel-staff-${mark}${STAFF_DOMAIN}`,
        name: 'Staff',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    // The send, between taking the issue and committing that it sends.
    const send = await createPayloadRequest({ payload })
    await initTransaction(send)
    await lockRow(send, { collection: 'issues', id: String(issue.id) })
    await payload.update({
      collection: 'issues',
      data: { status: 'sending' } as never,
      id: issue.id,
      overrideAccess: true,
      req: send,
    })
    const req = await createPayloadRequest({
      payload,
      user: { ...staff, collection: 'users' } as never,
    })
    req.routeParams = { id: String(issue.id) }
    const cancelling = cancelIssueEndpoint.handler(req) as Promise<Response>
    await new Promise((resolve) => setTimeout(resolve, 300))
    await commitTransaction(send)
    await expect(cancelling).rejects.toMatchObject({ status: 409 })
    const after = await payload.findByID({
      collection: 'issues',
      depth: 0,
      id: issue.id,
      overrideAccess: true,
      trash: true,
    })
    expect(after.deletedAt ?? null).toBeNull()
  })
})

describe('a reminder', () => {
  it('waits out no cancel window, so whom it leaves out is current when it goes', async () => {
    const mark = `${Date.now().toString(36)}r`
    const tag = await immediateTag(mark)
    const post = await payload.create({
      collection: 'posts',
      data: {
        title: `int-${mark} post`,
        slug: `int-${mark}-post`,
        content: body('Coming up.'),
        tags: [tag.id],
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    const reminder = await scheduleIssue({
      collection: 'posts',
      except: { emails: [`registered-${mark}@pravaha-int.org`] },
      id: post.id,
      kind: 'reminder',
      payload,
    })
    expect(new Date(reminder!.sendAt!).getTime() - Date.now()).toBeLessThan(
      60_000,
    )
  })
})

describe('a confirmation link opened after a full unsubscribe', () => {
  it('leaves the do-not-mail entry, since it confirms nothing', async () => {
    const mark = `${Date.now().toString(36)}u`
    const tag = await immediateTag(mark)
    const email = `left-all-${mark}@pravaha-int.org`
    const token = `left-all-${mark}`
    await payload.create({
      collection: 'suppressions',
      data: { email, reason: 'unsubscribed' } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'subscribers',
      data: {
        confirmationExpiresAt: new Date(Date.now() + 60_000).toISOString(),
        confirmationTokenHash: hashToken(token),
        email,
        subscriptions: [{ status: 'unsubscribed', tag: tag.id }],
      } as never,
      overrideAccess: true,
    })
    await callSubscribers('post', '/confirm-subscription', { token })
    const entries = await payload.count({
      collection: 'suppressions',
      overrideAccess: true,
      where: { email: { equals: email } },
    })
    expect(entries.totalDocs).toBe(1)
  })
})

describe('a subscribe request naming many topics', () => {
  it('is read for its first hundred', async () => {
    const mark = `${Date.now().toString(36)}m`
    const tag = await immediateTag(mark)
    const email = `many-${mark}@pravaha-int.org`
    await callSubscribers('post', '/subscribe', {
      email,
      tags: [...Array.from({ length: 100 }, (_, n) => `none-${n}`), tag.slug],
    })
    await runSubscribes()
    const rows = await payload.count({
      collection: 'subscribers',
      overrideAccess: true,
      where: { email: { equals: email } },
    })
    expect(rows.totalDocs).toBe(0)
  })
})

describe('an account whose address moves to one another row holds', () => {
  it('folds its row into that one, so one row mails the person and the account page keeps it', async () => {
    const mark = `${Date.now().toString(36)}f`
    const kept = await immediateTag(mark)
    const added = await immediateTag(`${mark}a`)
    const before = `before-${mark}@pravaha-int.org`
    const after = `after-${mark}@pravaha-int.org`
    const member = await payload.create({
      collection: 'users',
      data: {
        email: before,
        emailVerified: true,
        name: 'Member',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const confirmedAt = new Date(Date.now() - 86_400_000).toISOString()
    await payload.create({
      collection: 'subscribers',
      data: {
        account: member.id,
        email: before,
        subscriptions: [{ confirmedAt, status: 'subscribed', tag: kept.id }],
      } as never,
      overrideAccess: true,
    })
    // Subscribed from the public form, at the address the member moves to.
    await payload.create({
      collection: 'subscribers',
      data: {
        email: after,
        subscriptions: [{ status: 'subscribed', tag: added.id }],
      } as never,
      overrideAccess: true,
    })
    const sent = vi
      .spyOn(payload, 'sendEmail')
      .mockResolvedValue(undefined as never)
    try {
      await payload.update({
        collection: 'users',
        data: { email: after } as never,
        id: member.id,
        overrideAccess: true,
      })
    } finally {
      sent.mockRestore()
    }
    const rows = await payload.find({
      collection: 'subscribers',
      depth: 0,
      overrideAccess: true,
      where: { email: { in: [before, after] } },
    })
    expect(rows.docs).toHaveLength(1)
    const [row] = rows.docs
    expect(row!.email).toBe(after)
    expect(row!.account).toBe(member.id)
    expect(
      row!.subscriptions?.map(({ confirmedAt: at, status, tag }) => ({
        at: at ?? null,
        status,
        tag,
      })),
    ).toEqual(
      expect.arrayContaining([
        { at: confirmedAt, status: 'subscribed', tag: kept.id },
        { at: null, status: 'subscribed', tag: added.id },
      ]),
    )
  })
})

describe('the account page, saved twice in a row', () => {
  it('names the topics the second save sent no link for', async () => {
    const mark = `${Date.now().toString(36)}s`
    const first = await immediateTag(mark)
    const second = await immediateTag(`${mark}b`)
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `twice-${mark}@pravaha-int.org`,
        emailVerified: true,
        name: 'Member',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const sent = vi
      .spyOn(payload, 'sendEmail')
      .mockResolvedValue(undefined as never)
    try {
      await callSubscribers(
        'post',
        '/preferences',
        { tags: [first.slug] },
        member,
      )
      const again = await (
        await callSubscribers(
          'post',
          '/preferences',
          { tags: [first.slug, second.slug] },
          member,
        )
      ).json()
      expect(again).toMatchObject({
        blockedTags: [],
        ok: true,
        skippedTags: [second.slug],
      })
    } finally {
      sent.mockRestore()
    }
  })
})

describe('an account known by more than one address', () => {
  it('suppresses each of its addresses when it is erased or memorialized', async () => {
    const mark = `${Date.now().toString(36)}s`
    const both = async (name: string) => {
      const primary = `${name}-one-${mark}@pravaha-int.org`
      const second = `${name}-two-${mark}@pravaha-int.org`
      const user = await payload.create({
        collection: 'users',
        data: {
          email: primary,
          emails: [{ address: primary, isPrimary: true }, { address: second }],
          name,
          password: 'int-test-password-1',
        } as never,
        overrideAccess: true,
      })
      return { primary, second, user }
    }
    const erased = await both('erased')
    await payload.update({
      collection: 'users',
      data: { erasedAt: new Date().toISOString() } as never,
      id: erased.user.id,
      overrideAccess: true,
    })
    const remembered = await both('remembered')
    await payload.update({
      collection: 'users',
      data: { memorializedAt: new Date().toISOString() } as never,
      id: remembered.user.id,
      overrideAccess: true,
    })
    const reasons = async (emails: string[]) =>
      Promise.all(emails.map((email) => getHardSuppression({ email, payload })))
    expect(await reasons([erased.primary, erased.second])).toEqual([
      'erased',
      'erased',
    ])
    expect(await reasons([remembered.primary, remembered.second])).toEqual([
      'manual',
      'manual',
    ])
  })

  it('stops mail at each of its verified addresses, not only its primary one', async () => {
    const mark = `${Date.now().toString(36)}e`
    const tag = await immediateTag(mark)
    const primary = `primary-${mark}@pravaha-int.org`
    const second = `second-${mark}@pravaha-int.org`
    await payload.create({
      collection: 'users',
      data: {
        email: primary,
        emails: [{ address: primary, isPrimary: true }, { address: second }],
        memorializedAt: new Date().toISOString(),
        name: 'Remembered',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const sent = vi
      .spyOn(payload, 'sendEmail')
      .mockResolvedValue(undefined as never)
    try {
      await callSubscribers('post', '/subscribe', {
        email: second,
        tags: [tag.slug],
      })
      await runSubscribes()
      await sendQueuedMail()
      expect(mailTo(sent, second)).toHaveLength(0)
    } finally {
      sent.mockRestore()
    }
    // A row from before, at the second address, is never counted.
    await payload.create({
      collection: 'subscribers',
      data: {
        email: second,
        subscriptions: [{ status: 'subscribed', tag: tag.id }],
      } as never,
      overrideAccess: true,
    })
    expect(
      (await countRecipientsUntil({ payload, tagIds: [tag.id] })).total,
    ).toBe(0)
  })
})

describe('a site that turns language fallback off', () => {
  /** Runs `work` with the site's `localization.fallback` set to false. */
  const withoutFallback = async (work: () => Promise<void>) => {
    const localization = payload.config.localization as { fallback: boolean }
    const { fallback } = localization
    localization.fallback = false
    try {
      await work()
    } finally {
      localization.fallback = fallback
    }
  }

  it('names a tag with no Spanish title by its slug in the list of tags', async () => {
    const mark = `${Date.now().toString(36)}l`
    const tag = await immediateTag(mark)
    await withoutFallback(async () => {
      const [listed] = await getSubscribableTags({
        locale: 'es',
        payload,
        slugs: [tag.slug],
      })
      expect(listed?.title).toBe(tag.slug)
    })
  })

  it('names a tag with no Spanish title by its slug in the confirmation mail', async () => {
    const mark = `${Date.now().toString(36)}c`
    const tag = await immediateTag(mark)
    const email = `sin-respaldo-${mark}@pravaha-int.org`
    const sent = vi
      .spyOn(payload, 'sendEmail')
      .mockResolvedValue(undefined as never)
    try {
      await withoutFallback(async () => {
        await sendConfirmationRequest({
          email,
          locale: 'es',
          payload,
          pending: [{ tag: tag.id }],
          token: `sin-respaldo-${mark}`,
        })
        await sendQueuedMail()
      })
      const [mail] = mailTo(sent, email)
      expect(mail?.text).toContain(tag.slug)
      expect(mail?.text).not.toContain(`int-${mark} tag`)
    } finally {
      sent.mockRestore()
    }
  })

  it('names a tag with no Spanish title by its slug in the Spanish digest', async () => {
    const mark = `${Date.now().toString(36)}d`
    const tag = await payload.create({
      collection: 'tags',
      data: {
        title: `int-${mark} daily`,
        slug: `int-${mark}-daily`,
        newsletter: { subscribable: true, frequency: 'daily' },
      } as never,
      overrideAccess: true,
    })
    const post = await payload.create({
      collection: 'posts',
      data: {
        title: `int-${mark} post`,
        slug: `int-${mark}-post`,
        content: body('In English.'),
        tags: [tag.id],
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'posts',
      data: {
        content: body('En español.'),
        title: `int-${mark} entrada`,
        _status: 'published',
      } as never,
      id: post.id,
      locale: 'es',
      overrideAccess: true,
    })
    await publishedBeforeSlot(post.id, 1)
    await withoutFallback(collectDigests)
    const [digest] = (
      await payload.find({
        collection: 'issues',
        depth: 0,
        overrideAccess: true,
        where: {
          and: [{ kind: { equals: 'digest' } }, { tags: { equals: tag.id } }],
        },
      })
    ).docs
    const content = digest?.content as Record<string, { subject?: string }>
    expect(content.es?.subject).toContain(tag.slug)
    expect(content.es?.subject).not.toContain(`int-${mark} daily`)
  })

  it('names a tag with no Spanish title by its slug in a Spanish footer', async () => {
    const mark = `${Date.now().toString(36)}p`
    const tag = await immediateTag(mark)
    await payload.create({
      collection: 'subscribers',
      data: {
        email: `pie-${mark}@pravaha-int.org`,
        preferredLocale: 'es',
        subscriptions: [{ status: 'subscribed', tag: tag.id }],
      } as never,
      overrideAccess: true,
    })
    const post = await payload.create({
      collection: 'posts',
      data: {
        title: `int-${mark} post`,
        slug: `int-${mark}-post`,
        content: body('In English.'),
        tags: [tag.id],
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    const issue = (
      await payload.find({
        collection: 'issues',
        depth: 0,
        overrideAccess: true,
        where: { 'source.value': { equals: post.id } },
      })
    ).docs[0]!
    const caught: Caught[] = []
    await withoutFallback(() =>
      catchingMailings(() => runSend(String(issue.id)), caught).then(
        () => undefined,
      ),
    )
    const [mail] = caught
    expect(mail?.text).toContain(tag.slug)
    expect(mail?.text).not.toContain(`int-${mark} tag`)
  })
})

describe('a reader the provider refuses', () => {
  it('is named in the log by their subscriber id, never by their address', async () => {
    const mark = `${Date.now().toString(36)}r`
    /** An issue of a new tag, with readers subscribed to it first. */
    const issueTo = async (suffix: string, names: string[]) => {
      const tag = await immediateTag(`${mark}${suffix}`)
      const readers: { email: string; id: number | string }[] = []
      for (const name of names) {
        const email = `${name}-${mark}${suffix}@pravaha-int.org`
        const { id } = await payload.create({
          collection: 'subscribers',
          data: {
            email,
            subscriptions: [{ status: 'subscribed', tag: tag.id }],
          } as never,
          overrideAccess: true,
        })
        readers.push({ email, id })
      }
      const post = await payload.create({
        collection: 'posts',
        data: {
          title: `int-${mark}${suffix} post`,
          slug: `int-${mark}${suffix}-post`,
          content: body('Refused.'),
          tags: [tag.id],
          _status: 'published',
        } as never,
        overrideAccess: true,
      })
      const issue = (
        await payload.find({
          collection: 'issues',
          depth: 0,
          overrideAccess: true,
          where: { 'source.value': { equals: post.id } },
        })
      ).docs[0]!
      return { issue, readers }
    }

    // Resend in permissive mode refuses every address that starts with
    // "refused" and creates the rest.
    const realFetch = globalThis.fetch
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (url, init) => {
        if (String(url) !== 'https://api.resend.com/emails/batch') {
          return realFetch(url, init)
        }
        const sent = JSON.parse(String(init!.body)) as { to: string[] }[]
        const refused = sent.flatMap((mail, index) =>
          mail.to[0]!.startsWith('refused') ? [index] : [],
        )
        return new Response(
          JSON.stringify({
            data: sent.flatMap((_, index) =>
              refused.includes(index) ? [] : [{ id: `m${index}` }],
            ),
            errors: refused.map((index) => ({
              index,
              message: 'Invalid `to` field.',
            })),
          }),
          { status: 200 },
        )
      })
    const warn = vi.spyOn(payload.logger, 'warn')
    const error = vi.spyOn(payload.logger, 'error')
    const mail = getMessagingOptions(payload).mail as {
      bulk?: unknown
      sender: { address?: string }
    }
    const { bulk } = mail
    const { address } = mail.sender
    mail.sender.address = 'news@pravaha-int.org'
    mail.bulk = resendBulk({ apiKey: 're_test' })
    try {
      // One reader refused: the send goes on and logs a warning.
      const some = await issueTo('s', ['kept', 'refused'])
      const refused = some.readers[1]!
      await runSend(String(some.issue.id))
      const warned = JSON.stringify(warn.mock.calls)
      expect(warned).not.toContain(refused.email)
      expect(warned).toContain(`subscriber ${refused.id}: Invalid`)

      // Every reader of a chunk refused: the issue fails, and its error is
      // logged and stored.
      const all = await issueTo('a', ['refused-1', 'refused-2'])
      await runSend(String(all.issue.id))
      const failed = await payload.findByID({
        collection: 'issues',
        depth: 0,
        id: all.issue.id,
        overrideAccess: true,
      })
      const stored = String((failed as { lastError?: string }).lastError)
      const logged = JSON.stringify(error.mock.calls)
      for (const reader of all.readers) {
        expect(stored).not.toContain(reader.email)
        expect(logged).not.toContain(reader.email)
      }
      expect(stored).toContain(`subscriber ${all.readers[0]!.id}`)
    } finally {
      mail.bulk = bulk
      mail.sender.address = address
      warn.mockRestore()
      error.mockRestore()
      fetchSpy.mockRestore()
    }
  })
})
