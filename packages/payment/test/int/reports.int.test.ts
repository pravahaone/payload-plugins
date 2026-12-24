import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
  APIError,
  commitTransaction,
  createPayloadRequest,
  getPayload,
  initTransaction,
  type CollectionBeforeChangeHook,
  type Payload,
} from 'payload'

import { getMessagingOptions } from '@pravahaone/payload-messaging/server'

import { EXAMPLE_BANK } from '../../dev/bank'
import config, { STAFF_DOMAIN } from '../../dev/payload.config'
import {
  allocateIncomingPayment,
  importBankCsv,
  receiveReport,
  registerAllocationTargets,
  reportPayment,
  suggestAllocations,
  withdrawReport,
  type AllocationTarget,
  type BankFeedTransaction,
  type IncomingPaymentRow,
  type ReportedPayment,
} from '../../src'
import { IMPORT_BANK_FEED_TASK, importBankFeed } from '../../src/feed/bank-feed'
import { setIncomingPaymentAside } from '../../src/inbox/inbox'
import {
  addBusinessDaysInZone,
  flagUnfoundReports,
} from '../../src/reports/not-found'
import { closeReport, REPORTED_SOURCE } from '../../src/reports/reports'
import { getStripeWebhooks } from '../../src/stripe'

/**
 * Payments members report sending outside the processor, under Pravaha
 * alone, with stand-ins for a module's records (a bill that owes) and for
 * donations: what a member may report and correct, what the statement settles
 * by itself and what it leaves for a person, and what a person does with a
 * report.
 */

const HEADER = 'Direction,Posted,Description,Amount,Type,Balance,Slip'
const zelleRow = (
  date: string,
  name: string,
  reference: string,
  amount: string,
) =>
  `CREDIT,${date},"Zelle payment from ${name} ${reference}",${amount},P2P_FROM_OTHER_BANK,100.00,,`

let payload: Payload
let admin: { id: string }
let member: { id: string }
let other: { id: string }

/** A stand-in record that owes: a module's booking or order. */
const bills = new Map<
  string,
  { cancelled?: boolean; member: string; owing: number; report?: unknown }
>()
const written: {
  amount: number
  doc?: string
  kind: string
  report?: string
  source: string
}[] = []

const billsTarget: AllocationTarget = {
  key: 'test.bills',
  label: 'Bills',
  allowed: ({ user }) => Boolean(user) && String(user?.id) === admin.id,
  allocate: async ({ part, payment, report }) => {
    const bill = bills.get(part.doc!)!
    bill.owing -= part.amount
    written.push({
      amount: part.amount,
      doc: part.doc,
      kind: part.kind,
      report: report ? String(report.id) : undefined,
      source: payment.source,
    })
    return {
      collection: 'bills',
      doc: part.doc!,
      entry: `entry-${written.length}`,
    }
  },
  reports: {
    mark: async ({ doc, report }) => {
      bills.get(doc)!.report = report
    },
    open: async ({ doc, member: who }) => {
      const bill = doc ? bills.get(doc) : undefined
      if (!bill || bill.cancelled || bill.member !== String(who)) return null
      return { currency: 'usd', label: `Bill ${doc}`, owing: bill.owing }
    },
    purpose: 'bookings',
  },
  reverse: async ({ part }) => {
    const bill = bills.get(part.doc)
    if (!bill) return false
    bill.owing += part.amount
    return { told: true }
  },
  suggest: async () => [],
}

const donationsTarget: AllocationTarget = {
  key: 'test.donations',
  label: 'Donations',
  allowed: ({ user }) => Boolean(user) && String(user?.id) === admin.id,
  allocate: async ({ part, payment, report }) => {
    written.push({
      amount: part.amount,
      kind: part.kind,
      report: report ? String(report.id) : undefined,
      source: payment.source,
    })
    return { collection: 'donations', doc: `donation-${written.length}` }
  },
  reports: {
    open: async ({ details, doc }) =>
      doc
        ? null
        : {
            currency: 'usd',
            details: {
              for: (details as { for?: string } | null)?.for ?? 'main',
            },
            label: 'A donation',
            owing: null,
          },
    purpose: 'donations',
  },
  standing: async ({ part }) => `receipt R-${part.doc} sent to the donor`,
  suggest: async () => [],
}

const getUser = (id: string) =>
  payload.findByID({ collection: 'users', id, overrideAccess: true })

const reqAs = async (id: null | string) =>
  createPayloadRequest({
    user: (id ? await getUser(id) : null) as never,
    payload,
  })

/** A day as the bank's export writes it, `days` from today. */
const exportDate = (days = 0) => {
  const at = new Date(Date.now() + days * 24 * 60 * 60 * 1000)
  return `${String(at.getUTCMonth() + 1).padStart(2, '0')}/${String(at.getUTCDate()).padStart(2, '0')}/${at.getUTCFullYear()}`
}

const importRows = async (...rows: string[]) =>
  importBankCsv({
    csv: [HEADER, ...rows].join('\n'),
    payload,
    profile: EXAMPLE_BANK,
    req: await reqAs(admin.id),
  })

const getRow = async (id: number | string) =>
  (await payload.findByID({
    collection: 'incoming-payments',
    depth: 0,
    id,
    overrideAccess: true,
  })) as unknown as IncomingPaymentRow & {
    allocatedBy?: unknown
    allocatedRule?: null | string
    status: string
  }

const getReport = async (id: number | string) =>
  (await payload.findByID({
    collection: 'payment-reports',
    depth: 0,
    id,
    overrideAccess: true,
  })) as unknown as ReportedPayment & {
    incomingPayment?: null | string
    resolvedBy?: null | string
    resolvedRule?: null | string
  }

const zelle = async (
  who: string,
  doc: string,
  reference: string,
  amount = 5000,
  restIsDonation?: boolean,
) =>
  reportPayment({
    input: {
      amount,
      doc,
      method: 'zelle',
      reference,
      restIsDonation,
      target: 'test.bills',
    },
    req: await reqAs(who),
  })

