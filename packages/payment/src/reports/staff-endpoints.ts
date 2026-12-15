// server-strings: staff — a report is received or closed from the admin panel, by those who look after what it is for
import { APIError, type Endpoint, type PayloadRequest } from 'payload'

import { readJsonBody } from '@pravahaone/shared/payload'

import { PAYMENT_REPORTS_SLUG } from '../slugs'
import { canActOnReport } from './access'
import { closeReport, getReport, receiveReport } from './reports'

/**
 * Returns the report in the route for someone who looks after what it is
 * for; throws a 401, 400, 404 or 403 otherwise.
 */
const staffReport = async (req: PayloadRequest) => {
  if (!req.user) throw new APIError('Sign in to act on a report.', 401)
  const id = req.routeParams?.id as string | undefined
  if (typeof id !== 'string' && typeof id !== 'number') {
    throw new APIError('Which report?', 400)
  }
  const report = await getReport({ id, payload: req.payload, req })
  if (!report) throw new APIError('No such report.', 404)
  if (!canActOnReport(req, report.target)) {
    throw new APIError('You may not act on this report.', 403)
  }
  return report
}

/**
 * The `POST /api/payment-reports/:id/receive` endpoint, which takes
 * `{ amount? }`: a person records the reported payment as received, on what
 * it is for. Allowed to whoever may allocate a payment there; `amount`, in
 * the smallest unit, corrects what the member said.
 */
const receiveEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/receive',
  handler: async (req) => {
    const report = await staffReport(req)
    const body = await readJsonBody(req)
    const amount = body.amount
    if (
      amount !== undefined &&
      (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0)
    ) {
      throw new APIError('The amount received is above zero.', 400)
    }
    await receiveReport({ amount, id: report.id, req })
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
 * The `POST /api/payment-reports/:id/close` endpoint, which takes
 * `{ reason }`: nothing came, and the record owes again.
 */
const closeEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/close',
  handler: async (req) => {
    const report = await staffReport(req)
    const body = await readJsonBody(req)
    const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
    if (!reason) throw new APIError('Say why it is closed.', 400)
    await closeReport({ id: report.id, reason: reason.slice(0, 240), req })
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

/** What a person does with a report, from the admin panel. */
export const staffReportEndpoints: Endpoint[] = [receiveEndpoint, closeEndpoint]
