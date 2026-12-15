import { fetchJson } from '@pravahaone/shared'

import type { PaymentInstruction, PaymentPurpose } from '../lib/payment-methods'

/**
 * Fetches the organization's ways to pay outside the processor, worded on
 * the server in the reader's language: those offered for `purpose`, or
 * every one when none is named. Empty where the app lists none, which is
 * how a form knows to ask nothing; empty too when the request fails, since
 * a page that cannot say how to pay says nothing rather than something wrong.
 */
export const fetchPaymentInstructions = async ({
  locale,
  purpose,
}: {
  locale: string
  purpose?: PaymentPurpose
}): Promise<PaymentInstruction[]> => {
  const query = new URLSearchParams({ locale })
  if (purpose) query.set('for', purpose)
  const data = await fetchJson<{ instructions?: null | PaymentInstruction[] }>(
    `/payment-instructions?${query}`,
  )
  return data?.instructions ?? []
}
