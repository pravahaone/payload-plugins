import { closeReportWhenPaid } from '@pravahaone/payload-payment'

/**
 * Closes a member's open payment report once the booking is paid in full
 * another way (at the check-in desk, a check entered by staff).
 */
export const settleReportWhenPaid = closeReportWhenPaid({
  isPaid: (doc) =>
    (doc.payment as { status?: null | string } | null)?.status === 'paid',
  reportOf: (doc) => (doc.payment as { report?: unknown } | null)?.report,
})
