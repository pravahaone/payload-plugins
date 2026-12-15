import type { Endpoint, PayloadRequest } from 'payload'

import { readJsonBody, createRefusalError } from '@pravahaone/shared/payload'

import { PAYMENT_REPORTS_SLUG } from '../slugs'
import { reportPayment } from './report-payment'
import { withdrawReport, type ReportInput } from './reports'

const getRouteId = (req: PayloadRequest): string => {
  const id = req.routeParams?.id as string | undefined
  if (typeof id !== 'string' && typeof id !== 'number') {
    throw createRefusalError(
      404,
      'payment.refusals.reportNotFound',
      'There is nothing of yours to pay toward there.',
    )
  }
  return String(id)
}

/**
 * The `POST /api/payment-reports/report` endpoint, which takes `{ target,
 * doc?, method, amount, reference?, payerName?, check?, details? }`: the
 * signed-in member says they paid toward a record of theirs, or donated. It
 * answers with the report as they read it.
 */
const reportEndpoint: Endpoint = {
  method: 'post',
  path: '/report',
  handler: async (req) => {
    const input = await readJsonBody<ReportInput>(req)
    const report = await reportPayment({ input, req })
    return Response.json(
      await req.payload.findByID({
        collection: PAYMENT_REPORTS_SLUG,
        depth: 0,
        disableErrors: true,
        id: report.id,
        overrideAccess: false,
        req,
      }),
    )
  },
}

/**
 * The `POST /api/payment-reports/:id/withdraw` endpoint, by which the member
 * withdraws an open report of theirs.
 */
const withdrawEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/withdraw',
  handler: async (req) => {
    const report = await withdrawReport({ id: getRouteId(req), req })
    return Response.json(
      await req.payload.findByID({
        collection: PAYMENT_REPORTS_SLUG,
        depth: 0,
        disableErrors: true,
        id: report.id,
        overrideAccess: false,
        req,
      }),
    )
  },
}

/** What a member does with a report of their own. */
export const reportEndpoints: Endpoint[] = [reportEndpoint, withdrawEndpoint]
