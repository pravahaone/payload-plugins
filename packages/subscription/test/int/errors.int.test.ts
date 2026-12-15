import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  getPayload,
  handleEndpoints,
  type AfterErrorHook,
  type AuthStrategy,
  type Payload,
} from 'payload'

import config, { STAFF_DOMAIN } from '../../dev/payload.config'
import { getSubscriptionOptions } from '../../src/options'

/**
 * A refused request to the plugin's endpoints, answered by Payload's REST
 * layer as the app's API route would: in Payload's error shape, through the
 * app's `afterError` hooks, with the message key beside the sentence where a
 * visitor reads it.
 */

let payload: Payload
const afterError = vi.fn<AfterErrorHook>()

/** The user a request names in `x-test-user`, as a session would give it. */
const asHeader: AuthStrategy = {
  name: 'test-user',
  authenticate: async ({ headers, payload: app }) => {
    const id = headers.get('x-test-user')
    if (!id) return { user: null }
    // A find, not `findByID`, which the tests below make fail.
    const [user] = (
      await app.find({
        collection: 'users',
        depth: 0,
        limit: 1,
        overrideAccess: true,
        where: { id: { equals: id } },
      })
    ).docs
    return { user: user ? ({ ...user, collection: 'users' } as never) : null }
  },
}

const stamp = Date.now().toString(36)
let staff: { id: number | string }

