/**
 * React hooks for the plugin's reads, as TanStack Query queries in the app's
 * query client over the requests in `./api`, with no markup. The payment
 * instructions a form shows come from `usePaymentInstructions` in
 * `@pravahaone/payload-payment/client/react`.
 *
 * @packageDocumentation
 */
export {
  useGuestSuggestions,
  useLinkedRegistrations,
  useLinkedStays,
  useOpenEvents,
  useRegistrations,
  useStayLocations,
  useStayPricing,
  useStays,
  useVisitorStay,
} from './queries'
