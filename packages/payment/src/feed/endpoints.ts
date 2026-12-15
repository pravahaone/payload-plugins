// server-strings: staff — the bank feed is linked and watched from the payments inbox, in the admin panel
import { APIError, type Endpoint, type PayloadRequest } from 'payload'

import { hasAnyPermission } from '../access'
import { canReconcilePayments } from '../inbox/access'
import { getPaymentOptions } from '../options'
import { IMPORT_BANK_FEED_TASK, type BankFeed } from './bank-feed'

/**
 * Returns the app's bank feed for a caller who works the payments inbox, or
 * throws the refusal.
 */
const feedFor = (req: PayloadRequest): BankFeed => {
  if (!req.user) throw new APIError('Sign in to work the payments inbox.', 401)
  if (!canReconcilePayments({ req })) {
    throw new APIError('You may not work the payments inbox.', 403)
  }
  const feed = getPaymentOptions(req.payload).bank.feed
  if (!feed) throw new APIError('This app reads no bank feed.', 404)
  return feed
}

/**
 * Returns whether the request's person may link the organization's own bank
 * account: whoever holds `managePaymentInstructions`.
 */
const canLinkBankAccount = (req: PayloadRequest): boolean =>
  hasAnyPermission(req, 'managePaymentInstructions')

/** Logs the aggregator's error and returns a refusal a person can act on. */
const unreachable = (req: PayloadRequest, error: unknown): APIError => {
  req.payload.logger.error({ err: error, msg: 'payment: the bank feed failed' })
  return new APIError(
    'Stripe did not answer for the bank feed. Try again in a moment.',
    502,
  )
}

/**
 * The `GET /api/incoming-payments/bank-feed` endpoint, which answers with the
 * organization's own linked accounts, whether each is read and when each was
 * last fetched from the bank, and whether the caller may link another.
 */
const accountsEndpoint: Endpoint = {
  method: 'get',
  path: '/bank-feed',
  handler: async (req) => {
    const feed = feedFor(req)
    const accounts = await feed
      .accounts({ payload: req.payload })
      .catch((error: unknown) => {
        throw unreachable(req, error)
      })
    // answer: the organization's own accounts, by bank and last four digits; no member's
    return Response.json({ accounts, mayLink: canLinkBankAccount(req) })
  },
}

/**
 * The `POST /api/incoming-payments/bank-feed/link` endpoint, which answers
 * with what the panel opens Stripe's window with to link one of the
 * organization's accounts. The bank login is given in that window, on the
 * bank's page, never to the app.
 */
const linkEndpoint: Endpoint = {
  method: 'post',
  path: '/bank-feed/link',
  handler: async (req) => {
    const feed = feedFor(req)
    if (!canLinkBankAccount(req)) {
      throw new APIError(
        'Linking the organization’s bank account is for whoever says where its money goes.',
        403,
      )
    }
    const link = await feed
      .link({ payload: req.payload })
      .catch((error: unknown) => {
        throw unreachable(req, error)
      })
    // answer: a one-time session for Stripe's own window, and the key a page may hold
    return Response.json(link)
  },
}

/**
 * The `POST /api/incoming-payments/bank-feed/read` endpoint, which queues a
 * read of the feed now, as the schedule does, so a new link or a fetch just
 * finished shows at once.
 */
const queueBankFeedImportEndpoint: Endpoint = {
  method: 'post',
  path: '/bank-feed/read',
  handler: async (req) => {
    feedFor(req)
    await req.payload.jobs.queue({
      input: {},
      overrideAccess: true,
      req,
      task: IMPORT_BANK_FEED_TASK,
    } as never)
    // answer: only that a read was queued
    return Response.json({ queued: true })
  },
}

/** The bank feed's endpoints on the payments inbox. */
export const bankFeedEndpoints: Endpoint[] = [
  accountsEndpoint,
  linkEndpoint,
  queueBankFeedImportEndpoint,
]
