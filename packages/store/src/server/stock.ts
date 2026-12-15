import type { PayloadRequest } from 'payload'

import { getId } from '@pravahaone/shared'
import { lockRow } from '@pravahaone/shared/payload'

import { getStoreOptions } from '../options'
import { PRODUCTS_SLUG, VARIANTS_SLUG } from '../slugs'

type Id = number | string

/** A line as stock reads it: what was bought, and how many. */
export type StockLine = {
  product?: Id | null | { id: Id }
  quantity: number
  variant?: Id | null | { id: Id }
}

/**
 * What one order took from one location's count, kept on the order to give
 * back.
 */
export type StockMovement = {
  location: Id
  product: Id
  quantity: number
  variant?: Id | null
}

type StockRow = {
  id?: null | string
  location: Id | { id: Id }
  quantity: number
}

type Stocked = {
  id: Id
  inventoryByLocation?: null | StockRow[]
  trackStock?: boolean | null
}

/**
 * A line's item, by the collection that keeps its count: the variant where
 * there is one, else the product.
 */
type Want = {
  collection: typeof PRODUCTS_SLUG | typeof VARIANTS_SLUG
  id: Id
  product: Id
  quantity: number
  variant: Id | null
}

const getStockWants = (lines: readonly StockLine[]): Want[] => {
  const wants = new Map<string, Want>()
  for (const line of lines) {
    const product = getId(line.product)
    if (!product) continue
    const variant = getId(line.variant) ?? null
    const collection = variant ? VARIANTS_SLUG : PRODUCTS_SLUG
    const id = variant ?? product
    const key = `${collection}:${String(id)}`
    const known = wants.get(key)
    if (known) known.quantity += line.quantity
    else
      wants.set(key, {
        collection,
        id,
        product,
        quantity: line.quantity,
        variant,
      })
  }
  // Sorted, so every order locks the documents in the same sequence and two
  // orders never wait on each other.
  return [...wants.values()].sort((a, b) =>
    `${a.collection}:${String(a.id)}`.localeCompare(
      `${b.collection}:${String(b.id)}`,
    ),
  )
}

/** Returns a stock row as it is written back, with its location by id. */
const stored = (row: StockRow): StockRow => ({
  ...(row.id ? { id: row.id } : {}),
  location: getId(row.location)!,
  quantity: row.quantity,
})

/**
 * Takes a line's quantity from a tracked item's rows: from the pickup
 * location's row for an order collected there, else from the rows in their
 * order, first row first. Returns the rows after and what each gave, or null
 * when the rows hold too few.
 */
const draw = (
  rows: readonly StockRow[],
  quantity: number,
  at: Id | null,
): null | { moves: { location: Id; quantity: number }[]; rows: StockRow[] } => {
  let left = quantity
  const moves: { location: Id; quantity: number }[] = []
  const after = rows.map((row) => {
    const location = getId(row.location)!
    if (left === 0 || (at !== null && String(location) !== String(at)))
      return stored(row)
    const take = Math.min(Math.max(row.quantity ?? 0, 0), left)
    if (take === 0) return stored(row)
    left -= take
    moves.push({ location, quantity: take })
    return stored({ ...row, quantity: row.quantity - take })
  })
  return left === 0 ? { moves, rows: after } : null
}

/**
 * Returns the item as the database holds it: the published document the
 * store sells from, never a draft.
 */
const getStockedItem = async (
  req: PayloadRequest,
  want: Pick<Want, 'collection' | 'id'>,
): Promise<null | Stocked> =>
  (await req.payload.db.findOne({
    collection: want.collection,
    req,
    where: { id: { equals: want.id } },
  })) as null | Stocked

/**
 * Returns whether the lines can be had: every item whose `trackStock` is on
 * has as many as asked, at the pickup location `at` or, for a shipment,
 * across its locations. Read without a lock, to refuse a checkout early;
 * `takeStock` decides under one.
 */
export const hasEnoughStock = async (
  req: PayloadRequest,
  lines: readonly StockLine[],
  at: Id | null,
): Promise<boolean> => {
  if (!getStoreOptions(req.payload).places) return true
  for (const want of getStockWants(lines)) {
    const item = await getStockedItem(req, want)
    if (!item?.trackStock) continue
    if (!draw(item.inventoryByLocation ?? [], want.quantity, at)) return false
  }
  return true
}

/**
 * Takes the lines from stock in the caller's transaction: each tracked
 * item's document is locked, read and written back lowered, so two orders
 * for the last one cannot both take it. Returns what was taken, for the
 * order to keep, or `null` with nothing written when an item has too few.
 * Written through the database adapter, as Payload's ecommerce plugin lowers
 * its own count: no hook runs, and no draft is written.
 */
export const takeStock = async (
  req: PayloadRequest,
  lines: readonly StockLine[],
  at: Id | null,
): Promise<null | StockMovement[]> => {
  if (!getStoreOptions(req.payload).places) return []
  const writes: { rows: StockRow[]; want: Want }[] = []
  const taken: StockMovement[] = []
  for (const want of getStockWants(lines)) {
    await lockRow(req, want)
    const item = await getStockedItem(req, want)
    if (!item?.trackStock) continue
    const drawn = draw(item.inventoryByLocation ?? [], want.quantity, at)
    if (!drawn) return null
    writes.push({ rows: drawn.rows, want })
    for (const move of drawn.moves)
      taken.push({ ...move, product: want.product, variant: want.variant })
  }
  for (const { rows, want } of writes) {
    await req.payload.db.updateOne({
      collection: want.collection,
      data: { inventoryByLocation: rows },
      id: want.id,
      req,
    })
  }
  return taken
}

/**
 * Puts back what an order took, in the caller's transaction: each item's
 * document is locked and each location's count raised by what it gave. A
 * location whose row staff removed since gets a row again. The caller holds
 * the order locked and marks the stock returned in the same save, so it
 * happens once.
 */
export const returnStock = async (
  req: PayloadRequest,
  taken: readonly StockMovement[],
): Promise<void> => {
  const byItem = new Map<string, { moves: StockMovement[]; want: Want }>()
  for (const move of taken) {
    const variant = move.variant ? getId(move.variant) : null
    const want: Want = {
      collection: variant ? VARIANTS_SLUG : PRODUCTS_SLUG,
      id: variant ?? getId(move.product)!,
      product: getId(move.product)!,
      quantity: 0,
      variant,
    }
    const key = `${want.collection}:${String(want.id)}`
    const known = byItem.get(key)
    if (known) known.moves.push(move)
    else byItem.set(key, { moves: [move], want })
  }
  const items = [...byItem.entries()].sort(([a], [b]) => a.localeCompare(b))
  for (const [, { moves, want }] of items) {
    // An item deleted since has no count to give back to; any other
    // failure stops the give-back, and the order's change with it.
    const gone = await lockRow(req, want).then(
      () => false,
      (error: unknown) => {
        if ((error as { status?: number }).status === 404) return true
        throw error
      },
    )
    const item = gone ? null : await getStockedItem(req, want)
    if (!item) continue
    const rows = (item.inventoryByLocation ?? []).map(stored)
    for (const move of moves) {
      const location = getId(move.location)!
      const row = rows.find(
        (each) => String(getId(each.location)) === String(location),
      )
      if (row) row.quantity += move.quantity
      else rows.push({ location, quantity: move.quantity })
    }
    await req.payload.db.updateOne({
      collection: want.collection,
      data: { inventoryByLocation: rows },
      id: want.id,
      req,
    })
  }
}
