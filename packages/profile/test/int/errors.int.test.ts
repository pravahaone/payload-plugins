import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  getPayload,
  handleEndpoints,
  type AfterErrorHook,
  type AuthStrategy,
  type Payload,
} from 'payload'

import { hashToken } from '@pravahaone/shared/payload'

import config, { STAFF_DOMAIN } from '../../dev/payload.config'
import { getAuth } from '../../src/auth'

/**
 * A refused request to the plugin's endpoints, answered by Payload's REST
 * layer as the app's API route would: in Payload's error shape, through the
 * app's `afterError` hooks, with the message key beside the sentence where a
 * member or a visitor reads it.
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
const password = 'int-test-password-1'
/** An id no row has. */
const MISSING = '01a27409-0000-7000-8000-000000000000'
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
      password,
    } as never,
    overrideAccess: true,
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

type Answer = { body: Record<string, unknown>; status: number }

/** A request to the app's API, as staff, with a session's cookie, or signed out, and its answer. */
const answer = async (
  method: 'GET' | 'POST',
  path: string,
  {
    asStaff = false,
    body,
    cookie,
  }: { asStaff?: boolean; body?: object; cookie?: string } = {},
): Promise<Answer> => {
  const headers = new Headers()
  if (asStaff) headers.set('x-test-user', String(staff.id))
  if (cookie) headers.set('cookie', cookie)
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

/** Payload's error body for one refusal with no data. */
const refused = (message: string) => ({ errors: [{ message }] })

/** A member with a verified address, and the cookie of a session just opened. */
const signedInMember = async (mark: string) => {
  const auth = getAuth(payload)
  const email = `errors-${mark}-${stamp}@example.test`
  await auth.api.signUpEmail({ body: { email, name: 'Member', password } })
  const member = (
    await payload.find({
      collection: 'users',
      depth: 0,
      overrideAccess: true,
      where: { email: { equals: email } },
    })
  ).docs[0]!
  await payload.update({
    collection: 'users',
    data: { emailVerified: true } as never,
    id: member.id,
    overrideAccess: true,
  })
  const signedIn = await auth.api.signInEmail({
    body: { email, password },
    returnHeaders: true,
  })
  const cookie = signedIn.headers
    .getSetCookie()
    .map((each) => each.split(';')[0])
    .join('; ')
  return { cookie, email, member }
}

/** Makes the next `findByID` fail as a dropped database would. */
const failNextFindByID = () =>
  vi
    .spyOn(payload, 'findByID')
    .mockRejectedValueOnce(new Error('the database went away'))

describe('a refused staff request', () => {
  it.each([
    ['/users/1/erase', 'Only an admin may erase a user.'],
    ['/users/1/memorialize', 'Only an admin may memorialize an account.'],
    [
      '/users/1/reassign-records',
      'Only an admin may reassign records between profiles.',
    ],
    [
      '/users/1/resend-verification',
      'Only staff may resend a verification email.',
    ],
    ['/users/1/merge-requests', 'Only staff may start a merge.'],
    ['/user-merge-requests/1/execute', 'Only staff may execute a merge.'],
  ])(
    'to POST %s signed out answers 403 in Payload’s error shape, through the app’s hooks',
    async (path, message) => {
      afterError.mockClear()
      const answered = await answer('POST', path)
      expect(answered.status).toBe(403)
      expect(answered.body).toEqual(refused(message))
      expect(afterError).toHaveBeenCalledTimes(1)
    },
  )

  it('about an account or a merge request that is not there answers 404', async () => {
    const asStaff = { asStaff: true }
    expect(await answer('POST', `/users/${MISSING}/erase`, asStaff)).toEqual({
      body: refused('User not found.'),
      status: 404,
    })
    expect(
      await answer('POST', `/users/${MISSING}/memorialize`, asStaff),
    ).toEqual({ body: refused('User not found.'), status: 404 })
    expect(
      await answer('POST', `/users/${MISSING}/resend-verification`, asStaff),
    ).toEqual({ body: refused('User not found.'), status: 404 })
    expect(
      await answer('POST', `/users/${MISSING}/merge-requests`, {
        asStaff: true,
        body: { loserEmail: `nobody-${stamp}@example.test` },
      }),
    ).toEqual({ body: refused('Account not found.'), status: 404 })
    expect(
      await answer('POST', `/user-merge-requests/${MISSING}/execute`, {
        asStaff: true,
        body: {
          confirmLoserEmail: `a-${stamp}@example.test`,
          confirmSurvivorEmail: `b-${stamp}@example.test`,
        },
      }),
    ).toEqual({ body: refused('Merge request not found.'), status: 404 })
  })

  it('to reassign records without what it needs answers 400', async () => {
    const reassign = (body: object) =>
      answer('POST', `/users/${String(staff.id)}/reassign-records`, {
        asStaff: true,
        body,
      })
    expect(await reassign({ reason: 'Two profiles.' })).toEqual({
      body: refused('Missing toUserId.'),
      status: 400,
    })
    expect(
      await reassign({ reason: 'Two profiles.', toUserId: staff.id }),
    ).toEqual({
      body: refused('toUserId must be a different profile.'),
      status: 400,
    })
    expect(await reassign({ toUserId: MISSING })).toEqual({
      body: refused('A reason is required and is logged with this action.'),
      status: 400,
    })
  })

  it.each([
    ['/users/:id/memorialize', {}],
    ['/users/:id/resend-verification', {}],
    ['/users/:id/merge-requests', { loserEmail: 'other@example.test' }],
    [
      '/user-merge-requests/:id/execute',
      {
        confirmLoserEmail: 'a@example.test',
        confirmSurvivorEmail: 'b@example.test',
      },
    ],
  ])(
    'to %s while the database fails answers 500, not 404',
    async (path, body) => {
      const failing = failNextFindByID()
      try {
        const answered = await answer(
          'POST',
          path.replace(':id', String(staff.id)),
          { asStaff: true, body },
        )
        expect(answered.status).toBe(500)
      } finally {
        failing.mockRestore()
      }
    },
  )

  it('to erase while the database fails answers 500 naming the phase, not 404', async () => {
    const failing = failNextFindByID()
    try {
      const answered = await answer(
        'POST',
        `/users/${String(staff.id)}/erase`,
        { asStaff: true },
      )
      expect(answered.status).toBe(500)
      expect(answered.body).toMatchObject({
        errors: [
          {
            data: { detail: 'the database went away', phase: 'load' },
            message:
              'Erasure failed during "load" and may be incomplete. Re-run once the cause is fixed: erase is idempotent.',
          },
        ],
      })
    } finally {
      failing.mockRestore()
    }
  })

  it('to erase an account whose clean-up fails answers 500 naming the steps', async () => {
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `erase-fails-${stamp}@example.test`,
        name: 'Failing',
        password,
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'pending-email-links',
      data: {
        address: `pending-${stamp}@example.test`,
        owner: member.id,
        tokenExpiresAt: new Date(Date.now() + 60_000).toISOString(),
        tokenHash: `errors-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const hooks = payload.collections['pending-email-links'].config.hooks
    const fail = () => {
      throw new Error('the database is away')
    }
    hooks.beforeDelete.push(fail)
    afterError.mockClear()
    try {
      const answered = await answer(
        'POST',
        `/users/${String(member.id)}/erase`,
        { asStaff: true },
      )
      expect(answered.status).toBe(500)
      expect(answered.body).toMatchObject({
        errors: [
          {
            data: { failed: ['clearing pending addresses'] },
            message:
              'Erasure is incomplete: clearing pending addresses failed. Re-run once the cause is fixed: erase is idempotent.',
          },
        ],
      })
      expect(afterError).toHaveBeenCalledTimes(1)
    } finally {
      hooks.beforeDelete.splice(hooks.beforeDelete.indexOf(fail), 1)
    }
  })

  it('to reassign records when a step fails answers 500 naming the step', async () => {
    const [from, to] = await Promise.all(
      ['from', 'to'].map((side) =>
        payload.create({
          collection: 'users',
          data: {
            email: `reassign-${side}-${stamp}@example.test`,
            password,
          } as never,
          overrideAccess: true,
        }),
      ),
    )
    const create = payload.create.bind(payload)
    const failing = vi
      .spyOn(payload, 'create')
      .mockImplementation(((args: { collection: string }) =>
        args.collection === 'user-journal'
          ? Promise.reject(new Error('the journal is down'))
          : create(args as never)) as never)
    try {
      const answered = await answer(
        'POST',
        `/users/${String(from!.id)}/reassign-records`,
        {
          asStaff: true,
          body: { reason: 'Two profiles.', toUserId: to!.id },
        },
      )
      expect(answered.status).toBe(500)
      expect(answered.body).toMatchObject({
        errors: [
          {
            data: { step: 'writing the audit trail' },
            message:
              'Could not reassign records (failed while writing the audit trail).',
          },
        ],
      })
    } finally {
      failing.mockRestore()
    }
  })
})

describe('a refused member request', () => {
  it.each([
    ['GET', '/users/account-deletion-impact'],
    ['GET', '/users/export-data'],
    ['GET', '/users/related-people'],
    ['POST', '/users/cancel-account-deletion'],
    ['POST', '/users/request-add-email'],
    ['POST', '/users/verify-phone'],
  ] as const)(
    'to %s %s signed out answers 401 with the key the page words it by',
    async (method, path) => {
      afterError.mockClear()
      const answered = await answer(method, path, {
        ...(method === 'POST' ? { body: {} } : {}),
      })
      expect(answered.status).toBe(401)
      expect(answered.body).toMatchObject({
        errors: [
          {
            data: { refusal: { key: 'profile.refusals.signInRequired' } },
            message: 'You must be signed in.',
          },
        ],
      })
      expect(afterError).toHaveBeenCalledTimes(1)
    },
  )

  it.each([
    ['/users/confirm-account-deletion'],
    ['/users/confirm-add-email'],
    ['/users/preview-add-email'],
    ['/users/revert-email'],
    ['/users/preview-relationship-invitation'],
    [`/user-merge-requests/${MISSING}/confirm`],
  ])(
    'to POST %s with a link that is no longer valid answers 400 with its key',
    async (path) => {
      const answered = await answer('POST', path, {
        body: { token: `stale-${stamp}` },
      })
      expect(answered.status).toBe(400)
      expect(answered.body).toMatchObject({
        errors: [
          {
            data: { refusal: { key: 'profile.refusals.linkInvalid' } },
            message: 'That link is no longer valid.',
          },
        ],
      })
    },
  )

  it('to confirm a merge while the database fails answers 500, not 400', async () => {
    const later = new Date(Date.now() + 60 * 60 * 1000).toISOString()
    const [survivor, loser] = await Promise.all(
      ['stays', 'goes'].map((side) =>
        payload.create({
          collection: 'users',
          data: {
            email: `merge-${side}-${stamp}@example.test`,
            password,
          } as never,
          overrideAccess: true,
        }),
      ),
    )
    const request = await payload.create({
      collection: 'user-merge-requests',
      data: {
        loser: loser!.id,
        loserEmailSnapshot: loser!.email,
        loserTokenExpiresAt: later,
        loserTokenHash: hashToken(`loser-${stamp}`),
        status: 'pending',
        survivor: survivor!.id,
        survivorEmailSnapshot: survivor!.email,
        survivorTokenExpiresAt: later,
        survivorTokenHash: hashToken(`survivor-${stamp}`),
      } as never,
      overrideAccess: true,
    })
    const failing = failNextFindByID()
    try {
      const answered = await answer(
        'POST',
        `/user-merge-requests/${String(request.id)}/confirm`,
        { body: { token: `survivor-${stamp}` } },
      )
      expect(answered.status).toBe(500)
    } finally {
      failing.mockRestore()
    }
  })

  it('to ask again too soon answers 429 with the wait in its data', async () => {
    const { cookie, member } = await signedInMember('soon')
    await payload.kv.set(`profile:add-email:${String(member.id)}`, {
      at: Date.now(),
    })
    const answered = await answer('POST', '/users/request-add-email', {
      body: { newEmail: `another-${stamp}@example.test` },
      cookie,
    })
    expect(answered.status).toBe(429)
    expect(answered.body).toMatchObject({
      errors: [
        {
          data: {
            refusal: { key: 'profile.refusals.linkSentRecently' },
            retryAfterMs: expect.any(Number),
          },
          message:
            'A link was sent a moment ago. Wait a minute before asking for another.',
        },
      ],
    })
  })

  it('to change the address with a wrong password answers 400 with its key', async () => {
    const { cookie } = await signedInMember('wrong')
    const answered = await answer('POST', '/users/request-email-change', {
      body: {
        newEmail: `moved-${stamp}@example.test`,
        password: 'not-the-password',
      },
      cookie,
    })
    expect(answered.status).toBe(400)
    expect(answered.body).toMatchObject({
      errors: [
        { data: { refusal: { key: 'profile.refusals.passwordWrong' } } },
      ],
    })
  })

  it('whose change of address fails answers 500 with the key, not a hidden message', async () => {
    const { cookie, email } = await signedInMember('fails')
    const { api } = getAuth(payload)
    const failing = vi
      .spyOn(api, 'changeEmail')
      .mockRejectedValueOnce(new Error('the mail provider is away'))
    try {
      const answered = await answer('POST', '/users/request-email-change', {
        body: { newEmail: `moved-${email}`, password },
        cookie,
      })
      expect(answered.status).toBe(500)
      expect(answered.body).toMatchObject({
        errors: [
          {
            data: {
              refusal: { key: 'profile.refusals.emailChangeNotStarted' },
            },
            message: 'Could not start the email change. Try again.',
          },
        ],
      })
    } finally {
      failing.mockRestore()
    }
  })
})