const getRefusal = async (work: Promise<unknown>) => {
  try {
    await work
  } catch (error) {
    return (error as { data?: { refusal?: { key?: string } } }).data?.refusal
      ?.key
  }
  return 'not refused'
}

/** A stand-in feed links nothing and lists no account. */
const noLink = {
  accounts: async () => [],
  link: async () => {
    throw new Error('not linked in the suite')
  },
}

const sinkDir = mkdtempSync(join(tmpdir(), 'payment-reports-'))
const mails = (): { subject: string; text: string; to: string }[] =>
  readdirSync(sinkDir)
    .sort()
    .map((file) => JSON.parse(readFileSync(join(sinkDir, file), 'utf8')))

beforeAll(async () => {
  payload = await getPayload({ config })
  getMessagingOptions(payload).mail.sink = sinkDir
  registerAllocationTargets(payload.config as never, [
    billsTarget,
    donationsTarget,
  ])
  await payload.delete({
    collection: 'users',
    where: { email: { like: 'reports-' } },
    overrideAccess: true,
  })
  admin = (await payload.create({
    collection: 'users',
    data: {
      email: `reports-admin${STAFF_DOMAIN}`,
      password: 'reports-password-1',
    },
    overrideAccess: true,
  })) as { id: string }
  member = (await payload.create({
    collection: 'users',
    data: {
      email: 'reports-member@example.org',
      password: 'reports-password-1',
    },
    overrideAccess: true,
  })) as { id: string }
  other = (await payload.create({
    collection: 'users',
    data: {
      email: 'reports-other@example.org',
      password: 'reports-password-1',
    },
    overrideAccess: true,
  })) as { id: string }
})

