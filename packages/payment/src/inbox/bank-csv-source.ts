// server-strings: staff — the export is imported by those who work the payments inbox
import { CsvError } from 'csv-parse/sync'

import { APIError, type Payload, type PayloadRequest } from 'payload'

import {
  readBankCsv,
  type BankCsvReading,
  type BankProfile,
} from '../lib/bank-csv'
import { recordIncomingPayments } from './inbox'

/**
 * Returns a bank profile's source key: the inbox keys a payment by its
 * source and the export row's own key.
 */
const bankSourceKey = (profile: Pick<BankProfile, 'key'>): string =>
  `bank:${profile.key}`

/**
 * The 400 that refuses an export that is not CSV, so the import command can
 * tell it from any other refusal. Its name is set as Payload's errors set
 * theirs, since a minifier may rename the class.
 */
export class UnreadableExportError extends APIError {
  constructor(message: string) {
    super(message, 400)
    this.name = 'UnreadableExportError'
  }
}

/**
 * Returns the export read by the profile. A text that is not CSV is the
 * sender's to fix, so it is refused with a 400 that names the line to look
 * at, from the endpoint and the command alike, before anything is recorded.
 */
const readExport = (csv: string, profile: BankProfile): BankCsvReading => {
  try {
    return readBankCsv(csv, profile)
  } catch (error) {
    if (!(error instanceof CsvError)) throw error
    const line = Number(error.lines)
    throw new UnreadableExportError(
      error.code === 'CSV_QUOTE_NOT_CLOSED'
        ? `Line ${line} of the export opens a quote that never closes, so nothing was imported. Close or remove that quote and import the file again.`
        : `Line ${line} of the export cannot be read as CSV, so nothing was imported.`,
    )
  }
}

/**
 * Reads a bank's activity export into the payments inbox: the profile picks
 * the rows that are payments and says what each yields, and the inbox
 * records the ones it has not seen. The export's other rows are counted so
 * the person importing sees they were passed over, not lost. The export is
 * the bank's own record of the money, so a row carrying the number a member
 * reported settles their report by itself (`applied`).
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
  const { rows, unrecognized, unreadable } = readExport(csv, profile)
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
