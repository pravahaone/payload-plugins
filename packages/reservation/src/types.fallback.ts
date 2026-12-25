/*
 * The reservation module's documents where the site has generated no
 * types: the fallbacks `ResolveDocument` (`./types.ts`) stands
 * in with. They are the
 * module's own shape (what `pnpm generate:types` writes for the dev
 * config), with ids widened to `number | string`, since a site chooses its
 * id type, the auth collection reduced to what the module reads of it, the
 * payment module's documents its own types, and a location, an upload and a
 * legal document the few fields read of one. A
 * field the module's own code reads that is missing here fails
 * `check:types:untyped`, so this file is kept to what is read; a field
 * nothing reads may stay.
 * Derived by `tools/scripts/fallback-types.mjs` from
 * `scripts/fallback-types.config.mjs`, never edited by hand;
 * `check:types:fallback` says when it is stale.
 *
 * Types only: nothing here runs, and nothing here imports a file that does.
 */
import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'

import type { PaymentReport } from '@pravahaone/payload-payment/types'

/** A rich-text field's value, whatever nodes its editor allows. */
export type RichText = SerializedEditorState

/** A legal document of the content module, an optional peer, as far as a waiver reads one. */
export interface LegalDocument {
  id: number | string
  body: RichText
  slug: string
  title: string
  version: string
}

/** An upload of the site's, as Payload keeps one and this module reads it. */
export interface Media {
  id: number | string
  alt?: string | null
  url?: string | null
  updatedAt: string
  createdAt: string
}

/** A location of the location module, an optional peer, as far as this module reads one. */
export interface Location {
  id: number | string
  name: string
  slug?: string | null
  timezone?: string | null
}

