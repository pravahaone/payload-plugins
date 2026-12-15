import type Stripe from 'stripe'

import type { Payload } from 'payload'

import type { BankProfile } from '../lib/bank-csv'
import {
  sanitizeError,
  getStripeClient,
  getStripePublishableKey,
} from '../stripe/client'
import {
  requireValidMetadataPair,
  type MetadataPair,
} from '../stripe/metadata-pair'
import { getStripeSiteMark } from '../stripe/site-mark'
import type {
  BankFeed,
  BankFeedAccount,
  BankFeedTransaction,
} from './bank-feed'

/** The metadata pair that marks the app's own Stripe customer. */
type OwnAccount = MetadataPair

/**
 * The event Stripe sends once an account's transactions have been
 * refreshed.
 */
const REFRESHED_TRANSACTIONS =
  'financial_connections.account.refreshed_transactions'

/** The pair the own-account customer is found by, and the app's mark. */
type Own = { pair: OwnAccount; site: ReturnType<typeof getStripeSiteMark> }

/**
 * Yields the customers the organization's own accounts are linked under,
 * normally one, leaving out any that another app sharing the Stripe account
 * made.
 */
const ownCustomers = async function* (stripe: Stripe, { pair, site }: Own) {
  for await (const customer of stripe.customers.search({
    query: `metadata['${pair.key}']:'${pair.value}'`,
  })) {
    if (!site.madeElsewhere(customer.metadata)) yield customer
  }
}

/**
 * Yields every account linked under the own-account customers, whatever its
 * state.
 */
const ownAccounts = async function* (stripe: Stripe, own: Own) {
  for await (const customer of ownCustomers(stripe, own)) {
    yield* stripe.financialConnections.accounts.list({
      account_holder: { customer: customer.id },
    })
  }
}

/** Returns a linked account as the inbox shows it. */
const buildBankFeedAccount = (
  account: Stripe.FinancialConnections.Account,
): BankFeedAccount => {
  const refresh = account.transaction_refresh
  return {
    id: account.id,
    institution: account.institution_name,
    last4: account.last4 ?? null,
    name: account.display_name ?? null,
    refreshedAt: refresh?.last_attempted_at
      ? new Date(refresh.last_attempted_at * 1000).toISOString()
      : null,
    refreshStatus:
      refresh?.status === 'failed'
        ? 'failed'
        : refresh?.status === 'pending'
          ? 'pending'
          : refresh?.status === 'succeeded'
            ? 'succeeded'
            : null,
    status:
      account.status === 'active'
        ? 'active'
        : account.status === 'disconnected'
          ? 'disconnected'
          : 'inactive',
  }
}

/**
 * Returns the own-account customer's id, creating the customer the first
 * time an account is linked.
 */
const ownCustomer = async (stripe: Stripe, own: Own): Promise<string> => {
  for await (const customer of ownCustomers(stripe, own)) return customer.id
  const created = await stripe.customers.create({
    description:
      'The organization itself: its own bank accounts, read into the payments inbox',
    metadata: { [own.pair.key]: own.pair.value, ...own.site.metadata },
    name: 'Own bank accounts',
  })
  return created.id
}

/** Returns the `payload.kv` key that holds an account's {@link Cursor}. */
const cursorKey = (account: string) => `payment:bank-feed:${account}`

/**
 * The last of an account's refreshes whose transactions were all read, and
 * when the window was last read in full.
 */
type Cursor = { after: string; fullReadAt: string }

const DAY_MS = 24 * 60 * 60 * 1000

/** Returns a Financial Connections transaction as the feed reads it. */
export const buildFeedTransaction = (
  transaction: Pick<
    Stripe.FinancialConnections.Transaction,
    'amount' | 'currency' | 'description' | 'id' | 'status' | 'transacted_at'
  >,
): BankFeedTransaction => ({
  amount: transaction.amount,
  currency: transaction.currency,
  description: transaction.description,
  id: transaction.id,
  // A status Stripe adds later is read as pending: shown, not yet posted.
  status:
    transaction.status === 'posted'
      ? 'posted'
      : transaction.status === 'void'
        ? 'void'
        : 'pending',
  transactedAt: new Date(transaction.transacted_at * 1000).toISOString(),
})

/**
 * Returns a bank feed of the organization's own bank accounts through
 * Stripe Financial Connections: every active account linked with the
 * `transactions` permission under the customer marked with the `ownAccount`
 * pair. It reads through the plugin's Stripe adapter, so the secret key
 * needs Financial Connections access.
 *
 * An account is subscribed to Stripe's daily refresh the first time it is
 * read, and each read asks Stripe to fetch the bank again as soon as it
 * allows (about an hour after the last); each fetch's event reads the feed
 * again, which costs nothing more, since Stripe prices transactions per
 * account a month. A read lists only what the refreshes after the last one
 * read in full added or changed (`transaction_refresh[after]`), with the
 * cursor kept per account in `payload.kv`; with no cursor, or once a day, it
 * reads the whole window.
 *
 * @example
 * ```ts
 * bank: { feed: stripeBankFeed({ profile: bank }), profiles: [bank] }
 * ```
 */
