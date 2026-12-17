import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import { EXAMPLE_BANK } from '../../dev/bank'
import config, { STAFF_DOMAIN } from '../../dev/payload.config'
import {
  importBankCsv,
  registerAllocationTargets,
  reportPayment,
  type AllocationTarget,
} from '../../src'

/**
 * At an event where 20 or more members report the same fee, a bank row is
 * still settled by the number of the older report it carries.
 */

const HEADER = 'Direction,Posted,Description,Amount,Type,Balance,Slip'
const zelleRow = (
  date: string,
  name: string,
  reference: string,
  amount: string,
) =>
  `CREDIT,${date},"Zelle payment from ${name} ${reference}",${amount},P2P_FROM_OTHER_BANK,100.00,,`
const exportDate = (days = 0) => {
  const at = new Date(Date.now() + days * 24 * 60 * 60 * 1000)
  return `${String(at.getUTCMonth() + 1).padStart(2, '0')}/${String(at.getUTCDate()).padStart(2, '0')}/${at.getUTCFullYear()}`
}

let payload: Payload
let admin: { id: string }
const stamp = Date.now().toString(36)

/** A stand-in record that owes: each member's fee for the camp. */
const bills = new Map<
  string,
  { member: string; owing: number; report?: unknown }
>()
const billsTarget: AllocationTarget = {
  key: 'test.bills',
  label: 'Bills',
  allowed: ({ user }) => Boolean(user) && String(user?.id) === admin.id,
  allocate: async ({ part }) => {
    bills.get(part.doc!)!.owing -= part.amount
    return { collection: 'bills', doc: part.doc!, entry: `entry-${part.doc}` }
  },
  reports: {
    mark: async ({ doc, report }) => {
      bills.get(doc)!.report = report
    },
    open: async ({ doc, member }) => {
      const bill = doc ? bills.get(doc) : undefined
      if (!bill || bill.member !== String(member)) return null
      return { currency: 'usd', label: `Bill ${doc}`, owing: bill.owing }
    },
    purpose: 'bookings',
  },
  reverse: async () => false,
  suggest: async () => [],
}

const createUser = async (email: string) =>
  (await payload.create({
    collection: 'users',
    data: { email, password: 'reports-password-1' },
    overrideAccess: true,
  })) as { id: string }

const reqAs = async (id: string) =>
  createPayloadRequest({
    payload,
    user: (await payload.findByID({
      collection: 'users',
      id,
      overrideAccess: true,
    })) as never,
  })

beforeAll(async () => {
  payload = await getPayload({ config })
  registerAllocationTargets(payload.config as never, [billsTarget])
  admin = await createUser(`inbox-admin-${stamp}${STAFF_DOMAIN}`)
})

afterAll(async () => {
  await payload.db.destroy?.()
})

/** Jane reports first; then `others` members report the same amount; then her row arrives. */
const run = async (tag: string, others: number, amount: number) => {
  const jane = await createUser(`inbox-jane-${tag}-${stamp}@example.org`)
  bills.set(`jane-${tag}`, { member: String(jane.id), owing: amount })
  const reported = await reportPayment({
    input: {
      amount,
      doc: `jane-${tag}`,
      method: 'zelle',
      reference: `CTI${tag}abcdefgh`,
      target: 'test.bills',
    },
    req: await reqAs(jane.id),
  })
  for (let index = 0; index < others; index++) {
    const other = await createUser(
      `inbox-member-${tag}-${index}-${stamp}@example.org`,
    )
    bills.set(`m-${tag}-${index}`, { member: String(other.id), owing: amount })
    await reportPayment({
      input: {
        amount,
        doc: `m-${tag}-${index}`,
        method: 'zelle',
        reference: `CTIzz${tag}${String(index).padStart(6, '0')}`,
        target: 'test.bills',
      },
      req: await reqAs(other.id),
    })
  }
  const { created } = await importBankCsv({
    csv: [
      HEADER,
      zelleRow(
        exportDate(-1),
        'JANE Q PUBLIC',
        `Cti${tag}abcdefgh`,
        (amount / 100).toFixed(2),
      ),
    ].join('\n'),
    payload,
    profile: EXAMPLE_BANK,
    req: await reqAs(admin.id),
  })
  const row = (await payload.findByID({
    collection: 'incoming-payments',
    depth: 0,
    id: created[0]!,
    overrideAccess: true,
  })) as { allocatedRule?: string; status: string }
  const report = (await payload.findByID({
    collection: 'payment-reports',
    depth: 0,
    id: reported.id,
    overrideAccess: true,
  })) as { status: string }
  return {
    report: report.status,
    row: row.status,
    rule: row.allocatedRule ?? null,
  }
}

const SETTLED = {
  report: 'settled',
  row: 'allocated',
  rule: 'reported-reference',
}

describe('a bank row and many reports of its amount', () => {
  it('settles the row by the number of an older report behind 19 newer ones (control)', async () => {
    expect(await run('a', 19, 5000)).toEqual(SETTLED)
  })

  it('settles the row by the number of an older report behind 20 newer ones', async () => {
    expect(await run('b', 20, 6000)).toEqual(SETTLED)
  })
})
