import { describe, expect, it, vi } from 'vitest'

import type { Payload } from 'payload'

import { EXAMPLE_BANK } from '../dev/bank'
import { stripeBankFeed } from '../src/stripe'

const NOW = Date.now()

/** A paged list as the SDK's auto-pagination reads it. */
const paged = <T>(items: T[]) => ({
  async *[Symbol.asyncIterator]() {
    yield* items
  },
})

/** A payload whose payment options hold a Stripe adapter over `client`, and a key-value store. */
const payloadOver = (
  client: unknown,
  publishableKey?: string,
  kv = new Map<string, unknown>(),
) =>
  ({
    collections: {},
    config: {
      custom: {
        'pravaha.payment': {
          processors: [
            { client: () => client, name: 'stripe', publishableKey },
          ],
        },
      },
    },
    kv: {
      get: async (key: string) => kv.get(key) ?? null,
      set: async (key: string, value: unknown) => {
        kv.set(key, value)
      },
    },
    logger: { warn: vi.fn() },
  }) as unknown as Payload

const accountsAt = (
  ...accounts: {
    id: string
    next?: null | number
    status?: string
    subscribed?: boolean
  }[]
) =>
  accounts.map(({ id, next = null, status = 'active', subscribed = true }) => ({
    id,
    permissions: ['transactions'],
    status,
    subscriptions: subscribed ? ['transactions'] : [],
    transaction_refresh: {
      id: `fctxnref_${id}`,
      next_refresh_available_at: next,
      status: next === null ? 'pending' : 'succeeded',
    },
  }))

