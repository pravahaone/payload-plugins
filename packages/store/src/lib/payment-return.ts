/**
 * A reader of a query parameter's value by name, as a page reads its
 * `searchParams`.
 */
type QueryValue = (name: string) => null | string

/**
 * Returns the id of the Stripe Checkout session a page comes back with from
 * Stripe's page, or null.
 */
export const getReturnedSession = (get: QueryValue): null | string => {
  const session = get('session_id')
  return session?.startsWith('cs_') ? session : null
}

/**
 * Returns the order that a payment made again comes back to (its
 * `pay-again` parameter), with its Checkout session; null otherwise.
 */
export const getReturnedPayment = (
  get: QueryValue,
): null | { order: string; session: string } => {
  const session = getReturnedSession(get)
  const order = get('pay-again')
  return session && order ? { order, session } : null
}
