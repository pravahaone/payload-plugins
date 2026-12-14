/*
 * The store module's documents where the site has generated no types: the
 * fallbacks `ResolveDocument` and `ResolveGlobal` (`./types.ts`)
 * stand in with. They are the
 * module's own shape (what `pnpm generate:types` writes for the dev
 * config), with ids widened to `number | string`, since a site chooses its
 * id type, the auth collection reduced to what the module reads of it, the
 * payment module's documents its own types, and a location and an upload
 * the few fields read of one. A field the module's own code reads
 * that is missing here fails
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
  active?: boolean | null
  address?: { country?: string | null; state?: string | null } | null
  name: string
  offersPickup?: boolean | null
  slug?: string | null
}

export type OrderStatusUntyped =
  | ('processing' | 'completed' | 'cancelled' | 'refunded')
  | null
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
        city?: string | null
        state?: string | null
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
  stripeCustomerId?: string | null
  cart?: {
    docs?: (number | string | CartUntyped)[]
    hasNextPage?: boolean
    totalDocs?: number
  }
}
export interface ProductUntyped {
  id: number | string
  title: string
  slug: string
  sku?: string | null
  description?: RichText | null
  images?:
    | {
        media: number | string | Media
        isPrimary?: boolean | null
        id?: string | null
      }[]
    | null
  categories?: (number | string | CategoryUntyped)[] | null
  collections?: (number | string | ProductCollectionUntyped)[] | null
  identifiers?:
    | {
        type: 'isbn' | 'upc' | 'ean' | 'asin' | 'gtin' | 'mpn' | 'other'
        label?: string | null
        value: string
        id?: string | null
      }[]
    | null
  scanCode?: string | null
  scanCodeFormat?: ('qr' | 'code128' | 'ean13' | 'upc-a') | null
  weight: number
  taxClass?: string | null
  isBundle?: boolean | null
  bundleItems?:
    | {
        product: number | string | ProductUntyped
        quantity: number
        id?: string | null
      }[]
    | null
  trackStock?: boolean | null
  inventoryByLocation?:
    | {
        location: number | string | Location
        quantity: number
        id?: string | null
      }[]
    | null
  enableVariants?: boolean | null
  variantTypes?: (number | string | VariantTypeUntyped)[] | null
  variants?: {
    docs?: (number | string | VariantUntyped)[]
    hasNextPage?: boolean
    totalDocs?: number
  }
  priceInUSDEnabled?: boolean | null
  priceInUSD?: number | null
  compareAtPrice?: number | null
  meta?: {
    title?: string | null
    image?: (number | string | null) | Media
    description?: string | null
  }
  updatedAt: string
  createdAt: string
  deletedAt?: string | null
  _status?: ('draft' | 'published') | null
}
export interface VariantUntyped {
  id: number | string
  title?: string | null
  product: number | string | ProductUntyped
  options: (number | string | VariantOptionUntyped)[]
  priceInUSDEnabled?: boolean | null
  priceInUSD?: number | null
  sku?: string | null
  compareAtPrice?: number | null
  description?: string | null
  images?:
    | {
        media: number | string | Media
        isPrimary?: boolean | null
        id?: string | null
      }[]
    | null
  identifiers?:
    | {
        type: 'isbn' | 'upc' | 'ean' | 'asin' | 'gtin' | 'mpn' | 'other'
        label?: string | null
        value: string
        id?: string | null
      }[]
    | null
  scanCode?: string | null
  scanCodeFormat?: ('qr' | 'code128' | 'ean13' | 'upc-a') | null
  weight?: number | null
  trackStock?: boolean | null
  inventoryByLocation?:
    | {
        location: number | string | Location
        quantity: number
        id?: string | null
      }[]
    | null
  updatedAt: string
  createdAt: string
  deletedAt?: string | null
  _status?: ('draft' | 'published') | null
}
export interface VariantTypeUntyped {
  id: number | string
  label: string
  name: string
  options?: {
    docs?: (number | string | VariantOptionUntyped)[]
    hasNextPage?: boolean
    totalDocs?: number
  }
  updatedAt: string
  createdAt: string
  deletedAt?: string | null
}
export interface VariantOptionUntyped {
  id: number | string
  _variantOptions_options_order?: string | null
  variantType: number | string | VariantTypeUntyped
  label: string
  value: string
  updatedAt: string
  createdAt: string
  deletedAt?: string | null
}
export interface CategoryUntyped {
  id: number | string
  parent?: (number | string | null) | CategoryUntyped
  title: string
  slug: string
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
  _h_slugPath?: string | null
  _h_titlePath?: string | null
}
export interface ProductCollectionUntyped {
  id: number | string
  title: string
  description?: string | null
  image?: (number | string | null) | Media
  slug: string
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
export interface CartUntyped {
  id: number | string
  items?:
    | {
        product?: (number | string | null) | ProductUntyped
        variant?: (number | string | null) | VariantUntyped
        quantity: number
        id?: string | null
      }[]
    | null
  secret?: string | null
  customer?: (number | string | null) | UserUntyped
  purchasedAt?: string | null
  status?: ('active' | 'purchased' | 'abandoned') | null
  subtotal?: number | null
  currency?: 'USD' | null
  updatedAt: string
  createdAt: string
}
export interface OrderUntyped {
  id: number | string
  items?:
    | {
        product?: (number | string | null) | ProductUntyped
        variant?: (number | string | null) | VariantUntyped
        quantity: number
        id?: string | null
      }[]
    | null
  customer?: (number | string | null) | UserUntyped
  customerEmail: string
  customerName?: string | null
  preferredLocale?: string | null
  deviceTimezone?: string | null
  transactions?: (number | string | TransactionUntyped)[] | null
  status?: OrderStatusUntyped
  amount?: number | null
  currency?: 'USD' | null
  shippingAddress?: {
    title?: string | null
    firstName?: string | null
    lastName?: string | null
    company?: string | null
    addressLine1?: string | null
    addressLine2?: string | null
    city?: string | null
    state?: string | null
    postalCode?: string | null
    country?: string | null
    phone?: string | null
  }
  termsAcceptedVersion?: string | null
  termsAcceptedVersionId?: string | null
  termsAcceptedAt?: string | null
  lines?: {
    subtotal?: number | null
    total?: number | null
    discounts?:
      | {
          kind: 'volume' | 'coupon'
          label: string
          amount: number
          percent?: number | null
          coupon?: (number | string | null) | CouponUntyped
          id?: string | null
        }[]
      | null
    tax?: {
      rate?: number | null
      amount?: number | null
      included?: boolean | null
    }
    shipping?: {
      label?: string | null
      amount?: number | null
      weight?: number | null
    }
  }
  payment?: {
    status?:
      | (
          | 'due'
          | 'authorized'
          | 'paid'
          | 'partiallyRefunded'
          | 'failed'
          | 'released'
          | 'refunded'
        )
      | null
    method?: string | null
    cardBrand?: string | null
    cardLast4?: string | null
    refundedAmount?: number | null
    processorMethod?: string | null
    authorizedAt?: string | null
    captureBy?: string | null
    paidAt?: string | null
    payAgainBy?: string | null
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
    report?: (number | string | null) | PaymentReport
  }
  fulfillmentMethod: 'ship' | 'pickup'
  pickupLocation?: (number | string | null) | Location
  contactPhone?: string | null
  note?: string | null
  fulfillment: {
    status: 'pending' | 'ready' | 'shipped' | 'collected'
    trackingReference?: string | null
    fulfilledAt?: string | null
  }
  stock?: {
    taken?:
      | {
          product: number | string | ProductUntyped
          variant?: (number | string | null) | VariantUntyped
          location: number | string | Location
          quantity: number
          id?: string | null
        }[]
      | null
    returnedAt?: string | null
  }
  updatedAt: string
  createdAt: string
}
export interface TransactionUntyped {
  id: number | string
  items?:
    | {
        product?: (number | string | null) | ProductUntyped
        variant?: (number | string | null) | VariantUntyped
        quantity: number
        id?: string | null
      }[]
    | null
  paymentMethod?: ('stripe' | 'pickup') | null
  stripe?: {
    customerID?: string | null
    paymentIntentID?: string | null
    checkoutSessionID?: string | null
  }
  pickup?: {
    agreedAt?: string | null
  }
  status:
    | 'pending'
    | 'processing'
    | 'succeeded'
    | 'failed'
    | 'cancelled'
    | 'expired'
    | 'refunded'
  customer?: (number | string | null) | UserUntyped
  customerEmail?: string | null
  customerName?: string | null
  preferredLocale?: string | null
  deviceTimezone?: string | null
  order?: (number | string | null) | OrderUntyped
  cart?: (number | string | null) | CartUntyped
  amount?: number | null
  currency?: 'USD' | null
  shippingAddress?: {
    title?: string | null
    firstName?: string | null
    lastName?: string | null
    company?: string | null
    addressLine1?: string | null
    addressLine2?: string | null
    city?: string | null
    state?: string | null
    postalCode?: string | null
    country?: string | null
    phone?: string | null
  }
  termsAcceptedVersion?: string | null
  termsAcceptedVersionId?: string | null
  termsAcceptedAt?: string | null
  lines?: {
    subtotal?: number | null
    total?: number | null
    discounts?:
      | {
          kind: 'volume' | 'coupon'
          label: string
          amount: number
          percent?: number | null
          coupon?: (number | string | null) | CouponUntyped
          id?: string | null
        }[]
      | null
    tax?: {
      rate?: number | null
      amount?: number | null
      included?: boolean | null
    }
    shipping?: {
      label?: string | null
      amount?: number | null
      weight?: number | null
    }
  }
  fulfillmentMethod: 'ship' | 'pickup'
  pickupLocation?: (number | string | null) | Location
  contactPhone?: string | null
  note?: string | null
  updatedAt: string
  createdAt: string
}
export interface CouponUntyped {
  id: number | string
  code: string
  active?: boolean | null
  kind: 'percent' | 'fixed'
  value: number
  maxRedemptions?: number | null
  redemptions?: number | null
  validFrom?: string | null
  validUntil?: string | null
  customer?: (number | string | null) | UserUntyped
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
export interface StoreSettingUntyped {
  id: number | string
  volumeTiers?:
    | {
        threshold: number
        percent: number
        id?: string | null
      }[]
    | null
  shippingRates?:
    | {
        label: string
        countries?:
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
            )[]
          | null
        freeAbove?: number | null
        bands: {
          upTo: number
          amount: number
          id?: string | null
        }[]
        id?: string | null
      }[]
    | null
  pricesIncludeTax?: boolean | null
  taxRates?:
    | {
        country:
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
        region?: string | null
        taxClass?: string | null
        percent: number
        id?: string | null
      }[]
    | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedAt?: string | null
  createdAt?: string | null
}
