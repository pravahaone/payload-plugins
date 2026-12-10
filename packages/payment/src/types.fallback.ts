/*
 * The payment module's documents where the site has generated no types:
 * the fallbacks `ResolveDocument`/`ResolveGlobal` (`./types.ts`)
 * stand in with. They are the
 * module's own shape (what `pnpm generate:types` writes for the dev
 * config), with ids widened to `number | string`, since a site chooses its
 * id type, the auth collection reduced to what the module reads of it, and
 * the upload collection an id alone. A field the module's own code reads
 * that is missing here fails `check:types:untyped`, so this file is kept
 * to what is read; a field nothing reads may stay. Derived by
 * `tools/scripts/fallback-types.mjs` from
 * `scripts/fallback-types.config.mjs`, never edited by hand;
 * `check:types:fallback` says when it is stale.
 *
 * Types only: nothing here runs, and nothing here imports a file that does.
 */
import type { JsonObject, TypeWithID } from 'payload'

/** A document of a collection the site brings, untyped. */
type UntypedDocument = JsonObject & TypeWithID

export interface UserUntyped {
  id: number | string
  name?: string | null
  stripeCustomerId?: string | null
  email: string
}
export interface IncomingPaymentUntyped {
  id: number | string
  kind: 'payment' | 'refund'
  status: 'unmatched' | 'suggested' | 'allocated' | 'ignored'
  amount: number
  fee?: number | null
  currency:
    | 'aed'
    | 'afn'
    | 'all'
    | 'amd'
    | 'ang'
    | 'aoa'
    | 'ars'
    | 'aud'
    | 'awg'
    | 'azn'
    | 'bam'
    | 'bbd'
    | 'bdt'
    | 'bgn'
    | 'bhd'
    | 'bif'
    | 'bmd'
    | 'bnd'
    | 'bob'
    | 'brl'
    | 'bsd'
    | 'btn'
    | 'bwp'
    | 'byn'
    | 'bzd'
    | 'cad'
    | 'cdf'
    | 'chf'
    | 'clp'
    | 'cny'
    | 'cop'
    | 'crc'
    | 'cuc'
    | 'cup'
    | 'cve'
    | 'czk'
    | 'djf'
    | 'dkk'
    | 'dop'
    | 'dzd'
    | 'egp'
    | 'ern'
    | 'etb'
    | 'eur'
    | 'fjd'
    | 'fkp'
    | 'gbp'
    | 'gel'
    | 'ghs'
    | 'gip'
    | 'gmd'
    | 'gnf'
    | 'gtq'
    | 'gyd'
    | 'hkd'
    | 'hnl'
    | 'hrk'
    | 'htg'
    | 'huf'
    | 'idr'
    | 'ils'
    | 'inr'
    | 'iqd'
    | 'irr'
    | 'isk'
    | 'jmd'
    | 'jod'
    | 'jpy'
    | 'kes'
    | 'kgs'
    | 'khr'
    | 'kmf'
    | 'kpw'
    | 'krw'
    | 'kwd'
    | 'kyd'
    | 'kzt'
    | 'lak'
    | 'lbp'
    | 'lkr'
    | 'lrd'
    | 'lsl'
    | 'lyd'
    | 'mad'
    | 'mdl'
    | 'mga'
    | 'mkd'
    | 'mmk'
    | 'mnt'
    | 'mop'
    | 'mru'
    | 'mur'
    | 'mvr'
    | 'mwk'
    | 'mxn'
    | 'myr'
    | 'mzn'
    | 'nad'
    | 'ngn'
    | 'nio'
    | 'nok'
    | 'npr'
    | 'nzd'
    | 'omr'
    | 'pab'
    | 'pen'
    | 'pgk'
    | 'php'
    | 'pkr'
    | 'pln'
    | 'pyg'
    | 'qar'
    | 'ron'
    | 'rsd'
    | 'rub'
    | 'rwf'
    | 'sar'
    | 'sbd'
    | 'scr'
    | 'sdg'
    | 'sek'
    | 'sgd'
    | 'shp'
    | 'sle'
    | 'sll'
    | 'sos'
    | 'srd'
    | 'ssp'
    | 'stn'
    | 'svc'
    | 'syp'
    | 'szl'
    | 'thb'
    | 'tjs'
    | 'tmt'
    | 'tnd'
    | 'top'
    | 'try'
    | 'ttd'
    | 'twd'
    | 'tzs'
    | 'uah'
    | 'ugx'
    | 'usd'
    | 'uyu'
    | 'uzs'
    | 'ves'
    | 'vnd'
    | 'vuv'
    | 'wst'
    | 'xaf'
    | 'xcd'
    | 'xcg'
    | 'xdr'
    | 'xof'
    | 'xpf'
    | 'xsu'
    | 'yer'
    | 'zar'
    | 'zmw'
    | 'zwg'
    | 'zwl'
  method:
    | 'cash'
    | 'check'
    | 'card'
    | 'bank-transfer'
    | 'zelle'
    | 'paypal'
    | 'other'
  receivedAt: string
  payerLabel?: string | null
  payer?: {
    name?: string | null
    email?: string | null
    identity?: string | null
  }
  reference?: string | null
  referenceKey?: string | null
  memo?: string | null
  reverses?:
    | {
        label: string
        amount: number
        collection: string
        doc: string
        id?: string | null
      }[]
    | null
  allocations?:
    | {
        target: string
        kind: 'settle' | 'create' | 'attach'
        amount: number
        collection: string
        doc: string
        entry?: string | null
        id?: string | null
      }[]
    | null
  allocatedBy?: (number | string | null) | UserUntyped
  allocatedAt?: string | null
  allocatedRule?: 'reported-reference' | null
  ignoredReason?: string | null
  source: string
  sourceKey: string
  raw?:
    | {
        [k: string]: unknown
      }
    | unknown[]
    | string
    | number
    | boolean
    | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedAt: string
  createdAt: string
}
export interface PayerPairingUntyped {
  id: number | string
  identity: string
  label: string
  method?:
    | (
        | 'cash'
        | 'check'
        | 'card'
        | 'bank-transfer'
        | 'zelle'
        | 'paypal'
        | 'other'
      )
    | null
  member?: (number | string | null) | UserUntyped
  intermediary?: boolean | null
  note?: string | null
  confirmedBy?: (number | string | null) | UserUntyped
  createdBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedAt: string
  createdAt: string
}
export interface PaymentReportUntyped {
  id: number | string
  status: 'open' | 'settled' | 'withdrawn' | 'closed'
  title?: string | null
  target: string
  doc?: string | null
  label?: string | null
  member: number | string | UserUntyped
  method: 'zelle' | 'check'
  amount: number
  currency:
    | 'aed'
    | 'afn'
    | 'all'
    | 'amd'
    | 'ang'
    | 'aoa'
    | 'ars'
    | 'aud'
    | 'awg'
    | 'azn'
    | 'bam'
    | 'bbd'
    | 'bdt'
    | 'bgn'
    | 'bhd'
    | 'bif'
    | 'bmd'
    | 'bnd'
    | 'bob'
    | 'brl'
    | 'bsd'
    | 'btn'
    | 'bwp'
    | 'byn'
    | 'bzd'
    | 'cad'
    | 'cdf'
    | 'chf'
    | 'clp'
    | 'cny'
    | 'cop'
    | 'crc'
    | 'cuc'
    | 'cup'
    | 'cve'
    | 'czk'
    | 'djf'
    | 'dkk'
    | 'dop'
    | 'dzd'
    | 'egp'
    | 'ern'
    | 'etb'
    | 'eur'
    | 'fjd'
    | 'fkp'
    | 'gbp'
    | 'gel'
    | 'ghs'
    | 'gip'
    | 'gmd'
    | 'gnf'
    | 'gtq'
    | 'gyd'
    | 'hkd'
    | 'hnl'
    | 'hrk'
    | 'htg'
    | 'huf'
    | 'idr'
    | 'ils'
    | 'inr'
    | 'iqd'
    | 'irr'
    | 'isk'
    | 'jmd'
    | 'jod'
    | 'jpy'
    | 'kes'
    | 'kgs'
    | 'khr'
    | 'kmf'
    | 'kpw'
    | 'krw'
    | 'kwd'
    | 'kyd'
    | 'kzt'
    | 'lak'
    | 'lbp'
    | 'lkr'
    | 'lrd'
    | 'lsl'
    | 'lyd'
    | 'mad'
    | 'mdl'
    | 'mga'
    | 'mkd'
    | 'mmk'
    | 'mnt'
    | 'mop'
    | 'mru'
    | 'mur'
    | 'mvr'
    | 'mwk'
    | 'mxn'
    | 'myr'
    | 'mzn'
    | 'nad'
    | 'ngn'
    | 'nio'
    | 'nok'
    | 'npr'
    | 'nzd'
    | 'omr'
    | 'pab'
    | 'pen'
    | 'pgk'
    | 'php'
    | 'pkr'
    | 'pln'
    | 'pyg'
    | 'qar'
    | 'ron'
    | 'rsd'
    | 'rub'
    | 'rwf'
    | 'sar'
    | 'sbd'
    | 'scr'
    | 'sdg'
    | 'sek'
    | 'sgd'
    | 'shp'
    | 'sle'
    | 'sll'
    | 'sos'
    | 'srd'
    | 'ssp'
    | 'stn'
    | 'svc'
    | 'syp'
    | 'szl'
    | 'thb'
    | 'tjs'
    | 'tmt'
    | 'tnd'
    | 'top'
    | 'try'
    | 'ttd'
    | 'twd'
    | 'tzs'
    | 'uah'
    | 'ugx'
    | 'usd'
    | 'uyu'
    | 'uzs'
    | 'ves'
    | 'vnd'
    | 'vuv'
    | 'wst'
    | 'xaf'
    | 'xcd'
    | 'xcg'
    | 'xdr'
    | 'xof'
    | 'xpf'
    | 'xsu'
    | 'yer'
    | 'zar'
    | 'zmw'
    | 'zwg'
    | 'zwl'
  reference?: string | null
  payerName?: string | null
  restIsGift?: boolean | null
  referenceKey?: string | null
  claimKey?: string | null
  check?: {
    number?: string | null
    routing?: string | null
    accountLast4?: string | null
    writtenOn?: string | null
    bank?: string | null
  }
  details?:
    | {
        [k: string]: unknown
      }
    | unknown[]
    | string
    | number
    | boolean
    | null
  incomingPayment?: (number | string | null) | IncomingPaymentUntyped
  entry?: string | null
  closedReason?: string | null
  reportedAt?: string | null
  notFoundAt?: string | null
  resolvedAt?: string | null
  resolvedBy?: (number | string | null) | UserUntyped
  resolvedRule?: string | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedAt: string
  createdAt: string
}
export interface PaymentInstructionUntyped {
  id: number | string
  methods?:
    | {
        method:
          | 'cash'
          | 'check'
          | 'bank-transfer'
          | 'zelle'
          | 'paypal'
          | 'other'
        offeredFor?: ('donations' | 'bookings' | 'orders')[] | null
        payee?: string | null
        mailTo?: string | null
        handle?: string | null
        recipientName?: string | null
        name?: string | null
        link?: string | null
        qr?: (number | string | null) | UntypedDocument
        bankDetails?: ('on-request' | 'published') | null
        contact?: string | null
        accountName?: string | null
        bankName?: string | null
        routingNumber?: string | null
        accountNumber?: string | null
        swift?: string | null
        where?: string | null
        note?: string | null
        id?: string | null
      }[]
    | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedAt?: string | null
  createdAt?: string | null
}
