import type { CollectionBeforeChangeHook } from 'payload'

import { sumPaymentEntries } from '@pravahaone/payload-payment/lib'

import type { PaymentStatus } from '../fields/payment'
import type { Reservation, Registration } from '../types'

type Payment = {
  amountAgreed?: null | number
  amountPaid?: null | number
  entries?: { amount: number }[] | null
  report?: unknown
  processingPaymentId?: null | string
}

/**
 * Returns a booking's payment status from its amounts and two markers: a bank
 * debit in progress (`processing`) or a Zelle payment or check its member
 * reported (`reported`); neither is paid, and in neither is the money asked for
 * again. Owing nothing while holding money is `paid`, never `none`.
 */
export const getPaymentStatus = (
  payment: null | Payment | undefined,
): PaymentStatus => {
  const agreed = payment?.amountAgreed ?? 0
  const paid = payment?.amountPaid ?? 0
  if (agreed <= 0) return paid > 0 ? 'paid' : 'none'
  if (paid >= agreed) return 'paid'
  if (payment?.processingPaymentId) return 'processing'
  if (payment?.report) return 'reported'
  return 'due'
}

/**
 * Sets `payment.amountPaid` and `payment.status` on every save that carries
 * `payment`: the amount is the sum of the payment entries, whoever wrote them,
 * and the status follows from the amounts and the processor's marker, so a
 * staff discount, a webhook's entry and a desk payment need not set either. A
 * save without the entries keeps the booking's own.
 */
export const setPaymentStatus: CollectionBeforeChangeHook<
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
    payment: { ...payment, status: getPaymentStatus(payment) },
  }
}
