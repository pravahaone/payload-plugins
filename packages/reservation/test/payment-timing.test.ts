import { describe, expect, it } from 'vitest'

import { reservationEmailMessages, timingOf } from '../src/email/messages'
import { paymentTimingOf } from '../src/lib/payment-timing'

describe('when the money moves', () => {
  it('is a bank debit while one is in flight, from the status alone', () => {
    expect(paymentTimingOf({ entries: [], status: 'processing' })).toBe(
      'bank-transfer',
    )
  })

  it("follows the processor's latest entry, and says nothing for money a person took", () => {
    expect(
      paymentTimingOf({
        entries: [
          { method: 'bank-transfer', source: 'processor' },
          { method: 'card', source: 'processor' },
        ],
        status: 'paid',
      }),
    ).toBe('card')
    expect(
      paymentTimingOf({
        entries: [{ method: 'cash', source: 'staff' }],
        status: 'paid',
      }),
    ).toBeNull()
    expect(
      paymentTimingOf({
        entries: [{ method: 'other', source: 'processor' }],
        status: 'paid',
      }),
    ).toBeNull()
    expect(paymentTimingOf({ status: 'due' })).toBeNull()
  })

  it("is worded in the reader's language in a mail", () => {
    const labels = reservationEmailMessages('es').labels
    expect(
      timingOf(
        { entries: [{ method: 'card', source: 'processor' }], status: 'paid' },
        labels,
      ),
    ).toBe(labels.timing_card)
    expect(timingOf({ status: 'due' }, labels)).toBeNull()
  })
})
