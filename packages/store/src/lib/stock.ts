/**
 * The stock fields of a product or variant: whether it tracks stock, and its
 * count at each location.
 */
type Stocked = {
  inventoryByLocation?: null | { quantity?: null | number }[]
  trackStock?: boolean | null
}

/** Returns whether an item that tracks stock has none left at any location. */
export const isSoldOut = (item: null | Stocked | undefined): boolean =>
  Boolean(item?.trackStock) &&
  (item?.inventoryByLocation ?? []).every((row) => (row.quantity ?? 0) <= 0)
