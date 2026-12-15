import { addressRules } from '../../address-rules'
import { loadAddressFormat, subdivisionKey } from './format'
import { loadGoogleMapsScript } from './load-google-maps-script'

/*
 * Google Address Validation as one form-agnostic call, on Places' script and
 * key, with the Address Validation API enabled on the key's project. It never
 * gives a hard pass or fail: an unconfirmed address is offered beside the
 * suggestion for the person to choose.
 */

/** An address in `addressFields()`'s names, not Google's. */
export type AddressInput = {
  country: string
  // Sent as Google's `sublocality`.
  dependentLocality?: string
  city: string
  state: string
  streetAddress: string
  // Sent as the second of Google's `addressLines`.
  extendedAddress?: string
  postalCode: string
}

/**
 * What a check said: confirmed, a suggestion for the person to choose, or
 * unavailable. `unconfirmedComponentTypes` names the parts it could not
 * confirm, in Google's names where Google answered.
 */
export type AddressValidationResult =
  | { status: 'unavailable' }
  | { status: 'confirmed' }
  | {
      status: 'needs-confirmation'
      suggested: AddressInput
      unconfirmedComponentTypes: string[]
    }

/**
 * A check a site's form asks before it saves an address: `validateAddress`
 * on the site's Google options, or a site's own on another service. It
 * never rejects: a failure answers `'unavailable'`, and the form keeps what
 * the person entered.
 */
export type AddressCheck = (
  input: AddressInput,
) => Promise<AddressValidationResult>

type FetchAddressValidation = (options: {
  address: {
    addressLines: string[]
    administrativeArea?: string
    locality?: string
    postalCode?: string
    regionCode?: string
    sublocality?: string
  }
  uspsCASSEnabled?: boolean
}) => Promise<{
  address?: {
    postalAddress?: {
      addressLines?: string[]
      administrativeArea?: string
      locality?: string
      postalCode?: string
      regionCode?: string
      sublocality?: string
    }
    unconfirmedComponentTypes?: string[]
  }
  /** Present when the request asked for USPS CASS. */
  uspsData?: { dpvConfirmation?: string }
  verdict?: {
    addressComplete?: boolean
    hasUnconfirmedComponents?: boolean
  }
}>

const USPS_REGIONS = new Set(['PR', 'US'])

/** How an app asks Google. */
export type GoogleAddressOptions = {
  /** The app's browser key; without one, nothing is asked. */
  apiKey?: string
  /**
   * Whether a US or Puerto Rico address also goes to USPS's CASS check.
   * @default false
   */
  uspsCass?: boolean
}

/**
 * Returns what USPS's delivery-point answer says is wrong, as the component to
 * look at: `N` is undeliverable, `D` and `S` are the apartment or suite.
 */
const uspsProblem = (dpv: string | undefined): string | undefined =>
  dpv === 'N'
    ? 'delivery_point'
    : dpv === 'D' || dpv === 'S'
      ? 'subpremise'
      : undefined

/**
 * Validates an address against Google Address Validation, on the Places
 * script and key, with the Address Validation API enabled on the key's
 * project. There is no hard pass or fail: an unconfirmed address comes back
 * with a suggestion for the person to choose. Any failure, no key included,
 * resolves to `'unavailable'` and never rejects; a caller treats it as
 * `'confirmed'` and keeps what the person entered.
 */
export async function validateAddress(
  input: AddressInput,
  { apiKey, uspsCass = false }: GoogleAddressOptions,
): Promise<AddressValidationResult> {
  if (!apiKey || typeof window === 'undefined') {
    return { status: 'unavailable' }
  }

  try {
    await loadGoogleMapsScript(apiKey)
    const library = (await window.google!.maps.importLibrary(
      'addressValidation',
    )) as {
      AddressValidation: { fetchAddressValidation: FetchAddressValidation }
    }

    const region = (input.country || '').toUpperCase()
    const result = await library.AddressValidation.fetchAddressValidation({
      address: {
        addressLines: [input.streetAddress, input.extendedAddress].filter(
          (line): line is string => Boolean(line),
        ),
        // A listed subdivision is sent by its name, since Google does not
        // read every country's codes ("13" for Tokyo).
        administrativeArea:
          addressRules(input.country).subdivisions.find(
            ({ key }) => key === input.state,
          )?.name ||
          input.state ||
          undefined,
        locality: input.city || undefined,
        postalCode: input.postalCode || undefined,
        regionCode: input.country || undefined,
        sublocality: input.dependentLocality || undefined,
      },
      ...(uspsCass && USPS_REGIONS.has(region)
        ? { uspsCASSEnabled: true }
        : {}),
    })

    const { address, uspsData, verdict } = result
    const undeliverable = uspsProblem(uspsData?.dpvConfirmation)

    if (
      !undeliverable &&
      (!verdict ||
        (verdict.addressComplete && !verdict.hasUnconfirmedComponents))
    ) {
      return { status: 'confirmed' }
    }

    const postal = address?.postalAddress
    // Google reflows lines to the country's format: the first is the
    // street, any remainder the second line.
    const returnedLines = postal?.addressLines ?? []
    // The suggested state back as the form stores it: the code of the
    // subdivision Google named, where the country lists them. A name it
    // does not list would be refused on save, so the person's own stays.
    const country = postal?.regionCode || input.country
    await loadAddressFormat(country)
    const state = postal?.administrativeArea
      ? (subdivisionKey(country, postal.administrativeArea) ??
        (addressRules(country).subdivisions.length > 0
          ? input.state
          : postal.administrativeArea))
      : input.state
    const suggested: AddressInput = {
      streetAddress: returnedLines[0] || input.streetAddress,
      extendedAddress:
        returnedLines.slice(1).join(' ').trim() || input.extendedAddress,
      dependentLocality: postal?.sublocality || input.dependentLocality,
      city: postal?.locality || input.city,
      state,
      postalCode: postal?.postalCode || input.postalCode,
      country,
    }

    return {
      status: 'needs-confirmation',
      suggested,
      unconfirmedComponentTypes: [
        ...(address?.unconfirmedComponentTypes ?? []),
        ...(undeliverable ? [undeliverable] : []),
      ],
    }
  } catch {
    return { status: 'unavailable' }
  }
}
