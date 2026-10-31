import { docsOf, read, send, type Outcome } from '@pravahaone/shared'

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
  /** When the bank had shown no payment with its number in the business days allowed. */
  notFoundAt?: null | string
  payerName?: null | string
  reference?: null | string
  status: ReportStatus
  target: string
}

/** What a member sends to report a payment: the page's form and the app's alike. */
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
  /** What the record's module reads into what it keeps: where a gift is for. */
  details?: Record<string, unknown>
  /** The record it is toward; none for a gift. */
  doc?: number | string
  method: ReportMethod
  payerName?: string
  /** The Zelle transaction number. */
  reference?: string
  /** Toward a record: that anything sent over what it owes is a gift. */
  restIsGift?: boolean
  /** The module's name for what it is toward: `reservation.registrations`, `store.orders`, `donation.donations`. */
  target: string
}

/**
 * Report a payment sent outside the processor. Refused where the record is
 * not the caller's or owes nothing, the method is not taken there, a
 * number cannot be one, or the number is already claimed; the refusal
 * names which, for the page to word.
 */
export const reportPayment = (
  body: PaymentReportBody,
): Promise<Outcome<PaymentReportView>> =>
  send<PaymentReportView>('/payment-reports/report', 'POST', body)

/** One report of the caller's own, or nothing where it cannot be read. */
export const paymentReport = (
  id: number | string,
): Promise<null | PaymentReportView> =>
  read<PaymentReportView>(`/payment-reports/${id}?depth=0`)

/** Withdraws an open report of the caller's own. */
export const withdrawPaymentReport = (
  id: number | string,
): Promise<Outcome<PaymentReportView>> =>
  send<PaymentReportView>(`/payment-reports/${id}/withdraw`, 'POST', {})

/**
 * A member's open reports toward `target`, newest first: a gift has no
 * record to show it on, so the page lists these. Nothing where the read
 * failed.
 */
export const openPaymentReports = ({
  member,
  target,
}: {
  member: number | string
  target: string
}): Promise<null | PaymentReportView[]> =>
  docsOf<PaymentReportView>(
    `/payment-reports?${new URLSearchParams({
      depth: '0',
      limit: '50',
      sort: '-createdAt',
      'where[member][equals]': String(member),
      'where[status][equals]': 'open',
      'where[target][equals]': target,
    })}`,
  )
