/**
 * Returns the short reference a customer sees and quotes: the last eight
 * characters of the id, in upper case.
 */
export const formatOrderNumber = (id: number | string): string =>
  String(id).slice(-8).toUpperCase()

/**
 * Returns what an order costs: the total stored in its lines, else the
 * amount charged.
 */
export const getTotal = (
  order?: null | {
    amount?: null | number
    lines?: null | { total?: null | number }
  },
): number => order?.lines?.total ?? order?.amount ?? 0
