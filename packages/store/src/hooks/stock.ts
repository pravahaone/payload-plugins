import type { CollectionBeforeChangeHook, TypeWithID } from 'payload'

import { getId } from '@pravahaone/shared'
import { lockRow } from '@pravahaone/shared/payload'

import { returnStock, type StockMovement } from '../server/stock'
import type { Order } from '../types'

type StockRow = { location?: unknown; quantity?: null | number }
type Stocked = { inventoryByLocation?: null | StockRow[] }

/**
 * Gives back what an order took from stock, once, when the order ends before
 * its goods leave: cancelled (by the customer, a lapse, Stripe's release of
 * the hold, or staff in the admin panel), or refunded whole before it is
 * shipped or collected. The return and its date are written in the same
 * save, so a second save finds it done.
 */
export const restoreStock: CollectionBeforeChangeHook<Order> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (operation !== 'update' || !originalDoc) return data
  const status = data.status ?? originalDoc.status
  if (status === originalDoc.status) return data
  const fulfilled = data.fulfillment?.status ?? originalDoc.fulfillment?.status
  const kept = fulfilled !== 'shipped' && fulfilled !== 'collected'
  if (status !== 'cancelled' && !(status === 'refunded' && kept)) return data
  const stock = originalDoc.stock
  const taken = (stock?.taken ?? []) as StockMovement[]
  if (taken.length === 0 || stock?.returnedAt) return data
  await returnStock(req, taken)
  return { ...data, stock: { ...stock, returnedAt: new Date().toISOString() } }
}

const countsBy = (rows: null | StockRow[] | undefined) =>
  new Map(
    (rows ?? []).map((row) => [
      String(getId(row.location as string)),
      row.quantity ?? 0,
    ]),
  )

/**
 * Keeps the stored stock count where staff did not change it in the form.
 * Orders lower the published document, never the draft the form was opened
 * from, so a save would otherwise write back the count before the sale. A
 * count staff typed in is saved as typed.
 */
export const setStockFromStored: CollectionBeforeChangeHook<
  TypeWithID & Stocked & { _status?: null | string }
> = async ({ collection, data, operation, originalDoc, req }) => {
  const rows = data.inventoryByLocation
  if (operation !== 'update' || !originalDoc || !Array.isArray(rows))
    return data
  // A save that writes the published document locks it, so no sale is
  // recorded between the read below and the write.
  if (data._status !== 'draft' && (await req.transactionID)) {
    await lockRow(req, { collection: collection.slug, id: originalDoc.id })
  }
  const live = (await req.payload.db.findOne({
    collection: collection.slug,
    req,
    where: { id: { equals: originalDoc.id } },
  })) as null | Stocked
  if (!live) return data
  const opened = countsBy(originalDoc.inventoryByLocation)
  const now = countsBy(live.inventoryByLocation)
  return {
    ...data,
    inventoryByLocation: rows.map((row) => {
      const location = String(getId(row.location as string))
      const was = opened.get(location)
      const sold = now.get(location)
      return was !== undefined && sold !== undefined && row.quantity === was
        ? { ...row, quantity: sold }
        : row
    }),
  }
}
