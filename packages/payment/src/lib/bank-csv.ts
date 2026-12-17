import { CsvError, parse as parseCsvText, type Options } from 'csv-parse/sync'
import { isValid, parse } from 'date-fns'

import { parseAmount, getMinorUnits } from './format-amount'
import type { PaymentMethod } from './payment-methods'

/**
 * How one bank's activity export is read, as data rather than code: where
 * the columns are, how a date is written, which rows are money coming in,
 * and for each method which rows are its and what the description yields.
 * An app with another bank passes its own.
 */
export type BankProfile = {
  /** Columns by position from zero: a header may have fewer cells than rows. */
  columns: {
    /** Signed, in the currency's main unit, such as `150.00` or `-12.50`. */
    amount: number
    description: number
    /** The column that says credit or debit, where the export has one. */
    direction?: number
    postingDate: number
    /** The bank's own kind of transaction, where the export has one. */
    type?: number
  }
  /** The value of `columns.direction` on a row of money coming in. */
  creditValue?: string
  currency: string
  /** How `columns.postingDate` is written. */
  dateFormat: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD'
  /** Rows before the first transaction. */
  headerRows: number
  key: string
  label: string
  /** The first rule whose types and pattern a row matches names its method. */
  methods: readonly BankMethodRule[]
}

/** Which rows of an export are one payment method's, and what they say. */
type BankMethodRule = {
  method: PaymentMethod
  /**
   * Run against the description: a first group is the payer's name, a second
   * the reference. For display and matching only; the row's key ignores it.
   */
  pattern: RegExp
  /** Values of `columns.type`; any type when empty or absent. */
  types?: readonly string[]
}

/** One row of money coming in, as a profile read it. */
type BankRow = {
  /** In the smallest unit of `currency`. */
  amount: number
  currency: string
  description: string
  /**
   * What makes the row the same row when the export is downloaded again:
   * posting date, amount and the description with its whitespace
   * collapsed, and a count where one file holds the same three twice.
   * Never the parsed reference, which a row may not have.
   */
  key: string
  method: PaymentMethod
  payerName: null | string
  /** An ISO date, at noon UTC so no time zone moves it to another day. */
  postedAt: string
  /** The fields of the row as the export wrote them. */
  raw: string[]
  reference: null | string
}

/** What a profile made of an export: rows to record and rows passed over. */
export type BankCsvReading = {
  rows: BankRow[]
  /** Rows of money coming in that no method rule matched. */
  unrecognized: number
  /** Rows whose amount or posting date could not be read. */
  unreadable: number
}

const CSV_OPTIONS: Options = {
  bom: true,
  // A bank export may mix line endings.
  record_delimiter: ['\r\n', '\n', '\r'],
  relax_column_count: true,
  relax_quotes: true,
  skip_empty_lines: true,
  skip_records_with_empty_values: true,
}

/**
 * Returns the line, as an editor numbers it, that the row left open by a
 * quote that never closes starts on. `csv-parse` names the line it stopped
 * on, which is the text's last. Read again with `raw`, the error carries the
 * text of that row to the end, led by stray line breaks of any blank lines
 * before it; where that row starts in the text gives its line.
 */
const openRowLine = (text: string): null | number => {
  try {
    parseCsvText(text, { ...CSV_OPTIONS, raw: true })
  } catch (error) {
    const rest =
      error instanceof CsvError && typeof error.raw === 'string'
        ? error.raw.replace(/^[\r\n]+/, '')
        : null
    if (rest !== null && text.endsWith(rest)) {
      const before = text.slice(0, text.length - rest.length)
      return (before.match(/\r\n|\r|\n/g)?.length ?? 0) + 1
    }
  }
  return null
}

/**
 * Returns a CSV text as rows of fields, read by `csv-parse`: quoted fields
 * may hold commas, newlines and doubled quotes, a quote inside an unquoted
 * field is kept as written, and rows with no value are dropped. A quote
 * that opens a field and never closes throws `csv-parse`'s `CsvError`, its
 * `lines` the line the row with that quote starts on.
 */
export const parseCsv = (text: string): string[][] => {
  try {
    return parseCsvText(text, CSV_OPTIONS)
  } catch (error) {
    const line =
      error instanceof CsvError && error.code === 'CSV_QUOTE_NOT_CLOSED'
        ? openRowLine(text)
        : null
    if (line === null) throw error
    throw new CsvError(
      'CSV_QUOTE_NOT_CLOSED',
      `Quote Not Closed: the row on line ${line} opens a quote that never closes`,
      undefined,
      { lines: line },
    )
  }
}

const collapse = (value: string): string => value.replace(/\s+/g, ' ').trim()

