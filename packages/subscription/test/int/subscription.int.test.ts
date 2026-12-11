import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { messagingOptions } from '@pravahaone/payload-messaging'

import config, { AUTHOR_DOMAIN, STAFF_DOMAIN } from '../../dev/payload.config'
import { cancelIssueEndpoint } from '../../src/issues/cancel-endpoint'
import { countRecipientsUntil } from '../../src/issues/recipients'
import { resumeIssueEndpoint } from '../../src/issues/resume-endpoint'
import { hashToken, unsubscribeToken } from '../../src/lib/tokens'
import { CONFIRM_PATH } from '../../src/paths'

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
      expect(asked.status).toBe(200)
      expect(sent).toHaveBeenCalledTimes(1)
      mailed = /token=([^&\s"]+)/.exec(
        String(
          (sent.mock.calls[0]?.[0] as undefined | { text?: string })?.text,
        ),
      )?.[1]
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
      token: unsubscribeToken(payload.secret, after.id),
    })
    expect((await rowAt(address))!.subscriptions?.[0]?.status).toBe(
      'unsubscribed',
    )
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
    expect(
      (await call('post', '/confirm-subscription', { token })).status,
    ).toBe(400)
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
      expect(asked.status).toBe(200)
      const [message] = sent.mock.calls.map(
        ([args]) => args as { text: string },
      )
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
      expect(sent).toHaveBeenCalledTimes(1)
    } finally {
      sent.mockRestore()
    }
    expect(await rowAt(`fresh-${stamp}@pravaha-int.org`)).toMatchObject({
      account: fresh.id,
      subscriptions: [expect.objectContaining({ status: 'pending' })],
    })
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
    await payload.update({
      collection: 'users',
      data: { erasedAt: new Date().toISOString() } as never,
      id: erased.id,
      overrideAccess: true,
    })
    expect(await rowAt(leaving)).toBeUndefined()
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
    const mail = messagingOptions(payload).mail as {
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
      `token=${encodeURIComponent(unsubscribeToken(payload.secret, member.id))}`,
    )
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
    const statusOf = async () =>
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

    const mail = messagingOptions(payload).mail as {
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
      expect(await statusOf()).toBe('sending')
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
      expect(await statusOf()).toBe('failed')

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
      expect((await resume()).status).toBe(409)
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
      expect(await statusOf()).toBe('sent')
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

    const mail = messagingOptions(payload).mail as {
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
