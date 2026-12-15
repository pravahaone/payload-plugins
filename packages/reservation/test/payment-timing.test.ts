import { describe, expect, it } from 'vitest'

import {
  getReservationEmailMessages,
  formatPaymentTiming,
} from '../src/email/messages'
import { getPaymentTiming } from '../src/lib/payment-timing'

describe('when the money moves', () => {
  it('is a bank debit while one is in flight, from the status alone', () => {
    expect(getPaymentTiming({ entries: [], status: 'processing' })).toBe(
      'bank-transfer',
    )
  })

  it("follows the processor's latest entry, and says nothing for money a person took", () => {
    expect(
      getPaymentTiming({
        entries: [
          { method: 'bank-transfer', source: 'processor' },
          { method: 'card', source: 'processor' },
        ],
        status: 'paid',
      }),
    ).toBe('card')
    expect(
      getPaymentTiming({
        entries: [{ method: 'cash', source: 'staff' }],
        status: 'paid',
      }),
    ).toBeNull()
    expect(
      getPaymentTiming({
        entries: [{ method: 'other', source: 'processor' }],
        status: 'paid',
      }),
    ).toBeNull()
    expect(getPaymentTiming({ status: 'due' })).toBeNull()
  })

  it("is worded in the reader's language in a mail", () => {
    const labels = getReservationEmailMessages('es').labels
    expect(
      formatPaymentTiming(
        { entries: [{ method: 'card', source: 'processor' }], status: 'paid' },
        labels,
      ),
    ).toBe(labels.timing_card)
    expect(formatPaymentTiming({ status: 'due' }, labels)).toBeNull()
  })
})
