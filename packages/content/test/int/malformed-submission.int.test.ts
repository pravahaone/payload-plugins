import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, handleEndpoints, type Payload } from 'payload'

import config from '../../dev/payload.config'

/**
 * Three bodies posted to `/api/form-submissions` are the visitor's fault,
 * refused with 400 (`content.form.refusals.notSent`), not a 500: an answer
 * with a NUL character, a `form` that is a number on a uuid database, and a
 * body of `null`. The NUL case writes no answer to the log.
 */

let payload: Payload
let form: number | string
const stamp = Date.now().toString(36)
const SECRET = `private-answer-${stamp}`
const logged: string[] = []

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
      title: `Malformed ${stamp}`,
    } as never,
    overrideAccess: true,
  })
  form = created.id
  // Keep what the logger writes, to look for the answers in it.
  for (const level of ['error', 'warn', 'info'] as const) {
    const original = payload.logger[level].bind(payload.logger)
    ;(payload.logger as unknown as Record<string, unknown>)[level] = (
      ...args: unknown[]
    ) => {
      logged.push(
        args
          .map((a) => {
            try {
              return typeof a === 'string'
                ? a
                : JSON.stringify(a, (_k, v) =>
                    v instanceof Error
                      ? { ...v, message: v.message, stack: v.stack }
                      : v,
                  )
            } catch {
              return String(a)
            }
          })
          .join(' '),
      )
      return (original as (...a: unknown[]) => void)(...args)
    }
  }
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const post = async (body: string) => {
  const response = await handleEndpoints({
    config,
    request: new Request('http://localhost:3000/api/form-submissions', {
      body,
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    }),
  })
  return response.status
}

describe('malformed form submissions', () => {
  it('control: a well-formed answer is taken', async () => {
    expect(
      await post(
        JSON.stringify({
          form,
          submissionData: [{ field: 'message', value: 'Hi' }],
        }),
      ),
    ).toBe(201)
  })

  it('refuses an answer with a NUL character as the visitor’s fault, and logs no answer', async () => {
    logged.length = 0
    const status = await post(
      JSON.stringify({
        form,
        submissionData: [{ field: 'message', value: `\u0000${SECRET}` }],
      }),
    )
    expect.soft(status, 'status for an answer holding \\u0000').toBe(400)
    expect
      .soft(
        logged.filter((line) => line.includes(SECRET)).length,
        'log lines that hold the visitor’s answer',
      )
      .toBe(0)
  })

  it('refuses a form id that is a number on a uuid database', async () => {
    expect
      .soft(
        await post(
          JSON.stringify({
            form: 123456789012,
            submissionData: [{ field: 'message', value: 'Hi' }],
          }),
        ),
        'status for form: 123456789012',
      )
      .toBe(400)
  })

  it('refuses a body of null', async () => {
    expect.soft(await post('null'), 'status for a body of null').toBe(400)
  })
})