export interface UserUntyped {
  id: number | string
  publicId?: string | null
  name?: string | null
  preferredLocale?: string | null
  email: string
  givenName?: string | null
  familyName?: string | null
  addresses?:
    | {
        label?: string | null
        streetAddress?: string | null
        extendedAddress?: string | null
        dependentLocality?: string | null
        locality?: string | null
        region?: string | null
        postalCode?: string | null
        country?: string | null
        isPrimary?: boolean | null
        appleMapsAuid?: string | null
        googleMapsPlaceId?: string | null
        openStreetMapId?: string | null
        latitude?: number | null
        longitude?: number | null
        addressValidationStatus?: string | null
        addressValidationCheckedAt?: string | null
        id?: string | null
      }[]
    | null
  phones?:
    | {
        label?: string | null
        number: string
        country?: string | null
        ext?: string | null
        nationalNumber?: string | null
        isPrimary?: boolean | null
        verified?: boolean | null
        verifiedAt?: string | null
        verificationRequestedAt?: string | null
        smsConsent?: {
          agreed?: boolean | null
          agreedAt?: string | null
          locale?: string | null
          words?: string | null
        }
        id?: string | null
      }[]
    | null
  stripeCustomerId?: string | null
}
export interface StayRoomUntyped {
  id: number | string
  name: string
  image?: (number | string | null) | Media
  description?: string | null
  services?: (number | string | StayTypeUntyped)[] | null
  active?: boolean | null
  quantity: number
  capacityMode?: ('per-reservation' | 'per-guest') | null
  timezone?: string | null
  resourceType?: ('staff' | 'equipment' | 'room') | null
  bookingLock?: string | null
  location: number | string | Location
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
export interface StayTypeUntyped {
  id: number | string
  name: string
  image?: (number | string | null) | Media
  description?: string | null
  duration: number
  durationType: 'fixed' | 'flexible' | 'full-day'
  price?: number | null
  bufferTimeBefore?: number | null
  bufferTimeAfter?: number | null
  resources?: {
    docs?: (number | string | StayRoomUntyped)[]
    hasNextPage?: boolean
    totalDocs?: number
  }
  requiredResources?: (number | string | StayRoomUntyped)[] | null
  allowGuestBooking?: ('inherit' | 'enabled' | 'disabled') | null
  active?: boolean | null
  pricing: {
    mode: 'free' | 'fixed' | 'sliding'
    currency?:
      | (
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
        )
      | null
    unit?:
      | (
          | 'per-person'
          | 'per-party'
          | 'per-person-per-night'
          | 'per-party-per-night'
        )
      | null
    amount?: number | null
    minimum?: number | null
    maximum?: number | null
    settlement?: ('now' | 'on-arrival') | null
    paymentReminderDays?: number | null
    invitesDonation?: boolean | null
  }
  nightValue?: number | null
  waiverRule?: ('ask' | 'none') | null
  waiver?: (number | string | null) | LegalDocument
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
export interface ReservationUntyped {
  id: number | string
  service: number | string | StayTypeUntyped
  resource: number | string | StayRoomUntyped
  customer?: (number | string | null) | UserUntyped
  guest?: {
    name?: string | null
    email?: string | null
    phone?: string | null
    honorific?: string | null
    address?: {
      streetAddress?: string | null
      extendedAddress?: string | null
      dependentLocality?: string | null
      locality?: string | null
      region?: string | null
      postalCode?: string | null
      country?:
        | (
            | 'AF'
            | 'AX'
            | 'AL'
            | 'DZ'
            | 'AS'
            | 'AD'
            | 'AO'
            | 'AI'
            | 'AQ'
            | 'AG'
            | 'AR'
            | 'AM'
            | 'AW'
            | 'AU'
            | 'AT'
            | 'AZ'
            | 'BS'
            | 'BH'
            | 'BD'
            | 'BB'
            | 'BY'
            | 'BE'
            | 'BZ'
            | 'BJ'
            | 'BM'
            | 'BT'
            | 'BO'
            | 'BA'
            | 'BW'
            | 'BV'
            | 'BR'
            | 'IO'
            | 'VG'
            | 'BN'
            | 'BG'
            | 'BF'
            | 'BI'
            | 'KH'
            | 'CM'
            | 'CA'
            | 'CV'
            | 'BQ'
            | 'KY'
            | 'CF'
            | 'TD'
            | 'CL'
            | 'CN'
            | 'CX'
            | 'CC'
            | 'CO'
            | 'KM'
            | 'CG'
            | 'CD'
            | 'CK'
            | 'CR'
            | 'CI'
            | 'HR'
            | 'CU'
            | 'CW'
            | 'CY'
            | 'CZ'
            | 'DK'
            | 'DJ'
            | 'DM'
            | 'DO'
            | 'EC'
            | 'EG'
            | 'SV'
            | 'GQ'
            | 'ER'
            | 'EE'
            | 'SZ'
            | 'ET'
            | 'FK'
            | 'FO'
            | 'FJ'
            | 'FI'
            | 'FR'
            | 'GF'
            | 'PF'
            | 'TF'
            | 'GA'
            | 'GM'
            | 'GE'
            | 'DE'
            | 'GH'
            | 'GI'
            | 'GR'
            | 'GL'
            | 'GD'
            | 'GP'
            | 'GU'
            | 'GT'
            | 'GG'
            | 'GN'
            | 'GW'
            | 'GY'
            | 'HT'
            | 'HM'
            | 'HN'
            | 'HK'
            | 'HU'
            | 'IS'
            | 'IN'
            | 'ID'
            | 'IR'
            | 'IQ'
            | 'IE'
            | 'IM'
            | 'IL'
            | 'IT'
            | 'JM'
            | 'JP'
            | 'JE'
            | 'JO'
            | 'KZ'
            | 'KE'
            | 'KI'
            | 'XK'
            | 'KW'
            | 'KG'
            | 'LA'
            | 'LV'
            | 'LB'
            | 'LS'
            | 'LR'
            | 'LY'
            | 'LI'
            | 'LT'
            | 'LU'
            | 'MO'
            | 'MG'
            | 'MW'
            | 'MY'
            | 'MV'
            | 'ML'
            | 'MT'
            | 'MH'
            | 'MQ'
            | 'MR'
            | 'MU'
            | 'YT'
            | 'MX'
            | 'FM'
            | 'MD'
            | 'MC'
            | 'MN'
            | 'ME'
            | 'MS'
            | 'MA'
            | 'MZ'
            | 'MM'
            | 'NA'
            | 'NR'
            | 'NP'
            | 'NL'
            | 'NC'
            | 'NZ'
            | 'NI'
            | 'NE'
            | 'NG'
            | 'NU'
            | 'NF'
            | 'KP'
            | 'MK'
            | 'MP'
            | 'NO'
            | 'OM'
            | 'PK'
            | 'PW'
            | 'PS'
            | 'PA'
            | 'PG'
            | 'PY'
            | 'PE'
            | 'PH'
            | 'PN'
            | 'PL'
            | 'PT'
            | 'PR'
            | 'QA'
            | 'RE'
            | 'RO'
            | 'RU'
            | 'RW'
            | 'WS'
            | 'SM'
            | 'ST'
            | 'SA'
            | 'SN'
            | 'RS'
            | 'SC'
            | 'SL'
            | 'SG'
            | 'SX'
            | 'SK'
            | 'SI'
            | 'SB'
            | 'SO'
            | 'ZA'
            | 'GS'
            | 'KR'
            | 'SS'
            | 'ES'
            | 'LK'
            | 'BL'
            | 'SH'
            | 'KN'
            | 'LC'
            | 'MF'
            | 'PM'
            | 'VC'
            | 'SD'
            | 'SR'
            | 'SJ'
            | 'SE'
            | 'CH'
            | 'SY'
            | 'TW'
            | 'TJ'
            | 'TZ'
            | 'TH'
            | 'TL'
            | 'TG'
            | 'TK'
            | 'TO'
            | 'TT'
            | 'TN'
            | 'TR'
            | 'TM'
            | 'TC'
            | 'TV'
            | 'UM'
            | 'VI'
            | 'UG'
            | 'UA'
            | 'AE'
            | 'GB'
            | 'US'
            | 'UY'
            | 'UZ'
            | 'VU'
            | 'VA'
            | 'VE'
            | 'VN'
            | 'WF'
            | 'EH'
            | 'YE'
            | 'ZM'
            | 'ZW'
          )
        | null
    }
    locale?: string | null
    notes?: string | null
  }
  startTime: string
  endTime?: string | null
  status?:
    | ('pending' | 'confirmed' | 'completed' | 'cancelled' | 'no-show')
    | null
  cancellationReason?: string | null
  guestCount?: number | null
  notes?: string | null
  items?:
    | {
        resource: number | string | StayRoomUntyped
        service?: (number | string | null) | StayTypeUntyped
        startTime?: string | null
        endTime?: string | null
        guestCount?: number | null
        id?: string | null
      }[]
    | null
  idempotencyKey?: string | null
  location?: (number | string | null) | Location
  bookedBy?: (number | string | null) | UserUntyped
  party?:
    | {
        name: string
        ageGroup: 'adult' | 'minor'
        gender?: ('female' | 'male' | 'other' | 'prefer-not-to-say') | null
        account?: (number | string | null) | UserUntyped
        id?: string | null
      }[]
    | null
  gender?: ('female' | 'male' | 'other' | 'prefer-not-to-say') | null
  purpose?:
    | (
        | 'personal-retreat'
        | 'family-visit'
        | 'volunteer-work'
        | 'event-attendance'
        | 'other'
      )
    | null
  purposeOther?: string | null
  reference?: string | null
  travelNotes?: string | null
  waiverAccepted?: boolean | null
  waiverAcceptedAt?: string | null
  waiverAcceptedBy?: (number | string | null) | UserUntyped
  coordinator?: (number | string | null) | UserUntyped
  payment?: {
    status?: ('none' | 'due' | 'processing' | 'reported' | 'paid') | null
    settlement?: ('now' | 'on-arrival') | null
    currency?:
      | (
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
        )
      | null
    amountAgreed?: number | null
    amountPaid?: number | null
    declaredMethod?:
      | ('cash' | 'check' | 'bank-transfer' | 'zelle' | 'paypal' | 'other')
      | null
    reminderSentAt?: string | null
    report?: (number | string | null) | PaymentReport
    donation?: number | null
    donationPaid?: boolean | null
    discountReason?: string | null
    entries?:
      | {
          amount: number
          method:
            | 'cash'
            | 'check'
            | 'card'
            | 'bank-transfer'
            | 'zelle'
            | 'paypal'
            | 'other'
          receivedAt?: string | null
          reference?: string | null
          note?: string | null
          source?: ('staff' | 'processor' | 'inbox') | null
          processorMethod?: string | null
          enteredBy?: (number | string | null) | UserUntyped
          id?: string | null
        }[]
      | null
    processor?: 'stripe' | null
    checkoutId?: string | null
    paymentId?: string | null
    processingPaymentId?: string | null
  }
  freeStay?: boolean | null
  checkedInAt?: string | null
  checkedInBy?: (number | string | null) | UserUntyped
  checkedOutAt?: string | null
  checkedOutBy?: (number | string | null) | UserUntyped
  waiverSnapshot?: (number | string | null) | WaiverSnapshotUntyped
  registration?: (number | string | null) | RegistrationUntyped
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
export interface EventUntyped {
  id: number | string
  title: string
  slug: string
  location?: (number | string | null) | Location
  venue?: string | null
  cancelled?: boolean | null
  allDay?: boolean | null
  startTime?: string | null
  endTime?: string | null
  registrationOpen?: boolean | null
  registrationOpensAt?: string | null
  registrationOpensAt_tz?: string
  registrationClosesAt?: string | null
  registrationClosesAt_tz?: string
  heroImage?: (number | string | null) | Media
  description?: RichText | null
  attendance: 'whole-event' | 'any-sessions' | 'one-session'
  sessions: {
    label?: string | null
    place?: string | null
    allDay?: boolean | null
    firstDay?: string | null
    lastDay?: string | null
    startTime: string
    startTime_tz: string
    endTime: string
    endTime_tz: string
    capacity?: number | null
    id?: string | null
  }[]
  selfServiceDeadlineHours?: number | null
  reminderHoursBefore?: number | null
  checkInStaff?: (number | string | UserUntyped)[] | null
  largestParty?: number | null
  party?: {
    askNames?: boolean | null
    countMinors?: boolean | null
  }
  checkInOpensMinutesBefore?: number | null
  waiverRule?: ('ask' | 'none') | null
  waiver?: (number | string | null) | LegalDocument
  askedWaiver?: (number | string | null) | LegalDocument
  links?:
    | {
        label: string
        url: string
        id?: string | null
      }[]
    | null
  lodging: {
    offer: 'none' | 'optional' | 'required'
    stayTypes?: (number | string | StayTypeUntyped)[] | null
    nights?: ('fixed' | 'extendable') | null
    lastNight?: ('after' | 'before') | null
    pricing: {
      mode: 'inherit' | 'free' | 'fixed' | 'sliding'
      currency?:
        | (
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
          )
        | null
      unit?:
        | (
            | 'per-person'
            | 'per-party'
            | 'per-person-per-night'
            | 'per-party-per-night'
          )
        | null
      amount?: number | null
      minimum?: number | null
      maximum?: number | null
      settlement?: ('now' | 'on-arrival') | null
      paymentReminderDays?: number | null
    }
  }
  pricing: {
    mode: 'free' | 'fixed' | 'sliding' | 'suggested'
    currency?:
      | (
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
        )
      | null
    unit?:
      | (
          | 'per-person'
          | 'per-party'
          | 'per-person-per-session'
          | 'per-party-per-session'
        )
      | null
    amount?: number | null
    minimum?: number | null
    maximum?: number | null
    settlement?: ('now' | 'on-arrival') | null
    paymentReminderDays?: number | null
    invitesDonation?: boolean | null
    requiresStaffConfirmation?: boolean | null
  }
  meta?: {
    title?: string | null
    image?: (number | string | null) | Media
    description?: string | null
  }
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
  _status?: ('draft' | 'published') | null
}
export interface RegistrationUntyped {
  id: number | string
  event: number | string | EventUntyped
  customer?: (number | string | null) | UserUntyped
  guest?: {
    name?: string | null
    email?: string | null
    phone?: string | null
    honorific?: string | null
    address?: {
      streetAddress?: string | null
      extendedAddress?: string | null
      dependentLocality?: string | null
      locality?: string | null
      region?: string | null
      postalCode?: string | null
      country?:
        | (
            | 'AF'
            | 'AX'
            | 'AL'
            | 'DZ'
            | 'AS'
            | 'AD'
            | 'AO'
            | 'AI'
            | 'AQ'
            | 'AG'
            | 'AR'
            | 'AM'
            | 'AW'
            | 'AU'
            | 'AT'
            | 'AZ'
            | 'BS'
            | 'BH'
            | 'BD'
            | 'BB'
            | 'BY'
            | 'BE'
            | 'BZ'
            | 'BJ'
            | 'BM'
            | 'BT'
            | 'BO'
            | 'BA'
            | 'BW'
            | 'BV'
            | 'BR'
            | 'IO'
            | 'VG'
            | 'BN'
            | 'BG'
            | 'BF'
            | 'BI'
            | 'KH'
            | 'CM'
            | 'CA'
            | 'CV'
            | 'BQ'
            | 'KY'
            | 'CF'
            | 'TD'
            | 'CL'
            | 'CN'
            | 'CX'
            | 'CC'
            | 'CO'
            | 'KM'
            | 'CG'
            | 'CD'
            | 'CK'
            | 'CR'
            | 'CI'
            | 'HR'
            | 'CU'
            | 'CW'
            | 'CY'
            | 'CZ'
            | 'DK'
            | 'DJ'
            | 'DM'
            | 'DO'
            | 'EC'
            | 'EG'
            | 'SV'
            | 'GQ'
            | 'ER'
            | 'EE'
            | 'SZ'
            | 'ET'
            | 'FK'
            | 'FO'
            | 'FJ'
            | 'FI'
            | 'FR'
            | 'GF'
            | 'PF'
            | 'TF'
            | 'GA'
            | 'GM'
            | 'GE'
            | 'DE'
            | 'GH'
            | 'GI'
            | 'GR'
            | 'GL'
            | 'GD'
            | 'GP'
            | 'GU'
            | 'GT'
            | 'GG'
            | 'GN'
            | 'GW'
            | 'GY'
            | 'HT'
            | 'HM'
            | 'HN'
            | 'HK'
            | 'HU'
            | 'IS'
            | 'IN'
            | 'ID'
            | 'IR'
            | 'IQ'
            | 'IE'
            | 'IM'
            | 'IL'
            | 'IT'
            | 'JM'
            | 'JP'
            | 'JE'
            | 'JO'
            | 'KZ'
            | 'KE'
            | 'KI'
            | 'XK'
            | 'KW'
            | 'KG'
            | 'LA'
            | 'LV'
            | 'LB'
            | 'LS'
            | 'LR'
            | 'LY'
            | 'LI'
            | 'LT'
            | 'LU'
            | 'MO'
            | 'MG'
            | 'MW'
            | 'MY'
            | 'MV'
            | 'ML'
            | 'MT'
            | 'MH'
            | 'MQ'
            | 'MR'
            | 'MU'
            | 'YT'
            | 'MX'
            | 'FM'
            | 'MD'
            | 'MC'
            | 'MN'
            | 'ME'
            | 'MS'
            | 'MA'
            | 'MZ'
            | 'MM'
            | 'NA'
            | 'NR'
            | 'NP'
            | 'NL'
            | 'NC'
            | 'NZ'
            | 'NI'
            | 'NE'
            | 'NG'
            | 'NU'
            | 'NF'
            | 'KP'
            | 'MK'
            | 'MP'
            | 'NO'
            | 'OM'
            | 'PK'
            | 'PW'
            | 'PS'
            | 'PA'
            | 'PG'
            | 'PY'
            | 'PE'
            | 'PH'
            | 'PN'
            | 'PL'
            | 'PT'
            | 'PR'
            | 'QA'
            | 'RE'
            | 'RO'
            | 'RU'
            | 'RW'
            | 'WS'
            | 'SM'
            | 'ST'
            | 'SA'
            | 'SN'
            | 'RS'
            | 'SC'
            | 'SL'
            | 'SG'
            | 'SX'
            | 'SK'
            | 'SI'
            | 'SB'
            | 'SO'
            | 'ZA'
            | 'GS'
            | 'KR'
            | 'SS'
            | 'ES'
            | 'LK'
            | 'BL'
            | 'SH'
            | 'KN'
            | 'LC'
            | 'MF'
            | 'PM'
            | 'VC'
            | 'SD'
            | 'SR'
            | 'SJ'
            | 'SE'
            | 'CH'
            | 'SY'
            | 'TW'
            | 'TJ'
            | 'TZ'
            | 'TH'
            | 'TL'
            | 'TG'
            | 'TK'
            | 'TO'
            | 'TT'
            | 'TN'
            | 'TR'
            | 'TM'
            | 'TC'
            | 'TV'
            | 'UM'
            | 'VI'
            | 'UG'
            | 'UA'
            | 'AE'
            | 'GB'
            | 'US'
            | 'UY'
            | 'UZ'
            | 'VU'
            | 'VA'
            | 'VE'
            | 'VN'
            | 'WF'
            | 'EH'
            | 'YE'
            | 'ZM'
            | 'ZW'
          )
        | null
    }
    locale?: string | null
    notes?: string | null
  }
  bookedBy?: (number | string | null) | UserUntyped
  publicId?: string | null
  checkInCode?: string | null
  ticketCode?: string | null
  status: 'pending' | 'confirmed' | 'waitlisted' | 'cancelled' | 'attended'
  sessions: {
    session: string
    label?: string | null
    firstDay?: string | null
    lastDay?: string | null
    startTime: string
    endTime: string
    id?: string | null
  }[]
  startTime?: string | null
  endTime?: string | null
  party?:
    | {
        name?: string | null
        ageGroup: 'adult' | 'minor'
        gender?: ('female' | 'male' | 'other' | 'prefer-not-to-say') | null
        account?: (number | string | null) | UserUntyped
        needsBed?: boolean | null
        id?: string | null
      }[]
    | null
  gender?: ('female' | 'male' | 'other' | 'prefer-not-to-say') | null
  guestCount?: number | null
  lodging?: {
    requested?: boolean | null
    checkIn?: string | null
    checkOut?: string | null
    chosenAmount?: number | null
  }
  reservation?: (number | string | null) | ReservationUntyped
  payment?: {
    status?: ('none' | 'due' | 'processing' | 'reported' | 'paid') | null
    settlement?: ('now' | 'on-arrival') | null
    currency?:
      | (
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
        )
      | null
    amountAgreed?: number | null
    amountPaid?: number | null
    declaredMethod?:
      | ('cash' | 'check' | 'bank-transfer' | 'zelle' | 'paypal' | 'other')
      | null
    reminderSentAt?: string | null
    report?: (number | string | null) | PaymentReport
    donation?: number | null
    donationPaid?: boolean | null
    discountReason?: string | null
    entries?:
      | {
          amount: number
          method:
            | 'cash'
            | 'check'
            | 'card'
            | 'bank-transfer'
            | 'zelle'
            | 'paypal'
            | 'other'
          receivedAt?: string | null
          reference?: string | null
          note?: string | null
          source?: ('staff' | 'processor' | 'inbox') | null
          processorMethod?: string | null
          enteredBy?: (number | string | null) | UserUntyped
          id?: string | null
        }[]
      | null
    processor?: 'stripe' | null
    checkoutId?: string | null
    paymentId?: string | null
    processingPaymentId?: string | null
  }
  waiver?: {
    accepted?: boolean | null
    acceptedAt?: string | null
    locale?: string | null
    acceptedBy?: (number | string | null) | UserUntyped
    hash?: string | null
    snapshot?: (number | string | null) | WaiverSnapshotUntyped
  }
  checkIns?:
    | {
        session: string
        partyMember?: string | null
        name: string
        at: string
        by?: (number | string | null) | UserUntyped
        id?: string | null
      }[]
    | null
  reminderSentAt?: string | null
  vouch?: {
    by?: (number | string | null) | UserUntyped
    at?: string | null
    reason?: string | null
  }
  overrideReason?: string | null
  override?: {
    by?: (number | string | null) | UserUntyped
    at?: string | null
    seats?:
      | {
          session?: string | null
          label?: string | null
          held?: number | null
          capacity?: number | null
          id?: string | null
        }[]
      | null
  }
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
export interface WaiverSnapshotUntyped {
  id: number | string
  event?: (number | string | null) | EventUntyped
  document?: (number | string | null) | LegalDocument
  version?: string | null
  effectiveDate?: string | null
  frozenAt: string
  hash: string
  content:
    | {
        [k: string]: unknown
      }
    | unknown[]
    | string
    | number
    | boolean
    | null
  updatedAt: string
  createdAt: string
}
