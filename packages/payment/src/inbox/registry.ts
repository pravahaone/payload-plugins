import type { Config, Payload, PayloadRequest, SanitizedConfig } from 'payload'

import { configOf } from '@pravahaone/shared/payload'

import type { ReportMethod, ReportStatus } from '../api/reports'
import type { PaymentMethod, PaymentPurpose } from '../lib/payment-methods'
import type { CheckDetails } from '../lib/reported'

/** A payment as the inbox holds it, as far as a target needs to read it. */
export type IncomingPaymentRow = {
  /** In the smallest unit of `currency`. */
  amount: number
  currency: string
  id: number | string
  /** Money in, or a refund the processor sent back out; none is money in. */
  kind?: 'payment' | 'refund' | null
  memo?: null | string
  method: PaymentMethod
  payer?: {
    email?: null | string
    identity?: null | string
    name?: null | string
  } | null
  receivedAt: string
  reference?: null | string
  source: string
  sourceKey: string
}

/**
 * One thing an incoming payment could be: `settle`
 * pays toward what a member owes, `create` makes a new record (a donation),
 * `attach` names an entry a person already typed in.
 */
export type AllocationCandidate = {
  /** What the target suggests this payment puts toward it, in the smallest unit. */
  amount: number
  /** The record, for `settle` and `attach`. */
  doc?: string
  /** The typed payment entry inside the record, for an `attach` to a ledger. */
  entry?: string
  kind: 'attach' | 'create' | 'settle'
  /** What a person reads to tell this candidate from the next. */
  label: string
  member?: number | string
  /** What is still owing on the record, for `settle`. */
  owing?: number
  /** The member's report this payment would settle, where one is open for it. */
  report?: string
  /** That the report's member asked for anything over what is owing to be a gift. */
  restIsGift?: boolean
  target: string
  /** Why it is offered: a reported number (`reference`), a report like it, the payer, or the amount. */
  why: 'amount' | 'member' | 'reference' | 'reported'
}

/** One part of a confirmed allocation, as a target receives it. */
export type AllocationPart = {
  amount: number
  doc?: string
  entry?: string
  kind: AllocationCandidate['kind']
  member?: number | string
  /** The member's report the part settles, as the candidate named it. */
  report?: string
}

/** What a target wrote, recorded on the inbox row. */
type AllocationResult = {
  collection: string
  doc: string
  entry?: string
}

type TargetArgs = {
  payload: Payload
  payment: IncomingPaymentRow
  req: PayloadRequest
}

/** A member's report of a payment, as a target reads it; `doc` is none for a gift. */
export type ReportedPayment = {
  amount: number
  check?: null | Partial<CheckDetails>
  createdAt?: string
  currency: string
  details?: null | Record<string, unknown>
  doc?: null | string
  id: number | string
  /** What it is for, as its target worded it. */
  label?: null | string
  member: { id: number | string } | number | string
  method: ReportMethod
  /** When the bank feed had shown no payment with its number in time; the report stays open. */
  notFoundAt?: null | string
  payerName?: null | string
  /** The Zelle transaction number, or the check's number. */
  reference?: null | string
  referenceKey?: null | string
  reportedAt?: null | string
  restIsGift?: boolean | null
  status: ReportStatus
  target: string
  updatedAt?: string
}

/**
 * A record a member reports a payment toward, as its target words it: what
 * it owes (null for a gift, whose amount the member says), and what the
 * target keeps with the report (`details`, where a gift is for).
 */
export type ReportableRecord = {
  currency: string
  details?: null | Record<string, unknown>
  label: string
  owing: null | number
}

/**
 * What a target lets its members report: a claim, never money; `allocate`
 * writes the money when the bank's row is matched or a person receives it.
 */
export type ReportHooks = {
  /** The record `member` reports toward, theirs and still taking payments, or null; a gift's `doc` is null. */
  open: (args: {
    details?: unknown
    doc: null | string
    member: number | string
    payload: Payload
    req: PayloadRequest
  }) => Promise<null | ReportableRecord>
  /** The record waits for the open report's money (`report`), or no longer (null). */
  mark?: (args: {
    doc: string
    payload: Payload
    report: null | number | string
    req: PayloadRequest
  }) => Promise<void>
  /** Whose ways to pay the report's form offers: the organization's instructions for this purpose. */
  purpose: PaymentPurpose
}

/**
 * What a plugin lets a payment be allocated to. `suggest` runs with the
 * payer's paired member, or none when only a fitting amount is offered;
 * `allocate` runs in the inbox's transaction, as the person confirming.
 */
export type AllocationTarget = {
  allocate: (
    args: TargetArgs & {
      part: AllocationPart
      report?: null | ReportedPayment
    },
  ) => Promise<AllocationResult>
  /** Whether the person may allocate to this target: a staff permission. */
  allowed: (req: Pick<PayloadRequest, 'payload' | 'user'>) => boolean
  key: string
  label: string
  /** What the target lets its members report, where it takes reports at all. */
  reports?: ReportHooks
  /**
   * Takes back an allocation's entry when the bank voided its money: the
   * record owes again, its member told where the target can (`told`).
   * False, or no hook, leaves the part for a person.
   */
  reverse?: (
    args: TargetArgs & {
      part: { amount: number; doc: string; entry: string }
    },
  ) => Promise<false | { told: boolean }>
  /** What a part not taken back leaves standing, such as a sent receipt. */
  standing?: (
    args: TargetArgs & {
      part: { amount: number; doc: string; entry?: null | string }
    },
  ) => Promise<null | string>
  suggest: (
    args: TargetArgs & {
      /**
       * Whether an incoming payment already stands behind a record, or an
       * entry inside it: such a one is never offered for `attach` again.
       */
      isAllocated: (
        collection: string,
        doc: number | string,
        entry?: null | string,
      ) => Promise<boolean>
      member: null | number | string
    },
  ) => Promise<AllocationCandidate[]>
}

/** What the inbox keeps on the config: who takes a payment. */
type InboxRegistry = {
  allocationTargets: AllocationTarget[]
}

const KEY = 'pravaha.payment.inbox'

/**
 * The inbox's registrations, on the config and never on a process global, created on the first registration so a module
 * registers in any order.
 */
const registryOf = (
  source: Config | Payload | SanitizedConfig,
): InboxRegistry => {
  const config = configOf(source)
  const existing = config.custom?.[KEY] as InboxRegistry | undefined
  if (existing) return existing
  const created: InboxRegistry = { allocationTargets: [] }
  config.custom = { ...config.custom, [KEY]: created }
  return created
}

/**
 * Declares what incoming payments a module can take; the inbox reads the
 * registry at request time, so modules register in any order.
 */
export const registerAllocationTargets = (
  config: Config,
  targets: readonly AllocationTarget[],
): Config => {
  registryOf(config).allocationTargets.push(...targets)
  return config
}

/** Every registered allocation target, in registration order. */
export const allocationTargetsOf = (
  source: Config | Payload | SanitizedConfig,
): readonly AllocationTarget[] => registryOf(source).allocationTargets
