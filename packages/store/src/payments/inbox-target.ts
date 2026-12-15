// server-strings: staff — the payments inbox is worked from the admin panel, by those who may work it
import { APIError, type Payload, type Where } from 'payload'

import {
  getEntrySource,
  type AllocationCandidate,
  type AllocationTarget,
  type ReportHooks,
} from '@pravahaone/payload-payment'
import {
  getAttachWindow,
  normalizePaymentEntries,
  formatAmount,
  sumPaymentEntries,
  type PaymentEntry,
} from '@pravahaone/payload-payment/lib'
import { getFormattingLocale, getId, getSiteCountry } from '@pravahaone/shared'
import { lockRow } from '@pravahaone/shared/payload'

import { canManageOrders } from '../access/predicates'
import { getTotal } from '../lib/orders'
import { getOrderCurrency } from '../options'
import { ORDERS_SLUG } from '../slugs'
import type { Order } from '../types'
import { formatOrderNumber } from './lines'

/** Returns whether an order is in the currency a payment came in. */
const convertToCurrency = (
  order: Order,
  payment: { currency: string },
  payload: Payload,
): boolean =>
  getOrderCurrency(order, payload).toLowerCase() ===
  payment.currency.toLowerCase()

/** The payments inbox's name for an order paid when it is collected. */
export const STORE_ORDERS_TARGET = 'store.orders'

const owingOn = (order: Order): number =>
  getTotal(order) - sumPaymentEntries(order.payment?.entries)

const getOrderLabel = (order: Order, payload: Payload): string =>
  `Order ${formatOrderNumber(order.id)}, ${formatAmount(getTotal(order), getOrderCurrency(order, payload), getFormattingLocale('en', getSiteCountry(payload)))}`

/**
 * What a customer may report paying toward: an order of theirs to be paid
 * when it is collected, still being processed, for what it still owes. The
 * order stays `due` until its recorded payments cover it, and shows the
 * report to staff while the report is open.
 */
const orderReports: ReportHooks = {
  mark: async ({ doc, payload, report, req }) => {
    await lockRow(req, { collection: ORDERS_SLUG, id: doc })
    await payload.update({
      collection: ORDERS_SLUG,
      id: doc,
      data: { payment: { report } } as never,
      depth: 0,
      overrideAccess: true,
      req,
    })
  },
  open: async ({ doc, member, payload, req }) => {
    if (!doc) return null
    const order = (await payload.findByID({
      collection: ORDERS_SLUG,
      depth: 0,
      disableErrors: true,
      id: doc,
      overrideAccess: true,
      req,
    })) as null | Order
    if (
      order?.status !== 'processing' ||
      order.payment?.status !== 'due' ||
      String(getId(order.customer)) !== String(member)
    ) {
      return null
    }
    return {
      currency: getOrderCurrency(order, payload),
      label: getOrderLabel(order, payload),
      owing: owingOn(order),
    }
  },
  purpose: 'orders',
}

/**
 * The payments inbox target for orders paid when collected, by which money
 * sent ahead reaches the order. For a payer known to be a member: their
 * orders still owing, and any payment staff already entered on one for the
 * same method and amount within a few days. For an unknown payer: the orders
 * that owe exactly the amount. Settling adds a payment entry, and the
 * order's own hooks mark it paid once the entries cover it. Whoever holds
 * `manageOrders` may settle one from the inbox.
 */
