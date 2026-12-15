import { describe, expect, it } from 'vitest'

import { formatRefusalMessage, getRefusal } from '../src'
import { createRefusalResponse, createRefusalError } from '../src/payload'

const messages: Record<string, string> = {
  'demo.refusals.full': 'Only {left} places are left.',
  'demo.refusals.invalidPhone': 'That does not look like a phone number.',
}
const t = Object.assign(
  (key: string, values?: Record<string, number | string>) =>
    (messages[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) =>
      String(values?.[name]),
    ),
  { has: (key: string) => key in messages },
)

describe('a refusal', () => {
  it('travels in an APIError’s data, as Payload returns it', () => {
    const error = createRefusalError(
      409,
      'demo.refusals.full',
      'Only 2 places are left.',
      {
        left: 2,
      },
    )

    expect(error.status).toBe(409)
    expect(error.message).toBe('Only 2 places are left.')

    // What Payload's `formatErrors` answers with.
    const body = { errors: [{ data: error.data, message: error.message }] }

    expect(getRefusal(body)).toEqual({
      key: 'demo.refusals.full',
      values: { left: 2 },
    })
  })

  it('travels beside the sentence in an endpoint’s own JSON', async () => {
    const response = createRefusalResponse(429, 'demo.refusals.full', 'Full.', {
      extra: { retryAfterMs: 5 },
      field: 'error',
    })

    expect(response.status).toBe(429)
    expect(await response.json()).toEqual({
      error: 'Full.',
      refusal: { key: 'demo.refusals.full' },
      retryAfterMs: 5,
    })
  })

  it('is worded by its key, with its values', () => {
    const body = { refusal: { key: 'demo.refusals.full', values: { left: 2 } } }

    expect(formatRefusalMessage({ body, fallback: 'Failed.', t })).toBe(
      'Only 2 places are left.',
    )
  })

  it('from a field validator is worded by the map of its sentences', () => {
    const body = {
      errors: [
        {
          data: {
            errors: [
              { message: 'Invalid phone number', path: 'phones.0.number' },
            ],
          },
          message: 'The following field is invalid: Phones 1 > Number',
        },
      ],
    }

    expect(
      formatRefusalMessage({
        body,
        fallback: 'Failed.',
        sentences: { 'Invalid phone number': 'demo.refusals.invalidPhone' },
        t,
      }),
    ).toBe('That does not look like a phone number.')
  })

  it('never shows the server’s sentence', () => {
    for (const body of [
      { message: 'Something in English.' },
      { errors: [{ message: 'Something in English.' }] },
      { refusal: { key: 'demo.refusals.unknown' } },
      { errors: [{ data: { errors: [{ message: 'Unmapped sentence' }] } }] },
      null,
      'not json',
    ]) {
      expect(formatRefusalMessage({ body, fallback: 'Failed.', t })).toBe(
        'Failed.',
      )
    }
  })
})
