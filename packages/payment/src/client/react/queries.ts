'use client'

import { skipToken, useQuery } from '@tanstack/react-query'

import { requireFetchResult } from '@pravahaone/shared'

import { fetchPaymentInstructions } from '../../api/instructions'
import {
  fetchOpenPaymentReports,
  fetchPaymentReport,
  type PaymentReportView,
} from '../../api/reports'
import type {
  PaymentInstruction,
  PaymentPurpose,
} from '../../lib/payment-methods'

/** The empty list returned until the first answer arrives, or if none can. */
const NONE: PaymentInstruction[] = []

/**
 * Returns the ways to pay outside the processor offered for `purpose`, in
 * the reader's language: empty until they arrive, and empty where the app
 * lists none, which is how a form knows to ask nothing.
 */
export const usePaymentInstructions = ({
  locale,
  purpose,
}: {
  locale: string
  purpose?: PaymentPurpose
}): PaymentInstruction[] =>
  useQuery({
    queryFn: () => fetchPaymentInstructions({ locale, purpose }),
    queryKey: ['/payment-instructions', locale, purpose ?? null],
  }).data ?? NONE

/**
 * Returns the query key of a member's open reports toward a target, for a
 * page to invalidate after it reports.
 */
export const getOpenPaymentReportsKey = (
  member: null | number | string | undefined,
  target: string,
) => ['/payment-reports', 'open', target, member ?? null] as const

/**
 * Returns a member's open reports toward `target` (donations on their way),
 * newest first: `undefined` until signed in, and the list it last had where
 * a read fails.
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
        : () => requireFetchResult(fetchOpenPaymentReports({ member, target })),
    queryKey: getOpenPaymentReportsKey(member, target),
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
        : () => requireFetchResult(fetchPaymentReport(id)),
    queryKey: ['/payment-reports', id ?? null],
  }).data
