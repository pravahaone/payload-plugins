import { getCountryData } from 'lib-address/lite'

import { getAddressRules } from './get-address-rules'

/** What a map link or printed address reads of any `addressFields()` row. */
export type PostalAddressRow = {
  appleMapsAuid?: null | string
  country?: null | string
  dependentLocality?: null | string
  extendedAddress?: null | string
  googleMapsPlaceId?: null | string
  label?: null | string
  latitude?: null | number
  locality?: null | string
  longitude?: null | number
  openStreetMapId?: null | string
  organization?: null | string
  postalCode?: null | string
  recipient?: null | string
  region?: null | string
  streetAddress?: null | string
}

/**
 * Returns the Latin-script layout a country prints an address in, from Google's
 * metadata (`%N` recipient, `%O` organization, `%A` street, `%D` dependent
 * locality, `%C` city, `%S` state, `%Z` postal code, `%n` new line); an
 * unknown country prints as most do.
 */
const getLayout = (country: null | string | undefined): string => {
  const data = country ? getCountryData(country.toUpperCase()) : undefined
  return data?.lfmt ?? '%A%n%C, %S %Z'
}

/**
 * The countries whose post writes a state as stored: a code ("IL"), or in
 * Hong Kong the district's English name.
 */
const STATE_AS_STORED = new Set(['AU', 'BR', 'CA', 'HK', 'IT', 'US'])

/** Returns the state as the post writes it: a listed key becomes its name. */
export const getPostalRegion = (
  row: PostalAddressRow,
): null | string | undefined => {
  const country = row.country?.toUpperCase()
  if (!row.region || !country || STATE_AS_STORED.has(country)) {
    return row.region
  }
  return (
    getAddressRules(country).subdivisions.find(({ key }) => key === row.region)
      ?.name ?? row.region
  )
}

/**
 * Returns one line of a layout with the row's parts in it: a separator is kept
 * only between two parts that are there, and a token the row has no part for (a
 * sorting code) is left out.
 */
const fillLine = (line: string, row: PostalAddressRow): string => {
  const values: Record<string, null | string | undefined> = {
    A: [row.streetAddress, row.extendedAddress].filter(Boolean).join(', '),
    C: row.locality,
    D: row.dependentLocality,
    N: row.recipient,
    O: row.organization,
    S: getPostalRegion(row),
    Z: row.postalCode,
  }
  let out = ''
  let separator = ''
  for (const [, literal, token] of line.matchAll(/([^%]*)(?:%([A-Za-z]))?/g)) {
    separator += literal ?? ''
    if (!token) continue
    const value = values[token]?.trim()
    // An absent part takes the separator before it with it.
    if (value) out += (out ? separator : '') + value
    separator = ''
  }
  return out
}

/**
 * Returns a printed address as its country orders it, one entry a line:
 * "123 Main St / Springfield, IL 62701" in the United States, "12 Example
 * Road / Exampleton / ZE9 9ZZ" in the United Kingdom. A listed state is
 * written by its name, or as stored where the post writes it so (AU, BR,
 * CA, HK, IT, US). A line alone with the street prints the street and the
 * unit on lines of their own. A dependent locality is printed only where
 * the country's format has one. A recipient and an organization are printed
 * where the format puts them, above the street in most countries.
 */
export function formatPostalAddressLines(row: PostalAddressRow): string[] {
  return getLayout(row.country)
    .split('%n')
    .flatMap((line) =>
      line.trim() === '%A'
        ? [row.streetAddress, row.extendedAddress]
        : [fillLine(line, row)],
    )
    .filter((line): line is string => Boolean(line?.trim()))
}

/**
 * Returns the place on one line, in its country's order, each part only
 * when set: the address without its recipient and organization, as a map
 * search takes it.
 */
export function formatAddressLine(row: PostalAddressRow): string {
  return formatPostalAddressLines({
    ...row,
    organization: null,
    recipient: null,
  }).join(', ')
}

/** Returns an Apple Maps link: by AUID where given, else an address search. */
export function buildAppleMapsUrl(
  address: PostalAddressRow,
): string | undefined {
  if (address.appleMapsAuid) {
    return `https://maps.apple.com/place?auid=${encodeURIComponent(address.appleMapsAuid)}`
  }
  const query = formatAddressLine(address)
  return query
    ? `https://maps.apple.com/?q=${encodeURIComponent(query)}`
    : undefined
}

/** An OpenStreetMap element id: `node/123`, `way/123` or `relation/123`. */
export const OPEN_STREET_MAP_ID = /^(?:node|way|relation)\/[1-9]\d*$/

/**
 * Returns an OpenStreetMap link: to the element when the row names one, else
 * a marker at the coordinates, else a search on the formatted address.
 */
export function buildOpenStreetMapUrl(
  address: PostalAddressRow,
): string | undefined {
  const id = address.openStreetMapId?.trim()
  if (id && OPEN_STREET_MAP_ID.test(id)) {
    return `https://www.openstreetmap.org/${id}`
  }
  const { latitude, longitude } = address
  if (typeof latitude === 'number' && typeof longitude === 'number') {
    return `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`
  }
  const query = formatAddressLine(address) || address.label
  return query
    ? `https://www.openstreetmap.org/search?${new URLSearchParams({ query })}`
    : undefined
}

/**
 * Returns a Google Maps search link in Google's documented URL form; the Place
 * ID, when the row has one, disambiguates the search.
 * https://developers.google.com/maps/documentation/urls/get-started
 */
export function buildGoogleMapsUrl(
  address: PostalAddressRow,
): string | undefined {
  const query = formatAddressLine(address) || address.label
  if (!query) return undefined
  const params = new URLSearchParams({ api: '1', query })
  if (address.googleMapsPlaceId) {
    params.set('query_place_id', address.googleMapsPlaceId)
  }
  return `https://www.google.com/maps/search/?${params.toString()}`
}
