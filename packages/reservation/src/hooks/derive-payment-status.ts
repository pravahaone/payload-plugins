import type { CollectionBeforeChangeHook } from 'payload'

import { sumPaymentEntries } from '@pravahaone/payload-payment/lib'

import type { PaymentStatus } from '../fields/payment'
import type { Reservation, Registration } from '../types'

type Payment = {
  amountAgreed?: null | number
  amountPaid?: null | number
  entries?: { amount: number }[] | null
  report?: unknown
  stripeProcessingPaymentIntentId?: null | string
}

/**
 * Where a booking's money stands, from its amounts and two marks: a bank
 * debit in flight (`processing`) or a Zelle or check its member reported
 * (`reported`), neither paid, and in neither is the money asked for again.
 * Owing nothing and holding money reads `paid`, never `none`.
 */
export const paymentStatusOf = (
  payment: null | Payment | undefined,
): PaymentStatus => {
  const agreed = payment?.amountAgreed ?? 0
  const paid = payment?.amountPaid ?? 0
  if (agreed <= 0) return paid > 0 ? 'paid' : 'none'
  if (paid >= agreed) return 'paid'
  if (payment?.stripeProcessingPaymentIntentId) return 'processing'
  if (payment?.report) return 'reported'
  return 'due'
}

/**
 * The amount paid and `payment.status` are derived on every save: the
 * amount is the sum of the ledger's entries, whoever wrote them, and the
 * status follows from the amounts and the processor's mark, so a staff
 * discount, a webhook's entry and a desk payment all read the same way
 * without any of them setting either by hand. A save that does not
 * carry the entries keeps the ones the booking has.
 */
export const derivePaymentStatus: CollectionBeforeChangeHook<
  Reservation | Registration
> = ({ data, originalDoc }) => {
  if (!data || typeof data.payment !== 'object' || data.payment === null) {
    return data
  }
  const incoming = data.payment as Payment
  const entries =
    incoming.entries ??
    (originalDoc?.payment as Payment | undefined)?.entries ??
    []
  const payment = { ...incoming, amountPaid: sumPaymentEntries(entries) }
  return {
    ...data,
    payment: { ...payment, status: paymentStatusOf(payment) },
  }
}
