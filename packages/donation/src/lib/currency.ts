/**
 * The 4 currencies `Donations.currency`/`RecurringDonations.currency`
 * accept: both fields are independently-declared `select` fields with the
 * same 4 options (see `collections/donations.ts`), so
 * `payload-types.ts` generates the same literal union for each with no
 * shared exported type to import. This is that shared source of truth,
 * kept in application code rather than duplicated at every call site.
 *
 * Mirrors the platform's own `isLocale` pattern: a runtime type guard
 * over `unknown`, since the values this validates come from Stripe webhook
 * payloads (a `Stripe.Checkout.Session['currency']`/`Stripe.Invoice
 * ['currency']`, both plain `string`), not from a value TypeScript already
 * knows is one of these 4.
 */
export const DONATION_CURRENCIES = ['usd', 'eur', 'gbp', 'cad'] as const

export type DonationCurrency = (typeof DONATION_CURRENCIES)[number]

export function isDonationCurrency(value: unknown): value is DonationCurrency {
  return (
    typeof value === 'string' &&
    (DONATION_CURRENCIES as readonly string[]).includes(value)
  )
}