beforeAll(async () => {
  payload = await getPayload({ config })
  payload.config.hooks.afterError = [afterError]
  payload.authStrategies = [asHeader, ...payload.authStrategies]
  staff = await payload.create({
    collection: 'users',
    data: {
      email: `errors-${stamp}${STAFF_DOMAIN}`,
      name: 'Staff',
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

/** A request to the app's API, as staff or signed out, and its answer. */
const answer = async (
  method: 'GET' | 'POST',
  path: string,
  { asStaff = false, body }: { asStaff?: boolean; body?: object } = {},
): Promise<{ body: Record<string, unknown>; status: number }> => {
  const headers = new Headers()
  if (asStaff) headers.set('x-test-user', String(staff.id))
  if (body) headers.set('Content-Type', 'application/json')
  const response = await handleEndpoints({
    config,
    request: new Request(new URL(`/api${path}`, 'http://localhost:3000'), {
      headers,
      method,
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
  })
  return {
    body: (await response.json()) as Record<string, unknown>,
    status: response.status,
  }
}

/** A post under a tag people subscribe to, and the issue publishing it made. */
const publishedPost = async (mark: string) => {
  const tag = await payload.create({
    collection: 'tags',
    data: {
      title: `errors-${mark} tag`,
      slug: `errors-${mark}-tag`,
      newsletter: { subscribable: true, frequency: 'immediate' },
    } as never,
    overrideAccess: true,
  })
  const post = await payload.create({
    collection: 'posts',
    data: {
      title: `errors-${mark} post`,
      slug: `errors-${mark}-post`,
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
  return { issue, post }
}

describe('a refused staff request', () => {
  it.each([
    ['/issues/1/cancel', 'You may not withdraw an issue.'],
    ['/issues/1/resume', 'You may not resume an issue.'],
    ['/issues/preview', 'You may not preview a second send.'],
    ['/issues/resend', 'You may not send a document again.'],
    ['/issues/test', 'You may not send a test of a document.'],
  ])(
    'to POST %s signed out answers 403 in Payload’s error shape, through the app’s hooks',
    async (path, message) => {
      afterError.mockClear()
      const answered = await answer('POST', path)
      expect(answered.status).toBe(403)
      expect(answered.body).toEqual({ errors: [{ message }] })
      expect(afterError).toHaveBeenCalledTimes(1)
    },
  )

  it('to cancel or resume an issue answers in Payload’s error shape', async () => {
    const { issue } = await publishedPost(`${stamp}a`)
    const missing = '01a27409-0000-7000-8000-000000000000'
    expect(
      await answer('POST', `/issues/${missing}/cancel`, { asStaff: true }),
    ).toEqual({
      body: { errors: [{ message: 'Issue not found.' }] },
      status: 404,
    })
    expect(
      await answer('POST', `/issues/${String(issue.id)}/resume`, {
        asStaff: true,
      }),
    ).toEqual({
      body: {
        errors: [
          { message: 'Only an issue whose send failed can be resumed.' },
        ],
      },
      status: 409,
    })
    await payload.update({
      collection: 'issues',
      data: { status: 'sending' } as never,
      id: issue.id,
      overrideAccess: true,
    })
    expect(
      await answer('POST', `/issues/${String(issue.id)}/cancel`, {
        asStaff: true,
      }),
    ).toEqual({
      body: {
        errors: [
          {
            message:
              'This issue has already started sending and cannot be cancelled; what has gone out has gone out.',
          },
        ],
      },
      status: 409,
    })
  })

  it('to send a document again answers in Payload’s error shape', async () => {
    const { post } = await publishedPost(`${stamp}r`)
    const draft = await payload.create({
      collection: 'posts',
      data: { title: `errors-${stamp} draft`, slug: `errors-${stamp}-draft` },
      draft: true,
      overrideAccess: true,
    })
    const untagged = await payload.create({
      collection: 'posts',
      data: {
        title: `errors-${stamp} untagged`,
        slug: `errors-${stamp}-untagged`,
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    const resend = (body: object) =>
      answer('POST', '/issues/resend', { asStaff: true, body })
    expect(await resend({ collection: 'posts', id: post.id })).toEqual({
      body: {
        errors: [
          {
            message:
              'Say why this is being sent again; the reason is recorded on the issue.',
          },
        ],
      },
      status: 400,
    })
    expect(await resend({ collection: 'tags', reason: 'Again.' })).toEqual({
      body: {
        errors: [{ message: 'Name a document of a collection that mails.' }],
      },
      status: 400,
    })
    expect(
      await resend({
        collection: 'posts',
        id: '01a27409-0000-7000-8000-000000000000',
        reason: 'Again.',
      }),
    ).toEqual({
      body: { errors: [{ message: 'Document not found.' }] },
      status: 404,
    })
    expect(
      await resend({ collection: 'posts', id: draft.id, reason: 'Again.' }),
    ).toEqual({
      body: { errors: [{ message: 'Only a published document can be sent.' }] },
      status: 409,
    })
    expect(
      await resend({ collection: 'posts', id: untagged.id, reason: 'Again.' }),
    ).toEqual({
      body: {
        errors: [
          {
            message:
              'The document is under no tag that people can subscribe to.',
          },
        ],
      },
      status: 409,
    })
  })

  it('to look up a second send while the database fails answers 500, not 404', async () => {
    const { post } = await publishedPost(`${stamp}d`)
    const failing = vi
      .spyOn(payload, 'findByID')
      .mockRejectedValueOnce(new Error('the database went away'))
    try {
      const answered = await answer('POST', '/issues/preview', {
        asStaff: true,
        body: { collection: 'posts', id: post.id },
      })
      expect(answered.status).toBe(500)
    } finally {
      failing.mockRestore()
    }
  })

  it('to test a document answers in Payload’s error shape', async () => {
    const { post } = await publishedPost(`${stamp}t`)
    const test = (body: object) =>
      answer('POST', '/issues/test', { asStaff: true, body })
    expect(await test({ collection: 'tags', id: post.id })).toEqual({
      body: {
        errors: [{ message: 'Name a document of a collection that mails.' }],
      },
      status: 400,
    })
    expect(await test({ collection: 'posts', id: post.id })).toEqual({
      body: { errors: [{ message: 'The document has nothing to send.' }] },
      status: 409,
    })
  })

  it('to test a document while the database fails answers 500, not 409', async () => {
    const { post } = await publishedPost(`${stamp}u`)
    const failing = vi
      .spyOn(payload, 'findByID')
      .mockRejectedValueOnce(new Error('the database went away'))
    try {
      const answered = await answer('POST', '/issues/test', {
        asStaff: true,
        body: { collection: 'posts', id: post.id },
      })
      expect(answered.status).toBe(500)
    } finally {
      failing.mockRestore()
    }
  })
})

describe('a refused visitor request', () => {
  it('to subscribe with a failed captcha answers 403 with the key the page words it by', async () => {
    const { captcha } = getSubscriptionOptions(payload)
    const { verify } = captcha
    captcha.verify = async () => ({ ok: false, reason: 'test' })
    afterError.mockClear()
    try {
      const answered = await answer('POST', '/subscribers/subscribe', {
        body: {
          email: `captcha-${stamp}@pravaha-int.org`,
          tags: ['any'],
        },
      })
      expect(answered.status).toBe(403)
      expect(answered.body).toMatchObject({
        errors: [
          {
            data: { refusal: { key: 'subscription.refusals.captchaFailed' } },
            message:
              'Verification failed. Please complete the challenge and try again.',
          },
        ],
      })
      expect(afterError).toHaveBeenCalledTimes(1)
    } finally {
      captcha.verify = verify
    }
  })

  it('to confirm with a link that is no longer valid answers 400 with its key', async () => {
    const answered = await answer('POST', '/subscribers/confirm-subscription', {
      body: { token: `stale-${stamp}` },
    })
    expect(answered.status).toBe(400)
    expect(answered.body).toMatchObject({
      errors: [
        {
          data: { refusal: { key: 'subscription.refusals.linkInvalid' } },
          message: 'That confirmation link is no longer valid.',
        },
      ],
    })
  })

  it.each(['GET', 'POST'] as const)(
    'to %s the preferences signed out answers 401 with its key',
    async (method) => {
      const answered = await answer(method, '/subscribers/preferences', {
        ...(method === 'POST' ? { body: { tags: [] } } : {}),
      })
      expect(answered.status).toBe(401)
      expect(answered.body).toMatchObject({
        errors: [
          {
            data: {
              refusal: { key: 'subscription.refusals.signInRequired' },
            },
            message: 'You must be signed in.',
          },
        ],
      })
    },
  )
})
