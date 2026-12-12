import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  createPayloadRequest,
  getPayload,
  handleEndpoints,
  type Payload,
} from 'payload'

import config from '../../dev/payload.config'

/**
 * How often a form may be sent over the web in ten minutes: 30 times by one
 * account, and 30 times by every visitor who is not signed in together, so
 * one account cannot close a form for anyone else.
 */

let payload: Payload
const stamp = Date.now().toString(36)
let accounts = 0

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const text = (value: string) => ({
  root: {
    type: 'root',
    children: [
      {
        type: 'paragraph',
        children: [{ type: 'text', text: value, version: 1 }],
        version: 1,
      },
    ],
    direction: 'ltr',
    format: '',
    indent: 0,
    version: 1,
  },
})

const makeForm = (doNotRecordSender = false) =>
  payload.create({
    collection: 'forms',
    data: {
      confirmationMessage: text('Thank you.'),
      confirmationType: 'message',
      doNotRecordSender,
      fields: [{ blockType: 'textarea', label: 'Message', name: 'message' }],
      routes: [],
      submitButtonLabel: 'Send',
      title: `Limit ${stamp}`,
    } as never,
    overrideAccess: true,
  })

const makeAccount = async () => {
  accounts += 1
  const account = await payload.create({
    collection: 'users',
    data: {
      email: `limit-${stamp}-${accounts}@example.com`,
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })
  return { ...account, collection: 'users' }
}

/** A post as the web makes it, by an account or a visitor: its status. */
const post = async (form: number | string, user?: unknown) => {
  const req = await createPayloadRequest({ payload })
  req.payloadAPI = 'REST'
  if (user) req.user = user as never
  try {
    await payload.create({
      collection: 'form-submissions',
      data: {
        form,
        submissionData: [{ field: 'message', value: 'Hello' }],
      } as never,
      req,
    } as never)
    return 201
  } catch (error) {
    return (error as { status?: number }).status ?? 500
  }
}

const times = async (count: number, send: () => Promise<number>) => {
  const statuses: number[] = []
  for (let i = 0; i < count; i += 1) statuses.push(await send())
  return statuses
}

describe('the limit on how often a form is sent', () => {
  it('stops one account at 30, and no one else', async () => {
    const form = await makeForm()
    const busy = await makeAccount()
    const other = await makeAccount()

    expect(new Set(await times(30, () => post(form.id, busy)))).toEqual(
      new Set([201]),
    )
    expect(await post(form.id, busy)).toBe(429)
    expect(await post(form.id, other)).toBe(201)
    expect(await post(form.id)).toBe(201)
  })

  it('stops the visitors who are not signed in at 30 together, and no account', async () => {
    const form = await makeForm()
    const account = await makeAccount()

    expect(new Set(await times(30, () => post(form.id)))).toEqual(
      new Set([201]),
    )
    expect(await post(form.id)).toBe(429)
    expect(await post(form.id, account)).toBe(201)
  })

  it('holds one account to 30 against a burst of parallel posts', async () => {
    const form = await makeForm()
    const account = await makeAccount()
    await Promise.allSettled(
      Array.from({ length: 40 }, () => post(form.id, account)),
    )
    const { totalDocs } = await payload.count({
      collection: 'form-submissions',
      overrideAccess: true,
      where: { form: { equals: form.id } },
    })
    expect(totalDocs).toBe(30)
  })

  it('counts an account with the visitors on a form that does not record who sent it', async () => {
    const form = await makeForm(true)
    const account = await makeAccount()

    expect(new Set(await times(30, () => post(form.id, account)))).toEqual(
      new Set([201]),
    )
    expect(await post(form.id)).toBe(429)
  })

  it('records the account on a post over the web, which it counts by', async () => {
    const form = await makeForm()
    const account = await makeAccount()
    const { token } = await payload.login({
      collection: 'users',
      data: { email: account.email, password: 'int-test-password-1' },
    })
    const response = await handleEndpoints({
      config,
      request: new Request('http://localhost:3000/api/form-submissions', {
        body: JSON.stringify({
          form: form.id,
          submissionData: [{ field: 'message', value: 'Hello' }],
        }),
        headers: {
          Authorization: `JWT ${token}`,
          'Content-Type': 'application/json',
        },
        method: 'POST',
      }),
    })
    expect(response.status).toBe(201)
    const { doc } = (await response.json()) as { doc: { id: string } }
    const stored = await payload.findByID({
      collection: 'form-submissions',
      depth: 0,
      id: doc.id,
      overrideAccess: true,
    })
    expect(stored.createdBy).toEqual({
      relationTo: 'users',
      value: account.id,
    })
  })
})