beforeEach(async () => {
  written.length = 0
  bills.clear()
  bills.set('b1', { member: '', owing: 10000 })
  bills.set('b2', { member: '', owing: 10000 })
  bills.get('b1')!.member = String(member.id)
  bills.get('b2')!.member = String(other.id)
  for (const collection of ['incoming-payments', 'payment-reports'] as const) {
    await payload.delete({
      collection,
      where: { id: { exists: true } },
      overrideAccess: true,
    })
  }
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('a member reports a payment', () => {
  it('records a claim the record shows, and corrects it in place', async () => {
    const first = await zelle(member.id, 'b1', 'CTI-abc def ghi')
    expect(first).toMatchObject({
      amount: 5000,
      currency: 'usd',
      label: 'Bill b1',
      method: 'zelle',
      reference: 'CTIabcdefghi',
      referenceKey: 'abcdefghi',
      status: 'open',
    })
    expect(bills.get('b1')!.report).toBe(first.id)
    // A mistyped number is corrected by reporting again: one report, changed.
    const second = await zelle(member.id, 'b1', 'CTIabcdefghj')
    expect(second.id).toBe(first.id)
    expect(second.reference).toBe('CTIabcdefghj')
    expect(written).toHaveLength(0)
  })

  it('refuses what cannot be a report, naming why', async () => {
    expect(await getRefusal(zelle(other.id, 'b1', 'CTIabcdefghi'))).toBe(
      'payment.refusals.reportNotFound',
    )
    expect(await getRefusal(zelle(member.id, 'b1', 'CTI#'))).toBe(
      'payment.refusals.zelleNumber',
    )
    expect(
      await getRefusal(
        reportPayment({
          input: {
            amount: 5000,
            check: {
              accountLast4: '6789',
              number: '1234',
              routing: '021000022',
              writtenOn: new Date().toISOString().slice(0, 10),
            },
            doc: 'b1',
            method: 'check',
            target: 'test.bills',
          },
          req: await reqAs(member.id),
        }),
      ),
    ).toBe('payment.refusals.check.routing')
    // A donation by check is not taken: the check row is offered for bookings.
    expect(
      await getRefusal(
        reportPayment({
          input: { amount: 5000, method: 'check', target: 'test.donations' },
          req: await reqAs(member.id),
        }),
      ),
    ).toBe('payment.refusals.methodNotTaken')
    expect(
      await getRefusal(
        reportPayment({
          input: { amount: 5000, method: 'zelle', reference: 'CTIabcdefghi' },
          req: await reqAs(null),
        }),
      ),
    ).toBe('payment.refusals.signInRequired')
  })

  it('writes one report when a member sends the same one twice at once', async () => {
    const first = await reqAs(member.id)
    await initTransaction(first)
    await reportPayment({
      input: {
        amount: 5000,
        doc: 'b1',
        method: 'zelle',
        reference: 'CTItwiceaton1',
        target: 'test.bills',
      },
      req: first,
    })
    const second = zelle(member.id, 'b1', 'CTItwiceaton1')
    await new Promise((resolve) => setTimeout(resolve, 300))
    await commitTransaction(first)
    await second
    const { totalDocs } = await payload.count({
      collection: 'payment-reports',
      overrideAccess: true,
      where: { referenceKey: { equals: 'ctitwiceaton1' } },
    })
    expect(totalDocs).toBe(1)
  })

  it('lets one number stand for one payment', async () => {
    await zelle(member.id, 'b1', 'CTIabcdefghi')
    expect(await getRefusal(zelle(other.id, 'b2', 'ctiABCDEFGHI'))).toBe(
      'payment.refusals.referenceTaken',
    )
  })

  it('lets one number stand for one payment when two members send it at once', async () => {
    const first = await reqAs(member.id)
    await initTransaction(first)
    await reportPayment({
      input: {
        amount: 5000,
        doc: 'b1',
        method: 'zelle',
        reference: 'CTIbothatonce',
        target: 'test.bills',
      },
      req: first,
    })
    const second = getRefusal(zelle(other.id, 'b2', 'CTIbothatonce'))
    await new Promise((resolve) => setTimeout(resolve, 300))
    await commitTransaction(first)
    expect(await second).toBe('payment.refusals.referenceTaken')
    const { totalDocs } = await payload.count({
      collection: 'payment-reports',
      overrideAccess: true,
      where: { referenceKey: { equals: 'ctibothatonce' } },
    })
    expect(totalDocs).toBe(1)
  })

  it('is read by its member and by those who look after it, nobody else', async () => {
    await zelle(member.id, 'b1', 'CTIabcdefghi')
    const read = async (id: string) =>
      (
        await payload.find({
          collection: 'payment-reports',
          overrideAccess: false,
          req: await reqAs(id),
          user: await getUser(id),
        })
      ).totalDocs
    expect(await read(member.id)).toBe(1)
    expect(await read(other.id)).toBe(0)
    expect(await read(admin.id)).toBe(1)
  })

  it('shows who made and changed it to staff, never to its member', async () => {
    const report = await zelle(member.id, 'b1', 'CTIabcdefghi')
    const read = async (id: string) =>
      (await payload.findByID({
        collection: 'payment-reports',
        depth: 0,
        id: report.id,
        overrideAccess: false,
        req: await reqAs(id),
        user: await getUser(id),
      })) as unknown as Record<string, unknown>
    const own = await read(member.id)
    expect(own.id).toBe(report.id)
    expect(own).not.toHaveProperty('createdBy')
    expect(own).not.toHaveProperty('updatedBy')
    expect(await read(admin.id)).toHaveProperty('createdBy')
  })

  it('is taken back by its member alone, and the record owes again', async () => {
    const report = await zelle(member.id, 'b1', 'CTIabcdefghi')
    expect(
      await getRefusal(
        withdrawReport({ id: report.id, req: await reqAs(other.id) }),
      ),
    ).toBe('payment.refusals.reportNotFound')
    await withdrawReport({ id: report.id, req: await reqAs(member.id) })
    expect((await getReport(report.id)).status).toBe('withdrawn')
    expect(bills.get('b1')!.report).toBeNull()
    expect(
      await getRefusal(
        withdrawReport({ id: report.id, req: await reqAs(member.id) }),
      ),
    ).toBe('payment.refusals.reportNotOpen')
  })

  it('is never saved from the admin panel, so a form opened before it changed writes nothing', async () => {
    const report = await zelle(member.id, 'b1', 'CTIabcdefghi')
    const form = await payload.findByID({
      collection: 'payment-reports',
      depth: 0,
      id: report.id,
      overrideAccess: false,
      user: await getUser(admin.id),
    })
    await withdrawReport({ id: report.id, req: await reqAs(member.id) })
    await expect(
      payload.update({
        collection: 'payment-reports',
        data: form as never,
        id: report.id,
        overrideAccess: false,
        user: await getUser(admin.id),
      }),
    ).rejects.toMatchObject({ status: 403 })
    expect((await getReport(report.id)).status).toBe('withdrawn')
  })
})

describe('an account deleted for good', () => {
  it('takes its payment reports with it', async () => {
    const leaving = (await payload.create({
      collection: 'users',
      data: {
        email: 'reports-leaving@example.org',
        password: 'reports-password-1',
      },
      overrideAccess: true,
    })) as { id: string }
    bills.set('b9', { member: String(leaving.id), owing: 10000 })
    const report = await zelle(leaving.id, 'b9', 'CTIleaving01')
    await payload.delete({
      collection: 'users',
      id: leaving.id,
      overrideAccess: true,
    })
    const left = await payload.count({
      collection: 'payment-reports',
      overrideAccess: true,
      where: { id: { equals: report.id } },
    })
    expect(left.totalDocs).toBe(0)
  })
})

describe('an account whose delete is refused', () => {
  it('keeps its payment reports, alone or among others', async () => {
    const [kept, other] = (await Promise.all(
      ['reports-refused', 'reports-beside-refused'].map((name) =>
        payload.create({
          collection: 'users',
          data: {
            email: `${name}@example.org`,
            password: 'reports-password-1',
          },
          overrideAccess: true,
        }),
      ),
    )) as unknown as [{ id: string }, { id: string }]
    bills.set('b10', { member: String(kept.id), owing: 10000 })
    const report = await zelle(kept.id, 'b10', 'CTIkept01')

    // As a plugin listed later, or the sign-in adapter, refuses one of them.
    const hooks = payload.collections.users.config.hooks
      .beforeDelete as unknown[]
    const refuse = ({ id }: { id: string }) => {
      if (id !== kept.id) return
      throw new APIError('Cancel the recurring donation first.', 409)
    }
    hooks.push(refuse)
    try {
      await expect(
        payload.delete({
          collection: 'users',
          id: kept.id,
          overrideAccess: true,
        }),
      ).rejects.toThrow('Cancel the recurring donation first.')
      expect((await getReport(report.id)).id).toBe(report.id)

      const bulk = await payload
        .delete({
          collection: 'users',
          overrideAccess: true,
          where: { id: { in: [other.id, kept.id] } },
        })
        .catch((error: unknown) => error)
      expect((await getReport(report.id)).id).toBe(report.id)
      expect(bulk).toMatchObject({
        message: 'No account was deleted. Cancel the recurring donation first.',
        status: 409,
      })
      const { totalDocs } = await payload.count({
        collection: 'users',
        overrideAccess: true,
        where: { id: { in: [other.id, kept.id] } },
      })
      expect(totalDocs).toBe(2)
    } finally {
      hooks.splice(hooks.indexOf(refuse), 1)
    }
  })
})

describe('the statement settles a report by itself', () => {
  it('when its row carries the reported number in any case, and pays no more than is owing', async () => {
    const report = await zelle(member.id, 'b1', 'CTIabcdefghi')
    const { applied, created } = await importRows(
      zelleRow('10/06/2026', 'JANE Q PUBLIC', 'Ctiabcdefghi', '50.00'),
    )
    expect(applied).toEqual(created)
    const row = await getRow(created[0]!)
    expect(row).toMatchObject({
      allocatedBy: null,
      allocatedRule: 'reported-reference',
      status: 'allocated',
    })
    expect(written).toEqual([
      {
        amount: 5000,
        doc: 'b1',
        kind: 'settle',
        report: String(report.id),
        source: 'bank:example-bank',
      },
    ])
    expect(await getReport(report.id)).toMatchObject({
      incomingPayment: row.id,
      resolvedBy: null,
      resolvedRule: 'reported-reference',
      status: 'settled',
    })
    expect(bills.get('b1')).toMatchObject({ owing: 5000, report: null })
    // The number is spent: nobody may report it again.
    expect(await getRefusal(zelle(member.id, 'b1', 'CTIabcdefghi'))).toBe(
      'payment.refusals.referenceTaken',
    )
  })

  it('when the member reports after the row came in, at once', async () => {
    const { created } = await importRows(
      zelleRow(exportDate(-1), 'JANE Q PUBLIC', 'Ctiabcdefghi', '50.00'),
    )
    expect(await getRow(created[0]!)).toMatchObject({ status: 'unmatched' })
    const report = await zelle(member.id, 'b1', 'CTIabcdefghi')
    expect(report).toMatchObject({
      incomingPayment: created[0],
      resolvedRule: 'reported-reference',
      status: 'settled',
    })
    expect(await getRow(created[0]!)).toMatchObject({
      allocatedRule: 'reported-reference',
      status: 'allocated',
    })
    expect(bills.get('b1')).toMatchObject({ owing: 5000 })
  })

  it('⚠️ finds the row with the member’s number among MORE THAN TWENTY of its amount', async () => {
    const { created } = await importRows(
      zelleRow(exportDate(-3), 'JANE Q PUBLIC', 'Ctiabcdefghi', '50.00'),
      ...Array.from({ length: 25 }, (_, index) =>
        zelleRow(
          exportDate(-1),
          `DONOR ${index}`,
          `250102${String(index).padStart(5, '0')}`,
          '50.00',
        ),
      ),
    )
    const report = await zelle(member.id, 'b1', 'CTIabcdefghi')
    expect(report).toMatchObject({
      incomingPayment: created[0],
      resolvedRule: 'reported-reference',
      status: 'settled',
    })
  })

  it('never by the rule when the row is not the amount the member reported', async () => {
    const report = await zelle(member.id, 'b1', 'CTIabcdefghi', 5000)
    const { created } = await importRows(
      zelleRow(exportDate(-1), 'JANE Q PUBLIC', 'Ctiabcdefghi', '70.00'),
    )
    expect(await getRow(created[0]!)).toMatchObject({ status: 'suggested' })
    expect((await getReport(report.id)).status).toBe('open')
    expect(written).toHaveLength(0)
  })

  it('offers a person the row of the same amount when the member reports a number the bank never printed', async () => {
    const { created } = await importRows(
      zelleRow(exportDate(-1), 'JANE Q PUBLIC', 'CTZ0pq0xvbnm', '50.00'),
    )
    const report = await zelle(member.id, 'b1', '6290000123')
    expect(report.status).toBe('open')
    expect(await getRow(created[0]!)).toMatchObject({ status: 'suggested' })
    expect(written).toHaveLength(0)
  })

  it('when the member typed only the nine characters their bank showed them', async () => {
    const report = await zelle(member.id, 'b1', 'k4m2xq7tz')
    const { created } = await importRows(
      zelleRow('10/06/2026', 'JANE Q PUBLIC', 'Back4m2xq7tz', '50.00'),
    )
    expect(await getRow(created[0]!)).toMatchObject({
      allocatedRule: 'reported-reference',
      status: 'allocated',
    })
    expect(await getReport(report.id)).toMatchObject({ status: 'settled' })
    expect(await getRefusal(zelle(member.id, 'b1', 'BACk4m2xq7tz'))).toBe(
      'payment.refusals.referenceTaken',
    )
  })

  it('never when the row pays more than is owing: a person decides, offered the report first', async () => {
    // A member may say they sent more than is owing, and that the rest is a
    // donation; what the rest is for is still staff's to decide.
    const report = await zelle(member.id, 'b1', 'CTIabcdefghi', 15000, true)
    expect(report).toMatchObject({
      amount: 15000,
      restIsDonation: true,
      status: 'open',
    })
    const { applied, created } = await importRows(
      zelleRow('10/06/2026', 'JANE Q PUBLIC', 'CTIabcdefghi', '150.00'),
    )
    expect(applied).toEqual([])
    const row = await getRow(created[0]!)
    expect(row.status).toBe('suggested')
    const { candidates } = await suggestAllocations({
      payload,
      payment: row,
      req: await reqAs(admin.id),
    })
    expect(candidates[0]).toMatchObject({
      amount: 10000,
      doc: 'b1',
      kind: 'settle',
      owing: 10000,
      report: String(report.id),
      restIsDonation: true,
      why: 'reference',
    })
    expect(written).toHaveLength(0)
  })

  it('never for a record no longer taking payments', async () => {
    await zelle(member.id, 'b1', 'CTIabcdefghi')
    bills.get('b1')!.cancelled = true
    const { applied, created } = await importRows(
      zelleRow('10/06/2026', 'JANE Q PUBLIC', 'CTIabcdefghi', '50.00'),
    )
    expect(applied).toEqual([])
    expect((await getRow(created[0]!)).status).toBe('unmatched')
  })

  it('for a donation, made when its money is', async () => {
    const report = await reportPayment({
      input: {
        amount: 2500,
        details: { for: 'north' },
        method: 'zelle',
        reference: '31000000017',
        // A donation has no debt for the rest to be over.
        restIsDonation: true,
        target: 'test.donations',
      },
      req: await reqAs(member.id),
    })
    expect(report).toMatchObject({
      details: { for: 'north' },
      doc: null,
      restIsDonation: false,
    })
    const { applied } = await importRows(
      zelleRow('10/06/2026', 'JANE Q PUBLIC', '31000000017', '25.00'),
    )
    expect(applied).toHaveLength(1)
    expect(written).toEqual([
      {
        amount: 2500,
        kind: 'create',
        report: String(report.id),
        source: 'bank:example-bank',
      },
    ])
    expect(await getReport(report.id)).toMatchObject({
      entry: 'donation-1',
      status: 'settled',
    })
  })
})

describe('a person and a report', () => {
  it('is offered a report of the same method and amount whose number matched nothing', async () => {
    const report = await zelle(member.id, 'b1', 'CTIabcdefghi')
    const { applied, created } = await importRows(
      zelleRow(exportDate(-1), 'JANE Q PUBLIC', 'CTIzzzzzzzzz', '50.00'),
    )
    expect(applied).toEqual([])
    const row = await getRow(created[0]!)
    const { candidates } = await suggestAllocations({
      payload,
      payment: row,
      req: await reqAs(admin.id),
    })
    expect(candidates[0]).toMatchObject({
      doc: 'b1',
      report: String(report.id),
      why: 'reported',
    })
    // Confirming it settles the report with this row as its money.
    await allocateIncomingPayment({
      id: row.id,
      parts: [
        {
          amount: 5000,
          doc: 'b1',
          kind: 'settle',
          member: member.id,
          report: String(report.id),
          target: 'test.bills',
        },
      ],
      payload,
      req: await reqAs(admin.id),
    })
    expect(await getReport(report.id)).toMatchObject({
      incomingPayment: row.id,
      resolvedBy: admin.id,
      status: 'settled',
    })
  })

  it('is offered with the day it was reported on the site’s calendar', async () => {
    // 03:00 UTC yesterday is the evening before in Chicago.
    const at = new Date()
    at.setUTCHours(3, 0, 0, 0)
    at.setTime(at.getTime() - 24 * 60 * 60 * 1000)
    const chicagoDay = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Chicago',
    }).format(at)
    const report = await zelle(member.id, 'b1', 'CTIabcdefghi')
    await payload.db.updateOne({
      collection: 'payment-reports',
      data: { createdAt: at.toISOString() },
      id: report.id,
    })
    const { created } = await importRows(
      zelleRow(exportDate(-1), 'JANE Q PUBLIC', 'CTIzzzzzzzzz', '50.00'),
    )
    const timezones = payload.config.admin.timezones
    const before = timezones.defaultTimezone
    timezones.defaultTimezone = 'America/Chicago'
    try {
      const { candidates } = await suggestAllocations({
        payload,
        payment: await getRow(created[0]!),
        req: await reqAs(admin.id),
      })
      expect(candidates[0]!.label).toBe(
        `Bill b1 · Zelle CTIabcdefghi reported ${chicagoDay}`,
      )
    } finally {
      timezones.defaultTimezone = before
    }
  })

  it('records a check as received on what it is for, as a person’s entry', async () => {
    const report = await reportPayment({
      input: {
        amount: 7500,
        check: {
          accountLast4: '6789',
          number: '01234',
          routing: '021000021',
          writtenOn: new Date().toISOString().slice(0, 10),
        },
        doc: 'b1',
        method: 'check',
        target: 'test.bills',
      },
      req: await reqAs(member.id),
    })
    expect(report).toMatchObject({
      check: { accountLast4: '6789', number: '1234', routing: '021000021' },
      reference: '1234',
      referenceKey: 'check:021000021:6789:1234',
    })
    await expect(
      receiveReport({ id: report.id, req: await reqAs(other.id) }),
    ).rejects.toThrow()
    await receiveReport({
      amount: 7000,
      id: report.id,
      req: await reqAs(admin.id),
    })
    expect(written).toEqual([
      {
        amount: 7000,
        doc: 'b1',
        kind: 'settle',
        report: String(report.id),
        source: REPORTED_SOURCE,
      },
    ])
    expect(await getReport(report.id)).toMatchObject({
      incomingPayment: null,
      resolvedBy: admin.id,
      status: 'settled',
    })
    expect(bills.get('b1')).toMatchObject({ owing: 3000, report: null })
  })

  it('closes a report nothing came for, and the record owes again', async () => {
    const report = await zelle(member.id, 'b1', 'CTIabcdefghi')
    await closeReport({
      id: report.id,
      reason: 'Nothing arrived in three weeks',
      req: await reqAs(admin.id),
    })
    expect(await getReport(report.id)).toMatchObject({
      closedReason: 'Nothing arrived in three weeks',
      status: 'closed',
    })
    expect(bills.get('b1')!.report).toBeNull()
    // A closed report's number may be reported again.
    expect((await zelle(member.id, 'b1', 'CTIabcdefghi')).status).toBe('open')
  })
})

