import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, handleEndpoints, type Payload } from 'payload'

import config from '../../dev/payload.config'

/**
 * An answer posted as a list (`[1, 2]`) is checked as the text
 * `getAnswerText` gives (its JSON), and that text is what is stored, not
 * the list as Postgres array text (`{"1","2"}`).
 */

let payload: Payload
let form: number | string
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
      fields: [{ blockType: 'textarea', label: 'Message', name: 'message' }],
      submitButtonLabel: 'Send',
      title: `List-answer ${stamp}`,
    } as never,
    overrideAccess: true,
  })
  form = created.id
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const post = async (value: unknown) => {
  const response = await handleEndpoints({
    config,
    request: new Request('http://localhost:3000/api/form-submissions', {
      body: JSON.stringify({
        form,
        submissionData: [{ field: 'message', value }],
      }),
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    }),
  })
  const body = (await response.json()) as { doc?: { id: number | string } }
  return { id: body.doc?.id, status: response.status }
}

const stored = async (id: number | string) =>
  (
    (await payload.findByID({
      collection: 'form-submissions',
      depth: 0,
      id,
      overrideAccess: true,
    })) as { submissionData?: { value?: unknown }[] }
  ).submissionData?.[0]?.value

describe('an answer posted as a list', () => {
  it('is stored as the text that was checked, not as Postgres array text', async () => {
    const list = await post([1, 2])
    expect(list.status, 'the list answer was taken').toBe(201)
    expect
      .soft(await stored(list.id!), 'stored value for [1, 2]')
      .toBe(JSON.stringify([1, 2]))

    // An object, for comparison (the report saw it stored as JSON).
    const object = await post({ a: 1 })
    expect(object.status).toBe(201)
    expect
      .soft(await stored(object.id!), 'stored value for {a: 1}')
      .toBe(JSON.stringify({ a: 1 }))
  })
})