describe('the Stripe bank feed', () => {
  it('reads the own account’s linked accounts, subscribing the new and fetching again when Stripe allows', async () => {
    const client = {
      customers: {
        search: vi.fn(() => paged([{ id: 'cus_own' }])),
      },
      financialConnections: {
        accounts: {
          list: vi.fn(() =>
            paged(
              accountsAt(
                { id: 'fca_new', subscribed: false },
                { id: 'fca_due', next: Math.floor(NOW / 1000) - 60 },
                { id: 'fca_later', next: Math.floor(NOW / 1000) + 3600 },
                { id: 'fca_fetching', next: null },
                { id: 'fca_gone', status: 'disconnected' },
              ),
            ),
          ),
          refresh: vi.fn(async () => ({})),
          subscribe: vi.fn(async () => ({})),
        },
        transactions: {
          list: vi.fn(({ account }: { account: string }) =>
            paged([
              {
                amount: 5000,
                currency: 'usd',
                description: `Zelle payment from SAM LEE 2501021345${account.length}`,
                id: `fctxn_${account}`,
                status: 'pending',
                transacted_at: Math.floor(NOW / 1000),
              },
            ]),
          ),
        },
      },
    }
    const feed = stripeBankFeed({ profile: EXAMPLE_BANK })
    const found = await feed.transactions({
      payload: payloadOver(client),
      since: new Date(NOW - 30 * 24 * 60 * 60 * 1000),
    })

    expect(client.customers.search).toHaveBeenCalledWith({
      query: "metadata['bank_feed']:'own-account'",
    })
    expect(client.financialConnections.accounts.subscribe.mock.calls).toEqual([
      ['fca_new', { features: ['transactions'] }],
    ])
    expect(client.financialConnections.accounts.refresh.mock.calls).toEqual([
      ['fca_due', { features: ['transactions'] }],
    ])
    expect(found.map(({ id }) => id)).toEqual([
      'fctxn_fca_new',
      'fctxn_fca_due',
      'fctxn_fca_later',
      'fctxn_fca_fetching',
    ])
    expect(feed).toMatchObject({
      key: 'feed:stripe',
      refreshedBy: ['financial_connections.account.refreshed_transactions'],
    })
  })

  it('lists only what refreshes after the last one read in full changed, and the whole window once a day', async () => {
    const list = vi.fn((_params: Record<string, unknown>) => paged([]))
    const client = {
      customers: { search: vi.fn(() => paged([{ id: 'cus_own' }])) },
      financialConnections: {
        accounts: {
          list: vi.fn(() =>
            paged(
              accountsAt(
                { id: 'fca_done', next: Math.floor(NOW / 1000) + 3600 },
                { id: 'fca_running', next: null },
                { id: 'fca_stale', next: Math.floor(NOW / 1000) + 3600 },
              ),
            ),
          ),
          refresh: vi.fn(async () => ({})),
          subscribe: vi.fn(async () => ({})),
        },
        transactions: { list },
      },
    }
    const today = new Date(NOW).toISOString()
    const kv = new Map<string, unknown>([
      [
        'payment:bank-feed:fca_done',
        { after: 'fctxnref_0', fullReadAt: today },
      ],
      [
        'payment:bank-feed:fca_running',
        { after: 'fctxnref_1', fullReadAt: today },
      ],
      [
        'payment:bank-feed:fca_stale',
        {
          after: 'fctxnref_2',
          fullReadAt: new Date(NOW - 25 * 60 * 60 * 1000).toISOString(),
        },
      ],
    ])
    const since = new Date(NOW - 30 * 24 * 60 * 60 * 1000)
    await stripeBankFeed({ profile: EXAMPLE_BANK }).transactions({
      payload: payloadOver(client, undefined, kv),
      since,
    })

    expect(list.mock.calls.map(([params]) => params)).toEqual([
      {
        account: 'fca_done',
        limit: 100,
        transaction_refresh: { after: 'fctxnref_0' },
      },
      {
        account: 'fca_running',
        limit: 100,
        transaction_refresh: { after: 'fctxnref_1' },
      },
      {
        account: 'fca_stale',
        limit: 100,
        transacted_at: { gte: Math.floor(since.getTime() / 1000) },
      },
    ])
    // A finished refresh moves the cursor; one still running leaves it.
    expect(kv.get('payment:bank-feed:fca_done')).toEqual({
      after: 'fctxnref_fca_done',
      fullReadAt: today,
    })
    expect(kv.get('payment:bank-feed:fca_running')).toEqual({
      after: 'fctxnref_1',
      fullReadAt: today,
    })
    expect(kv.get('payment:bank-feed:fca_stale')).toMatchObject({
      after: 'fctxnref_fca_stale',
    })
  })

  it('shows every linked account, read or not, and when each was last fetched', async () => {
    const client = {
      customers: { search: vi.fn(() => paged([{ id: 'cus_own' }])) },
      financialConnections: {
        accounts: {
          list: vi.fn(() =>
            paged([
              {
                display_name: 'Business Checking',
                id: 'fca_1',
                institution_name: 'Example Bank',
                last4: '6823',
                status: 'active',
                transaction_refresh: {
                  last_attempted_at: 1791335104,
                  next_refresh_available_at: 1791338704,
                  status: 'succeeded',
                },
              },
              {
                display_name: null,
                id: 'fca_2',
                institution_name: 'Example Bank',
                last4: '6831',
                status: 'inactive',
                transaction_refresh: null,
              },
            ]),
          ),
        },
      },
    }
    expect(
      await stripeBankFeed({ profile: EXAMPLE_BANK }).accounts({
        payload: payloadOver(client),
      }),
    ).toEqual([
      {
        id: 'fca_1',
        institution: 'Example Bank',
        last4: '6823',
        name: 'Business Checking',
        refreshStatus: 'succeeded',
        refreshedAt: '2026-10-07T01:05:04.000Z',
        status: 'active',
      },
      {
        id: 'fca_2',
        institution: 'Example Bank',
        last4: '6831',
        name: null,
        refreshStatus: null,
        refreshedAt: null,
        status: 'inactive',
      },
    ])
  })

  it('links under the own-account customer, made the first time, asking for transactions only', async () => {
    const client = {
      customers: {
        create: vi.fn(async () => ({ id: 'cus_new' })),
        search: vi.fn(() => paged([])),
      },
      financialConnections: {
        sessions: {
          create: vi.fn(async () => ({ client_secret: 'fcsess_secret' })),
        },
      },
    }
    const link = await stripeBankFeed({ profile: EXAMPLE_BANK }).link({
      payload: payloadOver(client, 'pk_test_1'),
    })
    expect(link).toEqual({
      clientSecret: 'fcsess_secret',
      processor: 'stripe',
      publishableKey: 'pk_test_1',
    })
    expect(client.customers.create).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: { bank_feed: 'own-account' },
      }),
    )
    expect(client.financialConnections.sessions.create).toHaveBeenCalledWith({
      account_holder: { customer: 'cus_new', type: 'customer' },
      filters: {
        account_subcategories: ['checking', 'savings'],
        country: 'US',
      },
      permissions: ['transactions'],
      prefetch: ['transactions'],
    })
    await expect(
      stripeBankFeed({ profile: EXAMPLE_BANK }).link({
        payload: payloadOver(client),
      }),
    ).rejects.toThrow('publishable key')
  })

  describe('on a Stripe account another site shares', () => {
    /** A payload over `client` whose adapter marks this site with `site: 'events'`. */
    const markedOver = (client: unknown) => {
      const payload = payloadOver(client, 'pk_test_1')
      const custom = payload.config.custom as {
        'pravaha.payment': { processors: Record<string, unknown>[] }
      }
      custom['pravaha.payment'].processors[0]!.siteMark = {
        key: 'site',
        value: 'events',
      }
      return payload
    }
    const theirs = {
      id: 'cus_theirs',
      metadata: { bank_feed: 'own-account', site: 'main' },
    }

    it('reads no account linked under the other site’s own-account customer', async () => {
      const client = {
        customers: {
          search: vi.fn(() =>
            paged([
              theirs,
              {
                id: 'cus_ours',
                metadata: { bank_feed: 'own-account', site: 'events' },
              },
              { id: 'cus_before', metadata: { bank_feed: 'own-account' } },
            ]),
          ),
        },
        financialConnections: {
          accounts: {
            list: vi.fn(
              ({ account_holder }: { account_holder: { customer: string } }) =>
                paged(accountsAt({ id: `fca_${account_holder.customer}` })),
            ),
          },
        },
      }
      const found = await stripeBankFeed({ profile: EXAMPLE_BANK }).accounts({
        payload: markedOver(client),
      })
      expect(found.map(({ id }) => id)).toEqual([
        'fca_cus_ours',
        'fca_cus_before',
      ])
    })

    it('links under a customer of its own, made with the site’s mark', async () => {
      const client = {
        customers: {
          create: vi.fn(async () => ({ id: 'cus_new' })),
          search: vi.fn(() => paged([theirs])),
        },
        financialConnections: {
          sessions: {
            create: vi.fn(async () => ({ client_secret: 'fcsess_secret' })),
          },
        },
      }
      await stripeBankFeed({ profile: EXAMPLE_BANK }).link({
        payload: markedOver(client),
      })
      expect(client.customers.create).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: { bank_feed: 'own-account', site: 'events' },
        }),
      )
      expect(client.financialConnections.sessions.create).toHaveBeenCalledWith(
        expect.objectContaining({
          account_holder: { customer: 'cus_new', type: 'customer' },
        }),
      )
    })
  })

  it('finds and makes the own-account customer by the pair the app names', async () => {
    const client = {
      customers: {
        create: vi.fn(async () => ({ id: 'cus_new' })),
        search: vi.fn(() => paged([])),
      },
      financialConnections: {
        sessions: {
          create: vi.fn(async () => ({ client_secret: 'fcsess_secret' })),
        },
      },
    }
    await stripeBankFeed({
      ownAccount: { key: 'books', value: 'main-account' },
      profile: EXAMPLE_BANK,
    }).link({ payload: payloadOver(client, 'pk_test_1') })

    expect(client.customers.search).toHaveBeenCalledWith({
      query: "metadata['books']:'main-account'",
    })
    expect(client.customers.create).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: { books: 'main-account' } }),
    )
  })

  it.each([
    ['an empty key', { key: '', value: 'own-account' }, 'ownAccount.key'],
    [
      'a key over 40 characters',
      { key: 'k'.repeat(41), value: 'x' },
      'ownAccount.key',
    ],
    [
      'a key with a bracket',
      { key: 'bank[feed]', value: 'x' },
      'ownAccount.key',
    ],
    ['a key with a quote', { key: "bank'feed", value: 'x' }, 'ownAccount.key'],
    ['an empty value', { key: 'books', value: '' }, 'ownAccount.value'],
    [
      'a value over 500 characters',
      { key: 'books', value: 'v'.repeat(501) },
      'ownAccount.value',
    ],
    [
      'a value with a quote',
      { key: 'books', value: "own'account" },
      'ownAccount.value',
    ],
    [
      'a value with a double quote',
      { key: 'books', value: 'own"account' },
      'ownAccount.value',
    ],
    [
      'a value with a backslash',
      { key: 'books', value: 'own\\account' },
      'ownAccount.value',
    ],
  ])('refuses %s when the feed is built', (_case, ownAccount, named) => {
    expect(() => stripeBankFeed({ ownAccount, profile: EXAMPLE_BANK })).toThrow(
      named,
    )
  })

  it('takes a pair at the limits Stripe sets', () => {
    expect(() =>
      stripeBankFeed({
        ownAccount: { key: 'k'.repeat(40), value: 'v'.repeat(500) },
        profile: EXAMPLE_BANK,
      }),
    ).not.toThrow()
  })

  it('refuses a link session that comes back without a client secret, rather than handing the browser none', async () => {
    const client = {
      customers: {
        create: vi.fn(async () => ({ id: 'cus_new' })),
        search: vi.fn(() => paged([])),
      },
      financialConnections: {
        sessions: { create: vi.fn(async () => ({ client_secret: null })) },
      },
    }
    await expect(
      stripeBankFeed({ profile: EXAMPLE_BANK }).link({
        payload: payloadOver(client, 'pk_test_1'),
      }),
    ).rejects.toThrow('without a client secret')
  })
})
