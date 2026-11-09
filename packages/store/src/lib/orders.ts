/**
 * Returns the short reference a customer sees and quotes: the last eight
 * characters of the id, in upper case.
 */
export const orderNumberOf = (id: number | string): string =>
  String(id).slice(-8).toUpperCase()
