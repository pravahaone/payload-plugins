import { describe, expect, it } from 'vitest'

import type { Config, Endpoint, PayloadRequest } from 'payload'

import { bankFeedEndpoints } from '../src/feed/endpoints'
import { canReconcilePayments } from '../src/inbox/access'
import { inboxEndpoints } from '../src/inbox/endpoints'
import { paymentOptionsStore, resolvePaymentOptions } from '../src/options'
import {
  canActOnReport,
  canReadReports,
  canReadReportsField,
} from '../src/reports/access'

// Who works the payments inbox: its collections, its endpoints, the bank
// feed's endpoints and the reports. No module registers a target here, so
// the inbox's own permission is the only way in.

const reconciles = ({ req }: { req: Pick<PayloadRequest, 'user'> }) =>
  Boolean((req.user as { books?: boolean } | null)?.books)

const config = { custom: {} } as unknown as Config
paymentOptionsStore.remember(
  config,
  resolvePaymentOptions({
    access: {
      managePaymentInstructions: () => false,
      reconcilePayments: reconciles,
    },
  }),
)

const request = (user: null | { books?: boolean; id: number }) =>
  ({
    data: {},
    payload: { config },
    routeParams: {},
    user,
  }) as unknown as PayloadRequest

const bookkeeper = request({ books: true, id: 7 })
const member = request({ id: 3 })

const endpoint = (endpoints: Endpoint[], method: string, path: string) =>
  endpoints.find((one) => one.method === method && one.path === path)!

describe('the payments inbox', () => {
  it('is worked by whoever reconciles payments', () => {
    expect(
      [request(null), member, bookkeeper].map((req) =>
        canReconcilePayments({ req } as never),
      ),
    ).toEqual([false, false, true])
  })

  it('refuses its endpoints to anyone else, and lets the bookkeeper past', async () => {
    const importExport = endpoint(inboxEndpoints, 'post', '/import')
    await expect(importExport.handler(request(null))).rejects.toMatchObject({
      status: 401,
    })
    await expect(importExport.handler(member)).rejects.toMatchObject({
      message: 'You may not work the payments inbox.',
      status: 403,
    })
    // Past the check, the next answer is that the app reads no export.
    await expect(importExport.handler(bookkeeper)).rejects.toMatchObject({
      message: 'This app reads no bank’s export.',
    })
  })

  it("refuses the bank feed's endpoints to anyone else, and tells the bookkeeper there is no feed", async () => {
    const accounts = endpoint(bankFeedEndpoints, 'get', '/bank-feed')
    await expect(accounts.handler(request(null))).rejects.toMatchObject({
      status: 401,
    })
    await expect(accounts.handler(member)).rejects.toMatchObject({
      message: 'You may not work the payments inbox.',
      status: 403,
    })
    await expect(accounts.handler(bookkeeper)).rejects.toMatchObject({
      message: 'This app reads no bank feed.',
      status: 404,
    })
  })

  it('shows the bookkeeper every report, and a member their own', async () => {
    expect(canActOnReport(bookkeeper, 'any')).toBe(true)
    expect(canActOnReport(member, 'any')).toBe(false)
    expect(await canReadReportsField({ req: bookkeeper } as never)).toBe(true)
    expect(await canReadReportsField({ req: member } as never)).toBe(false)
    expect(await canReadReports({ req: bookkeeper } as never)).toBe(true)
    expect(await canReadReports({ req: member } as never)).toEqual({
      member: { equals: 3 },
    })
    expect(await canReadReports({ req: request(null) } as never)).toBe(false)
  })
})
