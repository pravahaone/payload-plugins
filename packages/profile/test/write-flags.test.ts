import { describe, expect, it } from 'vitest'

import type { Payload, PayloadRequest } from 'payload'

import { updatePhoneRows } from '../src/account/phones'

// A nested Payload write gives the request a copy of its context; a flag
// set on the caller's context and cleared afterwards stays on the original.
const nestedWriter = () => {
  const seen: unknown[] = []
  const payload = {
    // The row lock `updatePhoneRows` takes first.
    db: { updateOne: async () => ({ id: 1 }) },
    findOne: async () => ({ id: 1, phones: [] }),
    update: async ({ req }: { req: PayloadRequest }) => {
      seen.push(req.context.phoneVerificationWrite)
      req.context = { ...req.context }
      return {}
    },
  } as unknown as Payload
  return { payload, seen }
}

describe('the phone write flag', () => {
  it("reaches the write and stays off the caller's context", async () => {
    const outer = {}
    const { payload, seen } = nestedWriter()
    // Inside the caller's transaction, as an endpoint's write is.
    const req = {
      context: outer,
      payload,
      transactionID: 'txn-1',
    } as unknown as PayloadRequest
    await updatePhoneRows({
      mutate: () => [{ number: '+12025550143' } as never],
      payload,
      req,
      userId: 1,
    })
    expect(seen).toEqual([true])
    expect(outer).toEqual({})
    expect(req.context).toEqual({})
  })
})
