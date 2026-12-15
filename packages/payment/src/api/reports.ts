import {
  fetchDocuments,
  fetchJson,
  postJson,
  type Outcome,
} from '@pravahaone/shared'

/**
 * The ways a member can report paying outside the processor, in the order a
 * form offers them; each leaves a number the bank shows later.
 */
export const REPORT_METHODS = ['zelle', 'check'] as const

/** How a member says they paid: a Zelle sent, or a check in the post. */
export type ReportMethod = (typeof REPORT_METHODS)[number]

/** Where a reported payment stands. */
export type ReportStatus = 'closed' | 'open' | 'settled' | 'withdrawn'

/** A payment a member reported, as they read it. */
export type PaymentReportView = {
  /** In the smallest unit of `currency`. */
  amount: number
  check?: null | {
    accountLast4?: null | string
    bank?: null | string
    number?: null | string
    routing?: null | string
    writtenOn?: null | string
  }
  createdAt: string
  currency: string
  details?: null | Record<string, unknown>
  doc?: null | string
  id: number | string
  method: ReportMethod
  /** When it was marked not found: the bank showed no such payment in time. */
  notFoundAt?: null | string
  payerName?: null | string
  reference?: null | string
  status: ReportStatus
  target: string
}

/** What a member sends to report a payment, from a page or any other client. */
export type PaymentReportBody = {
  /** In the smallest unit of the record's currency. */
  amount: number
  check?: {
    accountLast4: string
    bank?: string
    number: string
    routing: string
    /** `YYYY-MM-DD`. */
    writtenOn: string
  }
  /** What the record's plugin keeps with it: where a donation is for. */
  details?: Record<string, unknown>
  /** The record it is toward; none for a donation. */
  doc?: number | string
  method: ReportMethod
  payerName?: string
  /** The Zelle transaction number. */
  reference?: string
  /** Toward a record: that anything sent over what it owes is a donation. */
  restIsDonation?: boolean
  /** The allocation target's key, such as `store.orders`. */
  target: string
}

/**
 * Reports a payment sent outside the processor. Refused where the record is
 * not the caller's or owes nothing, the method is not taken there, a
 * number cannot be one, or the number is already claimed; the refusal
 * names which, for the page to word.
 */
export const reportPayment = (
  body: PaymentReportBody,
): Promise<Outcome<PaymentReportView>> =>
  postJson<PaymentReportView>('/payment-reports/report', 'POST', body)

/** Fetches one of the caller's own reports, or `null` if it cannot be read. */
export const fetchPaymentReport = (
  id: number | string,
): Promise<null | PaymentReportView> =>
  fetchJson<PaymentReportView>(`/payment-reports/${id}?depth=0`)

/** Withdraws an open report of the caller's own. */
export const withdrawPaymentReport = (
  id: number | string,
): Promise<Outcome<PaymentReportView>> =>
  postJson<PaymentReportView>(`/payment-reports/${id}/withdraw`, 'POST', {})

/**
 * Fetches a member's open reports toward `target`, newest first: a donation
 * has no record to show it on, so the page lists these. `null` where the
 * read failed.
 */
export const fetchOpenPaymentReports = ({
  member,
  target,
}: {
  member: number | string
  target: string
}): Promise<null | PaymentReportView[]> =>
  fetchDocuments<PaymentReportView>(
    `/payment-reports?${new URLSearchParams({
      depth: '0',
      limit: '50',
      sort: '-createdAt',
      'where[member][equals]': String(member),
      'where[status][equals]': 'open',
      'where[target][equals]': target,
    })}`,
  )
