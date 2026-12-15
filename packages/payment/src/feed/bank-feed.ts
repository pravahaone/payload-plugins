import type { Payload, PayloadRequest, TaskConfig } from 'payload'

import { recordIncomingPayments, voidIncomingPayment } from '../inbox/inbox'
import { matchBankDescription } from '../lib/bank-csv'
import { getPaymentOptions } from '../options'
import type { StripeWebhookHandler } from '../stripe/webhooks'
import type { BankFeed } from './types'

export type {
  BankFeed,
  BankFeedAccount,
  BankFeedLink,
  BankFeedTransaction,
} from './types'

const DAY = 24 * 60 * 60 * 1000

/** What one read of the feed did. */
export type BankFeedReading = {
  applied: (number | string)[]
  created: (number | string)[]
  duplicates: number
  /** Voided payments that had been allocated, now raised for a person. */
  raised: number
  /** Voided payments not yet allocated, now set aside. */
  setAside: number
  /** Credits no method rule of the profile recognized. */
  unrecognized: number
}

/**
 * Reads the feed into the payments inbox. A credit is recorded when it first
 * shows, pending or posted, keyed by the feed's id, so the same money
 * posting later records nothing again; it settles a member's report as a
 * bank export does. A pending credit the bank voids is taken back out: set
 * aside, or raised for a person once it paid for something.
 */
export const importBankFeed = async ({
  feed,
  now = new Date(),
  payload,
  req,
}: {
  feed: BankFeed
  now?: Date
  payload: Payload
  req: PayloadRequest
}): Promise<BankFeedReading> => {
  const transactions = await feed.transactions({
    payload,
    since: new Date(now.getTime() - (feed.days ?? 30) * DAY),
  })
  const voided: string[] = []
  let unrecognized = 0
  const rows = []
  for (const transaction of transactions) {
    if (transaction.amount <= 0) continue
    if (transaction.status === 'void') {
      voided.push(transaction.id)
      continue
    }
    const matched = matchBankDescription(feed.profile, transaction.description)
    if (!matched) {
      unrecognized += 1
      continue
    }
    rows.push({
      amount: transaction.amount,
      currency: transaction.currency.toLowerCase(),
      key: transaction.id,
      memo: null,
      method: matched.method,
      payer: { name: matched.payerName },
      raw: {
        description: transaction.description,
        status: transaction.status,
        transaction: transaction.id,
      },
      receivedAt: transaction.transactedAt,
      reference: matched.reference,
    })
  }
  const recorded = await recordIncomingPayments({
    payload,
    req,
    rows,
    settlesReports: true,
    source: feed.key,
  })
  let raised = 0
  let setAside = 0
  for (const key of voided) {
    const outcome = await voidIncomingPayment({
      key,
      payload,
      req,
      source: feed.key,
    })
    if (outcome === 'raised') raised += 1
    if (outcome === 'set-aside') setAside += 1
  }
  return { ...recorded, raised, setAside, unrecognized }
}

/** The slug of the task that reads the app's bank feed. */
export const IMPORT_BANK_FEED_TASK = 'paymentImportBankFeed'

type ReadOutput = Omit<BankFeedReading, 'applied' | 'created'> & {
  applied: number
  created: number
}

/**
 * Returns the job that reads the feed on its schedule (`bank.schedule.read`,
 * hourly by default) and whenever the processor says it has new
 * transactions: the aggregator refreshes about once a day, and reading an
 * unchanged feed records nothing. One read runs at a time; a read queued
 * while another waits replaces it.
 */
export const importBankFeedTask = (
  cron: string,
): TaskConfig<{
  input: Record<string, never>
  output: ReadOutput
}> => ({
  slug: IMPORT_BANK_FEED_TASK,
  concurrency: {
    exclusive: true,
    key: () => IMPORT_BANK_FEED_TASK,
    supersedes: true,
  },
  inputSchema: [],
  outputSchema: [
    { name: 'applied', type: 'number' },
    { name: 'created', type: 'number' },
    { name: 'duplicates', type: 'number' },
    { name: 'raised', type: 'number' },
    { name: 'setAside', type: 'number' },
    { name: 'unrecognized', type: 'number' },
  ],
  retries: 2,
  schedule: [{ cron, queue: 'default' }],
  handler: async ({ req }) => {
    const feed = getPaymentOptions(req.payload).bank.feed
    const reading = feed
      ? await importBankFeed({ feed, payload: req.payload, req })
      : null
    return {
      output: {
        applied: reading?.applied.length ?? 0,
        created: reading?.created.length ?? 0,
        duplicates: reading?.duplicates ?? 0,
        raised: reading?.raised ?? 0,
        setAside: reading?.setAside ?? 0,
        unrecognized: reading?.unrecognized ?? 0,
      },
    }
  },
})

/** Queues a read of the feed when the processor reports new transactions. */
export const queueBankFeedRead: StripeWebhookHandler = async ({ req }) => {
  await req.payload.jobs.queue({
    input: {},
    overrideAccess: true,
    req,
    task: IMPORT_BANK_FEED_TASK,
  } as never)
}
