import type { Endpoint, PayloadRequest } from 'payload'

import { readJsonBody, refuse } from '@pravahaone/shared/payload'

import { readAsCaller } from '../read-as-caller'
import { PAYMENT_REPORTS_SLUG } from '../slugs'
import { reportPayment } from './report-payment'
import { withdrawReport, type ReportInput } from './reports'

const routeIdOf = (req: PayloadRequest): string => {
  const id = req.routeParams?.id as string | undefined
  if (typeof id !== 'string' && typeof id !== 'number') {
    throw refuse(
      404,
      'payment.refusals.reportNotFound',
      'There is nothing of yours to pay toward there.',
    )
  }
  return String(id)
}

/**
 * `POST /api/payment-reports/report` with `{ target, doc?, method, amount,
 * reference?, payerName?, check?, details? }`: the signed-in member says
 * they paid toward a record of theirs, or donated. Answers with the report as
 * they read it. The mobile app sends the same body as the page.
 */
const reportEndpoint: Endpoint = {
  method: 'post',
  path: '/report',
  handler: async (req) => {
    const input = await readJsonBody<ReportInput>(req)
    const report = await reportPayment({ input, req })
    return Response.json(
      await readAsCaller(req, PAYMENT_REPORTS_SLUG, report.id),
    )
  },
}

/** `POST /api/payment-reports/:id/withdraw`: the member takes back an open report of theirs. */
const withdrawEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/withdraw',
  handler: async (req) => {
    const report = await withdrawReport({ id: routeIdOf(req), req })
    return Response.json(
      await readAsCaller(req, PAYMENT_REPORTS_SLUG, report.id),
    )
  },
}

/** What a member does with a report of their own. */
export const reportEndpoints: Endpoint[] = [reportEndpoint, withdrawEndpoint]