export const storeOrdersTarget: AllocationTarget = {
  key: STORE_ORDERS_TARGET,
  label: 'Store orders',
  allowed: (req) => canManageOrders({ req }),
  reports: orderReports,

  suggest: async ({ isAllocated, member, payload, payment, req }) => {
    // Only an order in the payment's own currency: an amount in another
    // is not this one, however the digits read.
    const getOrdersForPayment = async (where: Where[]) =>
      (
        (
          await payload.find({
            collection: ORDERS_SLUG,
            depth: 0,
            // Every match: what is still owed is worked out after the read,
            // so a cap would drop an older order that owes the payment.
            limit: 0,
            pagination: false,
            overrideAccess: true,
            req,
            sort: '-createdAt',
            where: { and: [{ status: { equals: 'processing' } }, ...where] },
          })
        ).docs as Order[]
      ).filter((order) => convertToCurrency(order, payment, payload))
    const candidates: AllocationCandidate[] = []

    if (!member) {
      // An order owing the amount costs at least the amount.
      const open = await getOrdersForPayment([
        { 'payment.status': { equals: 'due' } },
        {
          or: [
            { 'lines.total': { greater_than_equal: payment.amount } },
            {
              and: [
                { 'lines.total': { exists: false } },
                { amount: { greater_than_equal: payment.amount } },
              ],
            },
          ],
        },
      ])
      for (const order of open
        .filter((candidate) => owingOn(candidate) === payment.amount)
        .slice(0, 5)) {
        candidates.push({
          amount: payment.amount,
          doc: String(order.id),
          kind: 'settle',
          label: getOrderLabel(order, payload),
          member: getId(order.customer),
          owing: payment.amount,
          target: STORE_ORDERS_TARGET,
          why: 'amount',
        })
      }
      return candidates
    }

    const theirs = await getOrdersForPayment([{ customer: { equals: member } }])
    const { from, until } = getAttachWindow(payment.receivedAt)
    for (const order of theirs) {
      for (const entry of order.payment?.entries ?? []) {
        if (
          !entry.id ||
          entry.source !== 'staff' ||
          entry.method !== payment.method ||
          entry.amount !== payment.amount ||
          !entry.receivedAt ||
          entry.receivedAt < from ||
          entry.receivedAt > until ||
          (await isAllocated(ORDERS_SLUG, order.id, entry.id))
        ) {
          continue
        }
        candidates.push({
          amount: payment.amount,
          doc: String(order.id),
          entry: entry.id,
          kind: 'attach',
          label: `${getOrderLabel(order, payload)}: a payment entered ${entry.receivedAt.slice(0, 10)}`,
          member,
          target: STORE_ORDERS_TARGET,
          why: 'member',
        })
      }
    }
    for (const order of theirs) {
      const owing = owingOn(order)
      if (order.payment?.status !== 'due' || owing <= 0) continue
      candidates.push({
        amount: Math.min(owing, payment.amount),
        doc: String(order.id),
        kind: 'settle',
        label: getOrderLabel(order, payload),
        member,
        owing,
        target: STORE_ORDERS_TARGET,
        why: 'member',
      })
    }
    return candidates
  },

  allocate: async ({ part, payload, payment, req }) => {
    if (!part.doc) throw new APIError('Which order is it?', 400)
    // Its entries are read and written back whole: one settle at a time.
    await lockRow(req, { collection: ORDERS_SLUG, id: part.doc })
    const order = (await payload.findByID({
      collection: ORDERS_SLUG,
      id: part.doc,
      depth: 0,
      overrideAccess: true,
      req,
    })) as Order
    if (!convertToCurrency(order, payment, payload)) {
      throw new APIError(
        `This payment is in ${payment.currency.toUpperCase()}; the order is in ${getOrderCurrency(order, payload).toUpperCase()}.`,
        400,
      )
    }
    const entries = (order.payment?.entries ?? []) as PaymentEntry[]

    if (part.kind === 'attach') {
      const entry = entries.find((candidate) => candidate.id === part.entry)
      if (!entry) throw new APIError('Which payment on it?', 400)
      if (entry.amount !== part.amount) {
        throw new APIError(
          'The payment typed in is for another amount; correct it first, or settle the order with this one.',
          400,
        )
      }
      if (!entry.reference && payment.reference) {
        await payload.update({
          collection: ORDERS_SLUG,
          id: order.id,
          data: {
            payment: {
              // An array field is replaced whole, so every entry goes back.
              entries: normalizePaymentEntries(entries).map((candidate) =>
                candidate.id === entry.id
                  ? { ...candidate, reference: payment.reference }
                  : candidate,
              ),
            },
          } as never,
          depth: 0,
          overrideAccess: true,
          req,
        })
      }
      return {
        collection: ORDERS_SLUG,
        doc: String(order.id),
        entry: entry.id!,
      }
    }

    if (part.kind !== 'settle') {
      throw new APIError('An order is settled or attached to.', 400)
    }
    if (order.payment?.status !== 'due') {
      throw new APIError(
        'Only an order to be paid when collected takes a payment from the inbox.',
        400,
      )
    }
    const owing = owingOn(order)
    if (part.amount > owing) {
      throw new APIError(
        `Only ${formatAmount(owing, getOrderCurrency(order, payload), getFormattingLocale('en', getSiteCountry(payload)))} is owing on this order; put the rest elsewhere.`,
        400,
      )
    }
    const updated = (await payload.update({
      collection: ORDERS_SLUG,
      id: order.id,
      data: {
        payment: {
          entries: [
            ...normalizePaymentEntries(entries),
            {
              amount: part.amount,
              // Who confirmed it; the money itself came through the source,
              // or through a person receiving what the customer reported.
              enteredBy: req.user?.id ?? null,
              method: payment.method,
              receivedAt: payment.receivedAt,
              reference: payment.reference ?? null,
              source: getEntrySource(payment),
            },
          ],
        },
      } as never,
      depth: 0,
      overrideAccess: true,
      req,
    })) as Order
    return {
      collection: ORDERS_SLUG,
      doc: String(order.id),
      entry: updated.payment?.entries?.at(-1)?.id ?? undefined,
    }
  },
  // A payment the bank voided after it was allocated comes off the order,
  // which is due again if the rest does not cover it (the hooks only ever
  // mark an order paid); the plugin has no email for it, so the inbox entry
  // tells staff to let the customer know.
  reverse: async ({ part, payload, req }) => {
    await lockRow(req, { collection: ORDERS_SLUG, id: part.doc })
    const order = (await payload.findByID({
      collection: ORDERS_SLUG,
      depth: 0,
      disableErrors: true,
      id: part.doc,
      overrideAccess: true,
      req,
    })) as null | Order
    const entries = (order?.payment?.entries ?? []) as PaymentEntry[]
    if (!order || !entries.some((entry) => entry.id === part.entry)) {
      return false
    }
    const kept = normalizePaymentEntries(entries).filter(
      (entry) => entry.id !== part.entry,
    )
    const covered = sumPaymentEntries(kept) >= getTotal(order)
    await payload.update({
      collection: ORDERS_SLUG,
      id: order.id,
      data: {
        payment: {
          // An array field is replaced whole, so every other entry goes back.
          entries: kept,
          ...(covered ? {} : { method: null, paidAt: null, status: 'due' }),
        },
      } as never,
      depth: 0,
      overrideAccess: true,
      req,
    })
    return { told: false }
  },
}
