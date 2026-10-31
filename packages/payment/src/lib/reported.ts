import { REPORT_METHODS, type ReportMethod } from '../api/reports'

/** Returns whether a value is a method a member may report a payment by. */
export const isReportMethod = (value: unknown): value is ReportMethod =>
  REPORT_METHODS.some((method) => method === value)

const bare = (value: string): string => value.replace(/[\s-]+/g, '')

/**
 * Returns a Zelle transaction number as typed with spaces and dashes
 * removed, or `null` where it cannot be one. Banks print it in more than one
 * form, so only its length and alphabet are checked: a number that matches
 * nothing proves nothing.
 */
export const zelleNumberOf = (typed: unknown): null | string => {
  if (typeof typed !== 'string') return null
  const number = bare(typed)
  return /^[A-Za-z0-9]{8,24}$/.test(number) ? number : null
}

/**
 * What a reference is matched by, the member's and the bank's alike: case
 * folded, since a statement title-cases what the sender's bank capitalized.
 * A Zelle from another bank reaches the statement as that bank's
 * three-character code and nine more; some banks show their sender all
 * twelve and others only the nine, so twelve letters and digits are matched
 * by their last nine. Digits alone match whole.
 */
export const referenceKeyOf = (
  reference: null | string | undefined,
): null | string => {
  const number = bare(reference ?? '').toLowerCase()
  if (!number) return null
  return /^[a-z0-9]{12}$/.test(number) && /[a-z]/.test(number)
    ? number.slice(3)
    : number
}

/** Whether a value is a US routing number: nine digits, a Federal Reserve prefix, the ABA check digit. */
export const isRoutingNumber = (value: string): boolean => {
  if (!/^\d{9}$/.test(value)) return false
  const prefix = Number(value.slice(0, 2))
  const assigned =
    prefix <= 12 ||
    (prefix >= 21 && prefix <= 32) ||
    (prefix >= 61 && prefix <= 72) ||
    prefix === 80
  if (!assigned || /^0+$/.test(value)) return false
  const d = [...value].map(Number)
  const sum =
    3 * (d[0]! + d[3]! + d[6]!) +
    7 * (d[1]! + d[4]! + d[7]!) +
    (d[2]! + d[5]! + d[8]!)
  return sum % 10 === 0
}

/** A check as its writer describes it, never with the whole account number. */
export type CheckDetails = {
  /** The last four digits of the account the check is drawn on. */
  accountLast4: string
  bank?: null | string
  /** The check's number, as printed. */
  number: string
  routing: string
  /** The date written on the check, `YYYY-MM-DD`. */
  writtenOn: string
}

/** Which part of a check a member typed that cannot be right. */
export type CheckProblem = 'accountLast4' | 'number' | 'routing' | 'writtenOn'

const DAY = 24 * 60 * 60 * 1000

/**
 * Returns a check's details tidied (spaces removed, the number without
 * leading zeros), or the first part that cannot be right; a date may be a
 * year back or six months ahead, since a post-dated check is a check.
 */
export const checkDetailsOf = (
  typed: Partial<Record<keyof CheckDetails, unknown>>,
  now = Date.now(),
): { check: CheckDetails } | { problem: CheckProblem } => {
  const text = (value: unknown) =>
    typeof value === 'string' ? bare(value) : ''
  const routing = text(typed.routing)
  if (!isRoutingNumber(routing)) return { problem: 'routing' }
  const accountLast4 = text(typed.accountLast4)
  if (!/^\d{4}$/.test(accountLast4)) return { problem: 'accountLast4' }
  const number = text(typed.number).replace(/^0+(?=\d)/, '')
  if (!/^\d{1,10}$/.test(number) || /^0+$/.test(number)) {
    return { problem: 'number' }
  }
  const writtenOn = typeof typed.writtenOn === 'string' ? typed.writtenOn : ''
  const at = /^\d{4}-\d{2}-\d{2}$/.test(writtenOn)
    ? Date.parse(`${writtenOn}T12:00:00Z`)
    : Number.NaN
  if (Number.isNaN(at) || at < now - 400 * DAY || at > now + 190 * DAY) {
    return { problem: 'writtenOn' }
  }
  const bank =
    typeof typed.bank === 'string' && typed.bank.trim()
      ? typed.bank.trim().slice(0, 80)
      : null
  return { check: { accountLast4, bank, number, routing, writtenOn } }
}

/**
 * Returns the key a check is matched by: its routing number, the account's
 * last four digits and its number, nothing that could draw on the account.
 */
export const checkKeyOf = ({
  accountLast4,
  number,
  routing,
}: Pick<CheckDetails, 'accountLast4' | 'number' | 'routing'>): string =>
  `check:${routing}:${accountLast4}:${number}`
