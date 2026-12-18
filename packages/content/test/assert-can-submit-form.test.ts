import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  FORM_HONEYPOT,
  assertCanSubmitForm,
  assertAnswerList,
} from '../src/forms/assert-can-submit-form'
import { resolveContentOptions } from '../src/options'

type Args = Parameters<typeof assertCanSubmitForm>[0]

/** The site's captcha check the module was installed with; none by default. */
let verify:
  | ((token: null | string, action: string) => Promise<{ ok: boolean }>)
  | undefined

const request = ({
  api = 'REST',
  body = {},
  recent = 0,
  token,
  user = null,
}: {
  api?: 'local' | 'REST'
  body?: Record<string, unknown>
  recent?: number
  token?: string
  user?: null | { collection?: string; id: number }
} = {}) => {
  const count = vi.fn(async () => ({ totalDocs: recent }))
  const req = {
    data: body,
    headers: new Headers(token ? { 'x-captcha-response': token } : {}),
    payload: {
      collections: {},
      config: {
        custom: {
          'pravaha.content': resolveContentOptions({
            captcha: { verify },
          }),
        },
      },
      count,
      db: { updateOne: vi.fn(async () => ({ id: 7 })) },
      findByID: vi.fn(async () => ({ fields: [] })),
      logger: { warn: vi.fn() },
    },
    payloadAPI: api,
    transactionID: 1,
    user,
  }
  return { count, req: req as unknown as Args['req'] }
}

const runAssertCanSubmitForm = (
  req: Args['req'],
  operation: 'create' | 'update' = 'create',
) =>
  assertCanSubmitForm({
    collection: {} as Args['collection'],
    context: {},
    data: { form: 7, submissionData: [] },
    operation,
    req,
  } as Args)

const refusal = async (run: Promise<unknown>) => {
  try {
    await run
  } catch (error) {
    const { data, status } = error as {
      data: { refusal: { key: string } }
      status: number
    }
    return { key: data.refusal.key, status }
  }
  return null
}

afterEach(() => {
  verify = undefined
})

describe('assertCanSubmitForm', () => {
  it('lets a visitor through where no challenge is configured', async () => {
    const { count, req } = request()
    await expect(runAssertCanSubmitForm(req)).resolves.toMatchObject({
      form: 7,
    })
    expect(count).toHaveBeenCalledOnce()
  })

  it('refuses a filled honeypot with the sentence any failure gets', async () => {
    const { req } = request({
      body: { [FORM_HONEYPOT]: 'https://spam.example' },
    })
    expect(await refusal(runAssertCanSubmitForm(req))).toEqual({
      key: 'content.form.refusals.notSent',
      status: 400,
    })
  })

  it('refuses a visitor the app’s check refuses', async () => {
    verify = async (token) => ({ ok: Boolean(token) })
    const { count, req } = request()
    expect(await refusal(runAssertCanSubmitForm(req))).toEqual({
      key: 'content.form.refusals.captcha',
      status: 403,
    })
    expect(count).not.toHaveBeenCalled()
  })

  it('asks the app to check the token for the form action', async () => {
    const check = vi.fn(async () => ({ ok: true }))
    verify = check
    await expect(
      runAssertCanSubmitForm(request({ token: 'a-token' }).req),
    ).resolves.toBeTruthy()
    expect(check).toHaveBeenCalledWith('a-token', 'form')
  })

  it('does not challenge an account holder', async () => {
    verify = async () => ({ ok: false })
    const { req } = request({ user: { id: 1 } })
    await expect(runAssertCanSubmitForm(req)).resolves.toBeTruthy()
  })

  it('stops a form that has been sent too often in a short while', async () => {
    const { count, req } = request({ recent: 30 })
    expect(await refusal(runAssertCanSubmitForm(req))).toEqual({
      key: 'content.form.refusals.tooMany',
      status: 429,
    })
    expect(count).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'form-submissions',
        where: {
          and: [
            { form: { equals: 7 } },
            { createdAt: { greater_than: expect.any(String) } },
          ],
        },
      }),
    )
  })

  it('counts a signed-in sender by their own submissions alone', async () => {
    const { count, req } = request({
      recent: 30,
      user: { collection: 'users', id: 1 },
    })
    expect(await refusal(runAssertCanSubmitForm(req))).toEqual({
      key: 'content.form.refusals.tooMany',
      status: 429,
    })
    expect(count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          and: [
            { form: { equals: 7 } },
            { createdAt: { greater_than: expect.any(String) } },
            { createdBy: { equals: { relationTo: 'users', value: 1 } } },
          ],
        },
      }),
    )
  })

  it('leaves the Local API and an update alone', async () => {
    verify = async () => ({ ok: false })
    const local = request({ api: 'local', body: { [FORM_HONEYPOT]: 'x' } })
    await expect(runAssertCanSubmitForm(local.req)).resolves.toBeTruthy()
    const update = request({ body: { [FORM_HONEYPOT]: 'x' } })
    await expect(
      runAssertCanSubmitForm(update.req, 'update'),
    ).resolves.toBeTruthy()
    expect(local.count).not.toHaveBeenCalled()
    expect(update.count).not.toHaveBeenCalled()
  })
})

describe('assertAnswerList', () => {
  const check = (
    submissionData: unknown,
    {
      api = 'REST',
      form = 7 as unknown,
      operation = 'create',
    }: { api?: string; form?: unknown; operation?: string } = {},
  ) =>
    Promise.resolve().then(() =>
      assertAnswerList({
        args: { data: { form, submissionData } },
        operation,
        req: {
          payload: {
            collections: {},
            config: {
              custom: { 'pravaha.content': resolveContentOptions({}) },
            },
            db: { defaultIDType: 'number' },
          },
          payloadAPI: api,
        },
      } as never),
    )

  it('refuses answers that are not a list of `{ field, value }`', async () => {
    for (const answers of ['x', { field: 'a' }, [1], [null], [{ value: 1 }]]) {
      expect(await refusal(check(answers))).toEqual({
        key: 'content.form.refusals.notSent',
        status: 400,
      })
    }
  })

  it('takes a form id given as text on a database of number ids', async () => {
    await expect(check([], { form: '7' })).resolves.toBeUndefined()
    expect(await refusal(check([], { form: 'seven' }))).toEqual({
      key: 'content.form.refusals.notSent',
      status: 400,
    })
  })

  it('takes a list of answers, or none', async () => {
    for (const answers of [[{ field: 'a', value: 1 }], [], undefined]) {
      await expect(check(answers)).resolves.toBeUndefined()
    }
  })

  it('leaves the Local API and an update alone', async () => {
    await expect(check('x', { api: 'local' })).resolves.toBeUndefined()
    await expect(check('x', { operation: 'update' })).resolves.toBeUndefined()
  })
})
