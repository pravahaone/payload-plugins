'use client'

import { skipToken, useQuery } from '@tanstack/react-query'

import { answered } from '@pravahaone/shared'

import { paymentInstructions } from '../../api/instructions'
import {
  openPaymentReports,
  paymentReport,
  type PaymentReportView,
} from '../../api/reports'
import type {
  PaymentInstruction,
  PaymentPurpose,
} from '../../lib/payment-methods'

/** Read until the first answer arrives, and wherever none can: nothing to say. */
const NONE: PaymentInstruction[] = []

/**
 * The ways to pay outside the processor offered for `purpose`, in the
 * reader's language: empty until they arrive, and empty where the
 * site wrote none, which is how a form knows to ask nothing.
 */
export const usePaymentInstructions = ({
  locale,
  purpose,
}: {
  locale: string
  purpose?: PaymentPurpose
}): PaymentInstruction[] =>
  useQuery({
    queryFn: () => paymentInstructions({ locale, purpose }),
    queryKey: ['/payment-instructions', locale, purpose ?? null],
  }).data ?? NONE

/** The query key of a member's open reports toward a target, for a page to refresh after it reports. */
export const openPaymentReportsKey = (
  member: null | number | string | undefined,
  target: string,
) => ['/payment-reports', 'open', target, member ?? null] as const

/**
 * A member's open reports toward `target` (gifts on their way), newest
 * first; nothing until signed in, and the list it showed where a read fails.
 */
export const useOpenPaymentReports = ({
  member,
  target,
}: {
  member: null | number | string | undefined
  target: string
}): PaymentReportView[] | undefined =>
  useQuery({
    queryFn:
      member === null || member === undefined
        ? skipToken
        : () => answered(openPaymentReports({ member, target })),
    queryKey: openPaymentReportsKey(member, target),
  }).data

/**
 * Returns one of the member's own reports by id, for a booking that waits on
 * it to show.
 */
export const usePaymentReport = (
  id: null | number | string | undefined,
): PaymentReportView | undefined =>
  useQuery({
    queryFn:
      id === null || id === undefined
        ? skipToken
        : () => answered(paymentReport(id)),
    queryKey: ['/payment-reports', id ?? null],
  }).data
