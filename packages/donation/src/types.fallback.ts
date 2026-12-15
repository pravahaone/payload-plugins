/*
 * The donation module's documents where the site has generated no types:
 * the fallbacks `ResolveDocument` (`./types.ts`) stands in with. They are the module's own
 * shape (what `pnpm generate:types` writes for the dev config), with ids
 * widened to `number | string`, since a site chooses its id type, the auth
 * collection reduced to what the module reads of it, and a location and a
 * legal entity the few fields read of one. A field the module's own code
 * reads that is missing here fails `check:types:untyped`, so this file is
 * kept to what is read; a field nothing reads may stay. Derived by
 * `tools/scripts/fallback-types.mjs` from
 * `scripts/fallback-types.config.mjs`, never edited by hand;
 * `check:types:fallback` says when it is stale.
 *
 * Types only: nothing here runs, and nothing here imports a file that does.
 */
/** A location of the location module, an optional peer, as far as this module reads one. */
export interface Location {
  id: number | string
  legalEntity?: (number | string | null) | LegalEntity
  main?: boolean | null
  name: string
  slug?: string | null
  timezone?: string | null
}

/** A legal entity of the location module, as far as a receipt and a letter read one. */
export interface LegalEntity {
  id: number | string
  acknowledgment?: string | null
  legalName: string
  mailingAddress?: {
    country?: string | null
    extendedAddress?: string | null
    locality?: string | null
    postalCode?: string | null
    region?: string | null
    streetAddress?: string | null
  }
  religiousBenefitsOnly?: boolean | null
  signatoryName?: string | null
  signatoryTitle?: string | null
  signature?: string | null
  taxId?: string | null
  taxStatement?: string | null
  taxStatus?: ('us-501c3' | 'other') | null
}

export interface UserUntyped {
  id: number | string
  name?: string | null
  publicId?: string | null
  stripeCustomerId?: string | null
  email: string
}
export interface DonationUntyped {
  id: number | string
  publicId?: string | null
  donor?: (number | string | null) | UserUntyped
  email: string
  name?: string | null
  preferredLocale?: string | null
  location: number | string | Location
  receiptedBy?:
    | ('organization' | 'giving-platform' | 'donor-advised-fund')
    | null
  receiptedByName?: string | null
  receiptingEntity?: (number | string | null) | LegalEntity
  amount: number
  coveredFee?: number | null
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
  status: 'completed' | 'refunded' | 'disputed' | 'failed'
  refundedAmount?: number | null
  donatedAt: string
  timezone?: string | null
  externalReference?: string | null
  processorReference?: string | null
  processorMethod?: string | null
  givenWith?: string | null
  givenWithValue?: number | null
  note?: string | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  receiptSent?: boolean | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedAt: string
  createdAt: string
}
export interface RecurringDonationUntyped {
  id: number | string
  donor?: (number | string | null) | UserUntyped
  email: string
  name?: string | null
  preferredLocale?: string | null
  location: number | string | Location
  processor: 'stripe'
  processorReference?: string | null
  amount: number
  coveredFee?: number | null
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
  interval: 'month' | 'year'
  status:
    | 'active'
    | 'trialing'
    | 'past_due'
    | 'unpaid'
    | 'canceled'
    | 'incomplete'
    | 'incomplete_expired'
    | 'paused'
  startedAt: string
  timezone?: string | null
  canceledAt?: string | null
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
