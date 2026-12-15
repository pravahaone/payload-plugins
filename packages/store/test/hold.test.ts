import { describe, expect, it } from 'vitest'

import {
  getCancellationAction,
  canPayAgain,
  getCaptureDate,
  isMoneyHeld,
  isPending,
  needsCapture,
  needsReminder,
  getPayAgainDeadline,
  isPayAgainOver,
  PAYMENT_STATUSES,
  getReminderDates,
  isMoneyTaken,
  type HoldState,
} from '../src/lib/hold'

const at = (
  payment: HoldState['payment'],
  fulfillment: HoldState['fulfillment'] = 'pending',
  status: HoldState['status'] = 'processing',
): HoldState => ({ fulfillment, payment, status })

describe('the hold clock', () => {
  it('captures on the sixth day, reminds on the third and fifth, and gives three days to pay again', () => {
    const placed = new Date('2026-09-18T10:00:00.000Z')
    expect(getCaptureDate(placed).toISOString()).toBe(
      '2026-09-24T10:00:00.000Z',
    )
    expect(getReminderDates(placed).map((d) => d.toISOString())).toEqual([
      '2026-09-21T10:00:00.000Z',
      '2026-09-23T10:00:00.000Z',
    ])
    expect(getPayAgainDeadline('2026-09-24T10:00:00.000Z').toISOString()).toBe(
      '2026-09-27T10:00:00.000Z',
    )
  })
})

describe('what each state allows', () => {
  it('lets the customer cancel while pending: a hold is released, money is refunded, a decline gives nothing back', () => {
    expect(getCancellationAction(at('authorized'))).toBe('release')
    expect(getCancellationAction(at('paid'))).toBe('refund')
    expect(getCancellationAction(at('failed'))).toBe('nothing')
    // To be paid at pickup: ended, with no money to give back.
    expect(getCancellationAction(at('due'))).toBe('unpaid')
    expect(getCancellationAction(at('due', 'collected'))).toBe('nothing')
    expect(getCancellationAction(at('paid', 'shipped'))).toBe('nothing')
    expect(
      getCancellationAction(at('authorized', 'pending', 'cancelled')),
    ).toBe('nothing')
  })

  it('captures a hold once, whether the order is pending or already fulfilled by a staff save', () => {
    expect(needsCapture(at('authorized'))).toBe(true)
    expect(needsCapture(at('authorized', 'shipped'))).toBe(true)
    expect(needsCapture(at('paid'))).toBe(false)
    expect(needsCapture(at('failed'))).toBe(false)
    expect(needsCapture(at('authorized', 'pending', 'cancelled'))).toBe(false)
  })

  it('reminds staff of a pending order that is held or paid, never of a declined or fulfilled one', () => {
    expect(needsReminder(at('authorized'))).toBe(true)
    expect(needsReminder(at('paid'))).toBe(true)
    expect(needsReminder(at('failed'))).toBe(false)
    // An order to be paid at pickup has no hold running out: nothing to remind of.
    expect(needsReminder(at('due'))).toBe(false)
    expect(needsCapture(at('due'))).toBe(false)
    expect(needsReminder(at('paid', 'collected'))).toBe(false)
    expect(isPending(at('paid', 'collected'))).toBe(false)
  })

  it('lets the customer pay again only after a decline on a pending order', () => {
    expect(canPayAgain(at('failed'))).toBe(true)
    expect(canPayAgain(at('authorized'))).toBe(false)
    expect(canPayAgain(at('failed', 'pending', 'cancelled'))).toBe(false)
  })

  it('stops paying again at the moment the lapse job may run', () => {
    const by = '2026-09-27T10:00:00.000Z'
    expect(isPayAgainOver(by, new Date('2026-09-27T09:59:59.999Z'))).toBe(false)
    expect(isPayAgainOver(by, new Date(by))).toBe(true)
    expect(isPayAgainOver(by, new Date('2026-09-28T10:00:00.000Z'))).toBe(true)
    // A decline always sets the time; without one there is no job to race.
    expect(isPayAgainOver(null)).toBe(false)
    expect(isPayAgainOver(undefined)).toBe(false)
  })
})

describe('the money behind an order', () => {
  it('stands behind goods leaving while it is held or taken, and not once it went back or never came', () => {
    const held = PAYMENT_STATUSES.filter(isMoneyHeld)
    expect(held).toEqual(['authorized', 'paid', 'partiallyRefunded'])
    expect(PAYMENT_STATUSES.filter(isMoneyTaken)).toEqual([
      'paid',
      'partiallyRefunded',
    ])
    expect(isMoneyHeld(null)).toBe(false)
    expect(isMoneyHeld(undefined)).toBe(false)
  })
})