/** Each profile's date order for `date-fns`; a day or month has 1–2 digits. */
const DATE_PATTERNS = {
  'DD/MM/YYYY': 'd/M/yyyy',
  'MM/DD/YYYY': 'M/d/yyyy',
  'YYYY-MM-DD': 'yyyy/M/d',
} as const satisfies Record<BankProfile['dateFormat'], string>

/**
 * Returns a posting date in the profile's order, `/` or `-` between its
 * parts, as noon UTC that day; `null` for a date that is not one or has no
 * four-digit year.
 */
const isoDate = (
  value: string,
  format: BankProfile['dateFormat'],
): null | string => {
  const date = parse(
    value.trim().replaceAll('-', '/'),
    DATE_PATTERNS[format],
    new Date(0),
  )
  return isValid(date) && date.getFullYear() >= 1000
    ? new Date(
        Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12),
      ).toISOString()
    : null
}

/**
 * Returns an amount written `150.00`, `1,250.5`, `-20` or `$75` in the
 * smallest unit of the currency (`getMinorUnits`); `null` where it does not
 * read. A comma only groups digits in threes, so an amount written with a
 * decimal comma (`12,50`) is unreadable rather than a hundred times its
 * value, as are a debit in brackets and a number in any other notation.
 */
const minorUnits = (value: string, currency: string): null | number => {
  const digits = Math.round(Math.log10(getMinorUnits(currency)))
  const fraction = digits ? `(?:\\.\\d{1,${digits}})?` : ''
  const plain = new RegExp(
    `^\\s*[+-]?\\s*\\p{Sc}?\\s*(?:\\d{1,3}(?:,\\d{3})+|\\d+)${fraction}\\s*$`,
    'u',
  )
  return plain.test(value)
    ? parseAmount(value.replace(/[\s+,\p{Sc}]/gu, ''), currency)
    : null
}

/**
 * Returns the payments a bank export holds, read by a profile: rows of money
 * coming in that one of the profile's method rules recognizes. Other credits
 * (card settlements, deposits) are counted as `unrecognized` and a row whose
 * amount or date does not read as `unreadable`; debits are skipped. None of
 * them is recorded.
 */
export const readBankCsv = (
  text: string,
  profile: BankProfile,
): BankCsvReading => {
  const { columns } = profile
  const seen = new Map<string, number>()
  const rows: BankRow[] = []
  let unrecognized = 0
  let unreadable = 0

  for (const raw of parseCsv(text).slice(profile.headerRows)) {
    const amount = minorUnits(raw[columns.amount] ?? '', profile.currency)
    const postedAt = isoDate(raw[columns.postingDate] ?? '', profile.dateFormat)
    if (amount === null || postedAt === null) {
      unreadable += 1
      continue
    }
    if (amount <= 0) continue
    if (
      columns.direction !== undefined &&
      profile.creditValue !== undefined &&
      (raw[columns.direction] ?? '').trim().toUpperCase() !==
        profile.creditValue.toUpperCase()
    ) {
      continue
    }

    const description = collapse(raw[columns.description] ?? '')
    const type =
      columns.type === undefined ? '' : (raw[columns.type] ?? '').trim()
    const matched = matchBankDescription(profile, description, type)
    if (!matched) {
      unrecognized += 1
      continue
    }

    const base = `${postedAt.slice(0, 10)}|${amount}|${description}`
    const count = (seen.get(base) ?? 0) + 1
    seen.set(base, count)
    rows.push({
      amount,
      currency: profile.currency,
      description,
      key: count === 1 ? base : `${base}|${count}`,
      postedAt,
      raw,
      ...matched,
    })
  }
  return { rows, unrecognized, unreadable }
}

/** What a profile's method rules make of one credit's description. */
type BankMatch = Pick<BankRow, 'method' | 'payerName' | 'reference'>

/**
 * Returns what the first of a profile's method rules that a credit's
 * description matches yields. `type` is the bank's own kind of the row
 * where the source has one; a source with none (a bank feed) is matched on
 * the description alone, so a rule's `types` do not apply to it.
 */
export const matchBankDescription = (
  profile: Pick<BankProfile, 'methods'>,
  description: string,
  type?: string,
): BankMatch | null => {
  const text = collapse(description)
  for (const rule of profile.methods) {
    if (type !== undefined && rule.types?.length && !rule.types.includes(type))
      continue
    const match = rule.pattern.exec(text)
    if (!match) continue
    return {
      method: rule.method,
      payerName: match[1] ? collapse(match[1]) : null,
      reference: match[2] ?? null,
    }
  }
  return null
}

/**
 * Returns a payer as a source knows them, in one spelling: what a confirmed
 * pairing is remembered by. A source that has something steadier than a name
 * (an account id, a recurring-payment id) passes it as the handle.
 */
export const buildPayerIdentity = (
  method: PaymentMethod,
  handle: null | string | undefined,
): null | string => {
  const spelled = collapse(handle ?? '').toLowerCase()
  return spelled ? `${method}:${spelled}` : null
}
