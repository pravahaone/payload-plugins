/**
 * A reader of a query parameter's value by name, as a page reads its
 * `searchParams`.
 */
type QueryValue = (name: string) => null | string

/**
 * The PaymentIntent a checkout comes back with when a payment method left
 * the page and succeeded; nothing on any other arrival.
 */
export const returnedIntentOf = (get: QueryValue): null | string =>
  get('redirect_status') === 'succeeded' ? get('payment_intent') : null

/**
 * The order a payment made again comes back to, with its PaymentIntent,
 * when the payment method left the page and succeeded; nothing otherwise.
 */
export const returnedPaymentOf = (
  get: QueryValue,
): null | { intent: string; order: string } => {
  const intent = get('payment_intent')
  const order = get('pay-again')
  return get('redirect_status') === 'succeeded' && intent && order
    ? { intent, order }
    : null
}