export const stripeBankFeed = ({
  days,
  ownAccount = { key: 'bank_feed', value: 'own-account' },
  profile,
}: {
  /**
   * How many days back each read looks.
   * @default 30
   */
  days?: number
  /**
   * The metadata pair that marks the Stripe customer the app's own bank
   * accounts are linked under. The feed finds that customer by it and
   * makes it with it on the first link, and reads only accounts linked
   * under it: an account a member linked to pay is never read.
   * @default { key: 'bank_feed', value: 'own-account' }
   */
  ownAccount?: {
    /** The key: 1 to 40 characters, no brackets, quotes or backslashes. */
    key: string
    /** The value: 1 to 500 characters, no quotes or backslashes. */
    value: string
  }
  /**
   * The bank profile whose method rules read each transaction's
   * description.
   */
  profile: BankProfile
}): BankFeed => {
  const pair = requireValidMetadataPair('ownAccount', ownAccount)
  const getOwnMarks = (payload: Payload): Own => ({
    pair,
    site: getStripeSiteMark(payload),
  })
  return {
    ...(days === undefined ? {} : { days }),
    key: 'feed:stripe',
    processor: 'stripe',
    profile,
    refreshedBy: [REFRESHED_TRANSACTIONS],
    accounts: async ({ payload }) => {
      const found: BankFeedAccount[] = []
      for await (const account of ownAccounts(
        getStripeClient(payload),
        getOwnMarks(payload),
      )) {
        found.push(buildBankFeedAccount(account))
      }
      return found
    },
    link: async ({ payload }: { payload: Payload }) => {
      const publishableKey = getStripePublishableKey(payload)
      if (!publishableKey) {
        throw new Error(
          'payment: linking a bank account opens Stripe.js, which needs the adapter’s publishable key.',
        )
      }
      const stripe = getStripeClient(payload)
      const session = await stripe.financialConnections.sessions.create({
        account_holder: {
          customer: await ownCustomer(stripe, getOwnMarks(payload)),
          type: 'customer',
        },
        filters: {
          account_subcategories: ['checking', 'savings'],
          country: 'US',
        },
        permissions: ['transactions'],
        prefetch: ['transactions'],
      })
      if (!session.client_secret) {
        throw new Error(
          'payment: Stripe opened a bank-link session without a client secret.',
        )
      }
      return {
        clientSecret: session.client_secret,
        processor: 'stripe',
        publishableKey,
      }
    },
    transactions: async ({ payload, since }) => {
      const stripe = getStripeClient(payload)
      const found: BankFeedTransaction[] = []
      for await (const account of ownAccounts(stripe, getOwnMarks(payload))) {
        if (
          account.status !== 'active' ||
          !account.permissions?.includes('transactions')
        ) {
          continue
        }
        const next = account.transaction_refresh?.next_refresh_available_at
        if (!account.subscriptions?.includes('transactions')) {
          // Subscribing starts a fetch of its own.
          await stripe.financialConnections.accounts.subscribe(account.id, {
            features: ['transactions'],
          })
        } else if (typeof next === 'number' && next * 1000 <= Date.now()) {
          await stripe.financialConnections.accounts
            .refresh(account.id, { features: ['transactions'] })
            .catch((error: unknown) =>
              payload.logger.warn({
                account: account.id,
                ...sanitizeError(error),
                msg: 'payment: the bank feed could not ask Stripe to fetch the account again; it reads what Stripe has',
              }),
            )
        }
        const cursor = await payload.kv.get<Cursor>(cursorKey(account.id))
        const whole =
          !cursor || Date.parse(cursor.fullReadAt) <= Date.now() - DAY_MS
        for await (const transaction of stripe.financialConnections.transactions.list(
          whole
            ? {
                account: account.id,
                limit: 100,
                transacted_at: { gte: Math.floor(since.getTime() / 1000) },
              }
            : {
                account: account.id,
                limit: 100,
                transaction_refresh: { after: cursor.after },
              },
        )) {
          found.push(buildFeedTransaction(transaction))
        }
        // Only a finished refresh is read in full; one still running is read
        // again from the last cursor when its event arrives.
        const refresh = account.transaction_refresh
        const after =
          refresh?.status === 'succeeded' ? refresh.id : cursor?.after
        if (after) {
          await payload.kv.set(cursorKey(account.id), {
            after,
            fullReadAt: whole ? new Date().toISOString() : cursor.fullReadAt,
          } satisfies Cursor)
        }
      }
      return found
    },
  }
}