describe('the bank feed', () => {
  const credit = (
    id: string,
    status: BankFeedTransaction['status'],
    description: string,
    amount = 5000,
  ): BankFeedTransaction => ({
    amount,
    currency: 'USD',
    description,
    id,
    status,
    transactedAt: '2026-10-05T12:00:00.000Z',
  })
  const read = async (...transactions: BankFeedTransaction[]) =>
    importBankFeed({
      feed: {
        ...noLink,
        key: 'feed:test',
        profile: EXAMPLE_BANK,
        transactions: async () => transactions,
      },
      payload,
      req: await reqAs(admin.id),
    })

  it('leaves out the statement’s row for money the feed recorded, never a payer’s next donation', async () => {
    // No number: the parse takes the surname for one.
    const donation = (id: string, days: number): BankFeedTransaction => ({
      amount: 5000,
      currency: 'usd',
      description: 'Zelle payment from JOHN CHRISTIANSEN',
      id,
      status: 'posted',
      transactedAt: new Date(
        Date.now() + days * 24 * 60 * 60 * 1000,
      ).toISOString(),
    })
    expect(
      (await read(donation('fctxn_donation_1', -10))).created,
    ).toHaveLength(1)
    const { created, duplicates } = await importRows(
      `CREDIT,${exportDate(-10)},"Zelle payment from JOHN CHRISTIANSEN",50.00,P2P_FROM_OTHER_BANK,100.00,,`,
      `CREDIT,${exportDate(0)},"Zelle payment from JOHN CHRISTIANSEN",50.00,P2P_FROM_OTHER_BANK,100.00,,`,
    )
    expect(duplicates).toBe(1)
    expect(created).toHaveLength(1)
  })

  it('is read every hour and after the processor refreshes it', () => {
    expect(
      (payload.config.jobs.tasks ?? []).map((task) => task.slug),
    ).toContain(IMPORT_BANK_FEED_TASK)
    expect(
      getStripeWebhooks(payload).some(
        ({ handlers }) =>
          'financial_connections.account.refreshed_transactions' in handlers,
      ),
    ).toBe(true)
  })

  it('records a credit when it shows, pending, and settles the report it carries', async () => {
    const report = await zelle(member.id, 'b1', 'CTIabcdefghi')
    const pending = await read(
      credit(
        'fctxn_1',
        'pending',
        'Zelle payment from JANE Q PUBLIC CTIabcdefghi',
      ),
      credit('fctxn_2', 'posted', 'ATM WITHDRAWAL', -2000),
      credit('fctxn_3', 'posted', 'REMOTE ONLINE DEPOSIT # 1', 15000),
    )
    expect(pending).toMatchObject({ duplicates: 0, unrecognized: 1 })
    expect(pending.applied).toEqual(pending.created)
    expect(await getRow(pending.created[0]!)).toMatchObject({
      allocatedRule: 'reported-reference',
      receivedAt: '2026-10-05T12:00:00.000Z',
      reference: 'CTIabcdefghi',
      source: 'feed:test',
      status: 'allocated',
    })
    expect((await getReport(report.id)).status).toBe('settled')

    // The same money posting, and the statement's row for it, record nothing.
    const posted = await read(
      credit(
        'fctxn_1',
        'posted',
        'Zelle payment from JANE Q PUBLIC CTIabcdefghi',
      ),
    )
    expect(posted).toMatchObject({ created: [], duplicates: 1 })
    const statement = await importRows(
      zelleRow('10/06/2026', 'JANE Q PUBLIC', 'CTIabcdefghi', '50.00'),
    )
    expect(statement).toMatchObject({ created: [], duplicates: 1 })
    expect(written).toHaveLength(1)
  })

  it('sets aside a voided credit nothing was allocated to', async () => {
    const { created } = await read(
      credit('fctxn_4', 'pending', 'Zelle payment from SAM LEE 25010213456'),
    )
    const voided = await read(
      credit('fctxn_4', 'void', 'Zelle payment from SAM LEE 25010213456'),
    )
    expect(voided).toMatchObject({ raised: 0, setAside: 1 })
    expect(await getRow(created[0]!)).toMatchObject({ status: 'ignored' })
    expect(await read()).toMatchObject({ raised: 0, setAside: 0 })
  })

  it('takes back a voided credit that paid a record, as a returned debit: it owes again and staff are told', async () => {
    const report = await zelle(member.id, 'b1', 'CTIabcdefghi')
    const { created } = await read(
      credit(
        'fctxn_5',
        'pending',
        'Zelle payment from JANE Q PUBLIC CTIabcdefghi',
      ),
    )
    expect(bills.get('b1')!.owing).toBe(5000)
    const voided = await read(
      credit(
        'fctxn_5',
        'void',
        'Zelle payment from JANE Q PUBLIC CTIabcdefghi',
      ),
    )
    expect(voided).toMatchObject({ raised: 1, setAside: 0 })
    expect(bills.get('b1')!.owing).toBe(10000)
    expect(await getRow(created[0]!)).toMatchObject({ status: 'ignored' })
    expect(await getReport(report.id)).toMatchObject({ status: 'closed' })
    const { docs } = await payload.find({
      collection: 'incoming-payments',
      overrideAccess: true,
      where: { kind: { equals: 'refund' } },
    })
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({
      amount: 5000,
      reverses: [
        { amount: 5000, collection: 'bills', doc: 'b1', label: 'Bills b1' },
      ],
      source: 'feed:test',
      sourceKey: 'fctxn_5:void',
      status: 'unmatched',
    })
    expect((docs[0] as { memo?: string }).memo).toContain(
      'Taken back, and owing again: Bills b1',
    )
    // Read again, nothing is taken back or raised twice.
    expect(
      await read(
        credit(
          'fctxn_5',
          'void',
          'Zelle payment from JANE Q PUBLIC CTIabcdefghi',
        ),
      ),
    ).toMatchObject({ raised: 0 })
    expect(bills.get('b1')!.owing).toBe(10000)
  })

  it('leaves a voided donation for a person, whose receipt may be out', async () => {
    await reportPayment({
      input: {
        amount: 2500,
        method: 'zelle',
        reference: '31000000018',
        target: 'test.donations',
      },
      req: await reqAs(member.id),
    })
    const { created } = await read(
      credit(
        'fctxn_6',
        'pending',
        'Zelle payment from JANE Q PUBLIC 31000000018',
        2500,
      ),
    )
    expect(written).toHaveLength(1)
    await read(
      credit(
        'fctxn_6',
        'void',
        'Zelle payment from JANE Q PUBLIC 31000000018',
        2500,
      ),
    )
    // The money is not counted as received, and later reads are quiet.
    expect(await getRow(created[0]!)).toMatchObject({
      allocations: [expect.objectContaining({ doc: 'donation-1' })],
      status: 'ignored',
    })
    const { docs } = await payload.find({
      collection: 'incoming-payments',
      overrideAccess: true,
      where: { kind: { equals: 'refund' } },
    })
    expect((docs[0] as { memo?: string }).memo).toContain(
      'Not taken back: Donations donation-1, receipt R-donation-1 sent to the donor ($25.00).',
    )
    // Its money never arrived, so it is not taken back up.
    await expect(
      setIncomingPaymentAside({
        id: created[0]!,
        payload,
        reason: null,
        req: await createPayloadRequest({ payload }),
      }),
    ).rejects.toThrow(/voided this payment after it was allocated/)
    expect(
      await read(
        credit(
          'fctxn_6',
          'void',
          'Zelle payment from JANE Q PUBLIC 31000000018',
          2500,
        ),
      ),
    ).toMatchObject({ raised: 0, setAside: 0 })
  })

  it('raises the refund line on the next read when it could not be written with the reversal', async () => {
    await zelle(other.id, 'b2', 'CTIfailedline')
    const { created } = await read(
      credit(
        'fctxn_7',
        'pending',
        'Zelle payment from JANE Q PUBLIC CTIfailedline',
      ),
    )
    const hooks = payload.collections['incoming-payments'].config.hooks
    const refuseLine: CollectionBeforeChangeHook = ({ data }) => {
      if (data.kind === 'refund') throw new Error('the database is away')
      return data
    }
    hooks.beforeChange.push(refuseLine)
    try {
      expect(
        await read(
          credit(
            'fctxn_7',
            'void',
            'Zelle payment from JANE Q PUBLIC CTIfailedline',
          ),
        ),
      ).toMatchObject({ raised: 0, setAside: 1 })
    } finally {
      hooks.beforeChange.splice(hooks.beforeChange.indexOf(refuseLine), 1)
    }
    expect(bills.get('b2')!.owing).toBe(10000)
    expect(await getRow(created[0]!)).toMatchObject({ status: 'ignored' })
    expect(
      await read(
        credit(
          'fctxn_7',
          'void',
          'Zelle payment from JANE Q PUBLIC CTIfailedline',
        ),
      ),
    ).toMatchObject({ raised: 1 })
    const { docs } = await payload.find({
      collection: 'incoming-payments',
      overrideAccess: true,
      where: { sourceKey: { equals: 'fctxn_7:void' } },
    })
    expect(docs).toHaveLength(1)
    expect((docs[0] as { memo?: string }).memo).toContain(
      'It had paid for Bills b2 ($50.00)',
    )
    expect(bills.get('b2')!.owing).toBe(10000)
  })
})

