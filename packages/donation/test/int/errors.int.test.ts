import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  getPayload,
  handleEndpoints,
  type AfterErrorHook,
  type Payload,
} from 'payload'

import config from '../../dev/payload.config'

/**
 * A refused request to the plugin's endpoints, answered by Payload's REST
 * layer as the app's API route would: in Payload's error shape, through the
 * app's `afterError` hooks, with the message key beside the sentence where a
 * donor or a visitor reads it.
 */

let payload: Payload
const afterError = vi.fn<AfterErrorHook>()

beforeAll(async () => {
  payload = await getPayload({ config })
  payload.config.hooks.afterError = [afterError]
})

afterAll(async () => {
  await payload.db.destroy?.()
})

/** A signed-out request to the app's API, and its status and parsed body. */
const answer = async (
  method: 'GET' | 'POST',
  path: string,
  body?: object,
): Promise<{ body: Record<string, unknown>; status: number }> => {
  const response = await handleEndpoints({
    config,
    request: new Request(new URL(`/api${path}`, 'http://localhost:3000'), {
      method,
      ...(body
        ? {
            body: JSON.stringify(body),
            headers: { 'Content-Type': 'application/json' },
          }
        : {}),
    }),
  })
  return {
    body: (await response.json()) as Record<string, unknown>,
    status: response.status,
  }
}

describe('a refused request', () => {
  it.each([
    [
      'POST',
      '/donations/1/send-receipt',
      403,
      'Only whoever keeps the ledger of donations may send a receipt.',
    ],
    ['GET', '/donation-letters/verify', 400, 'Missing code.'],
    [
      'GET',
      '/donation-letters/verify?code=nonsense',
      404,
      'Not a recognized verification code.',
    ],
    [
      'GET',
      '/donation-letters/code?type=unknown',
      400,
      'Unknown or missing type.',
    ],
    [
      'GET',
      '/donation-letters/signature-stamp?type=donation',
      400,
      'Missing id.',
    ],
  ] as const)(
    'to %s %s answers %i in Payload’s error shape, through the app’s hooks',
    async (method, path, status, message) => {
      afterError.mockClear()
      const answered = await answer(method, path)
      expect(answered.status).toBe(status)
      expect(answered.body).toEqual({ errors: [{ message }] })
      expect(afterError).toHaveBeenCalledTimes(1)
    },
  )

  it.each([
    ['GET', '/donation-letters/code?type=annual&year=2026'],
    ['GET', '/donation-letters/identities'],
    ['POST', '/recurring-donations/portal'],
  ] as const)(
    'to %s %s answers 401 with the key the page words it by',
    async (method, path) => {
      const answered = await answer(method, path)
      expect(answered.status).toBe(401)
      expect(answered.body).toMatchObject({
        errors: [
          {
            data: { refusal: { key: 'donation.refusals.signInRequired' } },
            message: 'You must be signed in.',
          },
        ],
      })
    },
  )

  it('to open a checkout below the smallest donation answers its key', async () => {
    const answered = await answer('POST', '/donations/checkout', {
      amount: 1,
      frequency: 'one-time',
    })
    expect(answered.status).toBe(400)
    expect(answered.body).toMatchObject({
      errors: [
        {
          data: { refusal: { key: 'donation.refusals.amountTooSmall' } },
          message:
            'That amount is below the smallest donation this site can take.',
        },
      ],
    })
  })
})
