import { describe, expect, it } from 'vitest'

import { computeTicketCode } from '../src/server/ticket-code'
import { computeGoogleClassSuffix } from '../src/server/wallet/google'

// Codes already printed on tickets and classes already saved at Google
// must read the same after any change to how they are made.
describe('what this server has issued', () => {
  it('keeps a ticket code', () => {
    expect(computeTicketCode('s3cret', 'r9')).toMatch(/-CE1AE3A7D4$/)
  })

  it("keeps an event's wallet class", () => {
    expect(computeGoogleClassSuffix('s3cret', 'e7', 'es')).toBe(
      'event-050f41136d8ff16bc27a9625',
    )
  })
})
