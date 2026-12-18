import { describe, expect, it, vi } from 'vitest'

import type { PayloadRequest } from 'payload'

import { getOpenCartId } from '../src/server/cart'

/**
 * A guest's open cart, named by its id and secret. On a site whose ids are
 * numbers (Payload's own Postgres default, `serial`), the checkout page sends
 * the cart's id as the number it is.
 */

/** A guest request, the database holding guest cart 42 with secret `s3cret`. */
const guestRequest = () => {
  const findOne = vi.fn(async ({ where }: { where: unknown }) => {
    const text = JSON.stringify(where)
    return text.includes('42') && text.includes('s3cret') ? { id: 42 } : null
  })
  return {
    findOne,
    req: { payload: { findOne }, user: null } as unknown as PayloadRequest,
  }
}

describe('a guest cart on a site with number ids', () => {
  it('finds a guest’s open cart named by a number id and its secret', async () => {
    const { findOne, req } = guestRequest()
    expect(await getOpenCartId(req, { cartId: 42, secret: 's3cret' })).toBe(
      '42',
    )
    expect(findOne).toHaveBeenCalled()
  })

  it('finds the same cart named by the id as text', async () => {
    const { req } = guestRequest()
    expect(await getOpenCartId(req, { cartId: '42', secret: 's3cret' })).toBe(
      '42',
    )
  })
})
