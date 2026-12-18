import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, handleEndpoints, type Payload } from 'payload'

import config from '../../dev/payload.config'

/**
 * A submission posted to `/api/form-submissions` in a shape the form
 * builder does not take is refused as the visitor's fault, a 400 with the
 * plugin's refusal, never a server error.
 */

let payload: Payload
let form: number | string
let addressed: number | string
const stamp = Date.now().toString(36)

beforeAll(async () => {
  payload = await getPayload({ config })
  const created = await payload.create({
    collection: 'forms',
    data: {
      confirmationMessage: {
        root: {
          type: 'root',
          children: [
            {
              type: 'paragraph',
              children: [{ type: 'text', text: 'Thank you.', version: 1 }],
              version: 1,
            },
          ],
          direction: 'ltr',
          format: '',
          indent: 0,
          version: 1,
        },
      },
      confirmationType: 'message',
      fields: [
        { blockType: 'textarea', label: 'Message', name: 'message' },
        { blockType: 'email', label: 'Your email', name: 'email' },
      ],
      submitButtonLabel: 'Send',
      title: `Shape ${stamp}`,
    } as never,
    overrideAccess: true,
  })
  form = created.id
  const second = await payload.create({
    collection: 'forms',
    data: {
      confirmationMessage: created.confirmationMessage,
      confirmationType: 'message',
      emails: [{ emailTo: '{{contact}}', subject: `Thank you ${stamp}` }],
      fields: [{ blockType: 'text', label: 'Contact', name: 'contact' }],
      submitButtonLabel: 'Send',
      title: `Addressed ${stamp}`,
    } as never,
    overrideAccess: true,
  })
  addressed = second.id
})

afterAll(async () => {
  await payload.db.destroy?.()
})

/** Posts a body as a visitor's browser does, through Payload's REST API. */
const post = async (body: Record<string, unknown>) => {
  const response = await handleEndpoints({
    config,
    request: new Request('http://localhost:3000/api/form-submissions', {
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    }),
  })
  const answer = (await response.json()) as {
    errors?: { data?: { refusal?: { key?: string } } }[]
  }
  return {
    key: answer.errors?.[0]?.data?.refusal?.key,
    status: response.status,
  }
}

const NOT_SENT = { key: 'content.form.refusals.notSent', status: 400 }

describe('a submission whose answers are not a list of answers', () => {
  it('takes a well-formed one', async () => {
    expect(
      (
        await post({
          form,
          submissionData: [{ field: 'message', value: 'Hello' }],
        })
      ).status,
    ).toBe(201)
  })

  it.each([
    ['a string', 'x'],
    ['an object', { field: 'message', value: 'Hello' }],
    ['a list of numbers', [1, 2]],
    ['a list with an empty entry', [null]],
    ['a list of strings', ['message']],
    ['an answer with no field', [{ value: 'Hello' }]],
    ['an answer whose field is not a name', [{ field: 5, value: 'Hello' }]],
  ])('refuses %s with a 400', async (_, submissionData) => {
    expect(await post({ form, submissionData })).toEqual(NOT_SENT)
  })

  it('refuses them with no form named, too', async () => {
    expect(await post({ submissionData: 'x' })).toEqual(NOT_SENT)
  })
})

describe("an email field's answer", () => {
  const send = (address: string) =>
    post({
      form,
      submissionData: [
        { field: 'message', value: 'Hello' },
        { field: 'email', value: address },
      ],
    })

  it('takes one address, or none where the field is not required', async () => {
    expect((await send('someone@example.com')).status).toBe(201)
    expect((await send('')).status).toBe(201)
  })

  it("holds a field of any kind that the form's email is addressed to", async () => {
    const answer = (value: string) =>
      post({ form: addressed, submissionData: [{ field: 'contact', value }] })
    expect((await answer('someone@example.com')).status).toBe(201)
    expect(await answer('v1@example.com, v2@example.com')).toEqual(NOT_SENT)
  })

  it.each([
    ['a list', 'v1@example.com, v2@example.com,v3@example.org'],
    ['a second header', 'v1@example.com\r\nBcc: v2@example.com'],
    ['words', 'not an address'],
  ])('refuses %s with a 400', async (_, address) => {
    expect(await send(address)).toEqual(NOT_SENT)
  })
})

describe('a submission to a form that is not one', () => {
  it.each([
    ['a word', 'not-an-id'],
    ['an object', { id: 'x' }],
    ['a form that does not exist', '01937c2e-0000-7000-8000-000000000000'],
  ])('answers %s as not found, not as a server error', async (_, named) => {
    expect(
      (
        await post({
          form: named,
          submissionData: [{ field: 'message', value: 'Hello' }],
        })
      ).status,
    ).toBe(404)
  })
})
