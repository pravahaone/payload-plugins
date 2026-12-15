import { describe, expect, it } from 'vitest'

import {
  normalizePaymentEntries,
  COUNTER_PAYMENT_METHODS,
  filterPaymentInstructions,
  isCounterPaymentMethod,
  isPaymentMethod,
  PAYMENT_METHOD_OPTIONS,
  PAYMENT_METHODS,
  isPaymentReferenceRequired,
  sumPaymentEntries,
  type PaymentEntry,
  type PaymentInstruction,
} from '../src/lib/payment-methods'

const entry = (over: Partial<PaymentEntry>): PaymentEntry => ({
  amount: 1000,
  method: 'cash',
  receivedAt: '2026-03-01T10:00:00.000Z',
  source: 'staff',
  ...over,
})

describe('the payment-method list', () => {
  it('names each method once, each with its payment-means code', () => {
    const values = PAYMENT_METHODS.map((method) => method.value)
    expect(new Set(values).size).toBe(values.length)
    expect(PAYMENT_METHODS.every((method) => method.code)).toBe(true)
    const [cash] = PAYMENT_METHOD_OPTIONS
    expect(cash?.value).toBe('cash')
    expect(cash?.label({ t: (key: string) => key } as never)).toBe(
      'payment:methods.cash',
    )
  })

  it('never names the processor, and knows what a counter is offered', () => {
    expect(isPaymentMethod('stripe')).toBe(false)
    expect(isPaymentMethod('cheque')).toBe(false)
    expect(isPaymentMethod(undefined)).toBe(false)
    expect(isPaymentMethod('bank-transfer')).toBe(true)
    expect(isCounterPaymentMethod('zelle')).toBe(true)
    expect(isCounterPaymentMethod('bank-transfer')).toBe(false)
    expect(COUNTER_PAYMENT_METHODS.every(isPaymentMethod)).toBe(true)
  })

  it('asks a check for its number and nothing else for a reference', () => {
    expect(isPaymentReferenceRequired('check')).toBe(true)
    expect(
      PAYMENT_METHODS.filter((method) =>
        isPaymentReferenceRequired(method.value),
      ).map((method) => method.value),
    ).toEqual(['check'])
  })
})

describe('a ledger’s entries', () => {
  it('add up, and an empty ledger is nothing paid', () => {
    expect(sumPaymentEntries(undefined)).toBe(0)
    expect(sumPaymentEntries([])).toBe(0)
    expect(
      sumPaymentEntries([entry({ amount: 2500 }), entry({ amount: 1500 })]),
    ).toBe(4000)
  })

  it('go back as ids, so one more can be written beside them', () => {
    expect(
      normalizePaymentEntries([
        entry({ enteredBy: { id: 7 }, id: 'a' }),
        entry({ enteredBy: 9, id: 'b' }),
        entry({ id: 'c', source: 'processor' }),
      ]).map((row) => row.enteredBy),
    ).toEqual([7, 9, null])
  })
})

describe('the payment instructions a booking shows', () => {
  const all: PaymentInstruction[] = [
    {
      instructions: 'Send by Zelle to giving@example.test.',
      label: 'Zelle',
      lines: ['Send by Zelle to giving@example.test.'],
      method: 'zelle',
    },
    {
      instructions: 'Make your check payable to Example Organization.',
      label: 'Check',
      lines: ['Make your check payable to Example Organization.'],
      method: 'check',
    },
  ]

  it('are the declared method’s alone, or every row when none was declared or taken', () => {
    expect(filterPaymentInstructions(all, 'check')).toEqual([all[1]])
    expect(filterPaymentInstructions(all, null)).toEqual([...all])
    expect(filterPaymentInstructions(all, 'paypal')).toEqual([...all])
    expect(filterPaymentInstructions([], 'zelle')).toEqual([])
  })
})
