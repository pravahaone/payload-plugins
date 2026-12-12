import type { Payload, PayloadRequest } from 'payload'

import { readBankCsv, type BankProfile } from '../lib/bank-csv'
import { recordIncomingPayments } from './inbox'

/**
 * Returns a bank profile's source key: the inbox keys a payment by its
 * source and the export row's own key.
 */
const bankSourceKey = (profile: Pick<BankProfile, 'key'>): string =>
  `bank:${profile.key}`

/**
 * Read a bank's activity export into the inbox: the
 * profile picks the rows that are payments and says what each yields, and
 * the inbox records the ones it has not seen. The statement's other rows
 * are counted so the person importing sees they were passed over, not lost.
 * The statement is the bank's own record of the money, so a row carrying
 * the number a member reported settles their report by itself (`applied`).
 */
export const importBankCsv = async ({
  csv,
  payload,
  profile,
  req,
}: {
  csv: string
  payload: Payload
  profile: BankProfile
  req: PayloadRequest
}): Promise<{
  applied: (number | string)[]
  created: (number | string)[]
  duplicates: number
  unrecognized: number
  unreadable: number
}> => {
  const { rows, unrecognized, unreadable } = readBankCsv(csv, profile)
  const { applied, created, duplicates } = await recordIncomingPayments({
    payload,
    req,
    rows: rows.map((row) => ({
      amount: row.amount,
      currency: row.currency,
      key: row.key,
      memo: null,
      method: row.method,
      payer: { name: row.payerName },
      // The cells the profile names, by name: a balance or an account
      // number in the export's other columns is not kept.
      raw: {
        description: row.description,
        fields: Object.fromEntries(
          Object.entries(profile.columns).map(([name, column]) => [
            name,
            row.raw[column],
          ]),
        ),
      },
      receivedAt: row.postedAt,
      reference: row.reference,
    })),
    settlesReports: true,
    source: bankSourceKey(profile),
  })
  return { applied, created, duplicates, unrecognized, unreadable }
}