describe('a reported Zelle the bank feed has not shown', () => {
  const DAY = 24 * 60 * 60 * 1000
  const feedShows = async (at: Date, ...transactions: BankFeedTransaction[]) =>
    importBankFeed({
      feed: {
        ...noLink,
        key: 'feed:stripe',
        profile: EXAMPLE_BANK,
        transactions: async () => transactions,
      },
      payload,
      req: await reqAs(admin.id),
      now: at,
    })
  const later = (id: string, at: Date): BankFeedTransaction => ({
    amount: 999,
    currency: 'usd',
    description: 'Zelle payment from SOMEONE ELSE 25010299999',
    id,
    status: 'posted',
    transactedAt: at.toISOString(),
  })

  it('counts business days, Monday to Friday', () => {
    const friday = new Date('2026-10-02T15:00:00.000Z')
    expect(addBusinessDaysInZone(friday, 3).toISOString()).toBe(
      '2026-10-07T15:00:00.000Z',
    )
    const saturday = new Date('2026-10-03T15:00:00.000Z')
    expect(addBusinessDaysInZone(saturday, 3).toISOString()).toBe(
      '2026-10-07T15:00:00.000Z',
    )
  })

  it('counts on the zone’s calendar across a change of the clocks', () => {
    // Saturday 23:30 in Chicago, the night the clocks spring forward.
    const saturday = new Date('2026-03-08T05:30:00.000Z')
    expect(
      addBusinessDaysInZone(saturday, 3, 'America/Chicago').toISOString(),
    ).toBe('2026-03-12T04:30:00.000Z')
  })

  it('is flagged once the feed has read past three business days: the record owes again and the member is asked', async () => {
    const report = await zelle(member.id, 'b1', 'CTIabcdefghi')
    expect(bills.get('b1')!.report).toBe(report.id)
    const now = new Date(Date.now() + 10 * DAY)
    const before = mails().length

    // Nothing yet: the feed has shown nothing after the third business day.
    expect(
      await flagUnfoundReports({ now, payload, req: await reqAs(null) }),
    ).toEqual([])

    await feedShows(now, later('fctxn_later_1', now))
    expect(
      await flagUnfoundReports({ now, payload, req: await reqAs(null) }),
    ).toEqual([report.id])
    expect(await getReport(report.id)).toMatchObject({
      notFoundAt: now.toISOString(),
      status: 'open',
    })
    expect(bills.get('b1')!.report).toBeNull()
    // Queued with the mark, so a mail that fails is tried again.
    expect(mails().slice(before)).toHaveLength(0)
    await payload.jobs.run({ allQueues: true, overrideAccess: true })
    const sent = mails().slice(before)
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      subject: 'We have not found your Zelle payment yet',
      to: 'reports-member@example.org',
    })
    expect(sent[0]!.text).toContain('CTIabcdefghi')
    // Flagged once.
    expect(
      await flagUnfoundReports({ now, payload, req: await reqAs(null) }),
    ).toEqual([])

    // A corrected number is looked for afresh, and the record waits again.
    const corrected = await zelle(member.id, 'b1', 'CTIzyxwvutsr')
    expect(corrected).toMatchObject({ id: report.id, notFoundAt: null })
    expect(bills.get('b1')!.report).toBe(report.id)
  })

  it('counts from the last correction, not the first report', async () => {
    const report = await zelle(member.id, 'b1', 'CTIabcdefghi')
    const past = new Date(Date.now() - 20 * DAY).toISOString()
    await payload.db.updateOne({
      collection: 'payment-reports',
      data: { createdAt: past, updatedAt: past },
      id: report.id,
      req: await reqAs(null),
    })
    await zelle(member.id, 'b1', 'CTIzyxwvutsr')
    const now = new Date(Date.now() + DAY)
    await feedShows(now, later('fctxn_later_3', now))
    expect(
      await flagUnfoundReports({ now, payload, req: await reqAs(null) }),
    ).toEqual([])
  })

  it('is held for a person while money of its amount waits unmatched in the inbox', async () => {
    const report = await zelle(member.id, 'b1', '6290000123', 2000)
    const now = new Date(Date.now() + 10 * DAY)
    const before = mails().length
    const { created } = await feedShows(
      now,
      {
        amount: 2000,
        currency: 'usd',
        description: 'Zelle payment from JANE Q PUBLIC CTZ0pq0xvbnm',
        id: 'fctxn_citizens',
        status: 'pending',
        transactedAt: new Date().toISOString(),
      },
      later('fctxn_later_4', now),
    )
    expect(await getRow(created[0]!)).toMatchObject({ status: 'suggested' })
    expect(
      await flagUnfoundReports({ now, payload, req: await reqAs(null) }),
    ).toEqual([])
    expect(await getReport(report.id)).toMatchObject({
      notFoundAt: null,
      status: 'open',
    })
    expect(mails().slice(before)).toHaveLength(0)
  })

  it('is not held by money of its amount that came after it fell due', async () => {
    const report = await zelle(member.id, 'b1', '6290000123', 2000)
    const now = new Date(Date.now() + 10 * DAY)
    await feedShows(
      now,
      {
        amount: 2000,
        currency: 'usd',
        description: 'Zelle payment from SOMEONE ELSE 25010277777',
        id: 'fctxn_after_due',
        status: 'posted',
        transactedAt: new Date(Date.now() + 9 * DAY).toISOString(),
      },
      later('fctxn_later_5', now),
    )
    expect(
      await flagUnfoundReports({ now, payload, req: await reqAs(null) }),
    ).toEqual([report.id])
  })

  it('counts from the member’s report, never from a note staff added since', async () => {
    const report = await zelle(member.id, 'b1', 'CTIabcdefghi')
    const past = new Date(Date.now() - 20 * DAY).toISOString()
    await payload.db.updateOne({
      collection: 'payment-reports',
      data: { createdAt: past, reportedAt: past, updatedAt: past },
      id: report.id,
      req: await reqAs(null),
    })
    await payload.update({
      collection: 'payment-reports',
      data: { label: 'Annotated by staff' } as never,
      id: report.id,
      overrideAccess: true,
    })
    const now = new Date(Date.now() + DAY)
    await feedShows(now, later('fctxn_later_6', now))
    expect(
      await flagUnfoundReports({ now, payload, req: await reqAs(null) }),
    ).toEqual([report.id])
  })

  it('still settles when the money with its number turns up later', async () => {
    const report = await zelle(member.id, 'b1', 'CTIabcdefghi')
    const now = new Date(Date.now() + 10 * DAY)
    await feedShows(now, later('fctxn_later_2', now))
    await flagUnfoundReports({ now, payload, req: await reqAs(null) })
    const { applied } = await feedShows(now, {
      amount: 5000,
      currency: 'usd',
      description: 'Zelle payment from JANE Q PUBLIC CTIabcdefghi',
      id: 'fctxn_late',
      status: 'posted',
      transactedAt: now.toISOString(),
    })
    expect(applied).toHaveLength(1)
    expect((await getReport(report.id)).status).toBe('settled')
    expect(bills.get('b1')).toMatchObject({ owing: 5000 })
  })

  it('never flags a check, whose number no deposit line carries', async () => {
    const report = await reportPayment({
      input: {
        amount: 7500,
        check: {
          accountLast4: '6789',
          number: '1234',
          routing: '021000021',
          writtenOn: new Date().toISOString().slice(0, 10),
        },
        doc: 'b1',
        method: 'check',
        target: 'test.bills',
      },
      req: await reqAs(member.id),
    })
    const now = new Date(Date.now() + 10 * DAY)
    await feedShows(now, later('fctxn_later_3', now))
    expect(
      await flagUnfoundReports({ now, payload, req: await reqAs(null) }),
    ).toEqual([])
    expect((await getReport(report.id)).notFoundAt ?? null).toBeNull()
  })
})

describe('the bank feed in the inbox', () => {
  const endpoint = (method: string, path: string) =>
    (payload.collections['incoming-payments'].config.endpoints || []).find(
      (candidate) => candidate.method === method && candidate.path === path,
    )!
  const getStatus = async (work: Promise<Response> | Response) => {
    try {
      const response = await work
      return response.status
    } catch (error) {
      return (error as { status?: number }).status
    }
  }

  it('is shown to those who work the inbox, and linked only by whoever says where money goes', async () => {
    expect(
      await getStatus(
        endpoint('get', '/bank-feed').handler(await reqAs(member.id)),
      ),
    ).toBe(403)
    expect(
      await getStatus(
        endpoint('post', '/bank-feed/link').handler(await reqAs(null)),
      ),
    ).toBe(401)
    const queued = await endpoint('post', '/bank-feed/read').handler(
      await reqAs(admin.id),
    )
    expect(await queued.json()).toEqual({ queued: true })
    const { docs } = await payload.find({
      collection: 'payload-jobs',
      overrideAccess: true,
      where: { taskSlug: { equals: IMPORT_BANK_FEED_TASK } },
    })
    expect(docs.length).toBeGreaterThan(0)
  })
})
