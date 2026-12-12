import { getCountryData } from 'lib-address/lite'

import { addressRules } from './address-rules'

/** What a map link or printed address reads of any `addressFields()` row. */
export type PostalAddressRow = {
  appleMapsAuid?: null | string
  city?: null | string
  country?: null | string
  extendedAddress?: null | string
  googleMapsPlaceId?: null | string
  label?: null | string
  latitude?: null | number
  longitude?: null | number
  postalCode?: null | string
  state?: null | string
  streetAddress?: null | string
}

/**
 * Returns the Latin-script layout a country prints an address in, from Google's
 * metadata (`%A` street, `%C` city, `%S` state, `%Z` postal code, `%n` new
 * line); an unknown country prints as most do.
 */
const layoutOf = (country: null | string | undefined): string => {
  const data = country ? getCountryData(country.toUpperCase()) : undefined
  return data?.lfmt ?? '%A%n%C, %S %Z'
}

/**
 * The countries whose post writes a state as stored: a code ("IL"), or in
 * Hong Kong the district's English name.
 */
const STATE_AS_STORED = new Set(['AU', 'BR', 'CA', 'HK', 'IT', 'US'])

/** Returns the state as the post writes it: a listed key becomes its name. */
const stateLine = (row: PostalAddressRow): null | string | undefined => {
  const country = row.country?.toUpperCase()
  if (!row.state || !country || STATE_AS_STORED.has(country)) return row.state
  return (
    addressRules(country).subdivisions.find(({ key }) => key === row.state)
      ?.name ?? row.state
  )
}

/**
 * One line of a layout with the row's parts in it: a separator is kept only
 * between two parts that are there, and a token the row has no part for
 * (the name, the organization, a sorting code) is left out.
 */
const fillLine = (line: string, row: PostalAddressRow): string => {
  const values: Record<string, null | string | undefined> = {
    A: [row.streetAddress, row.extendedAddress].filter(Boolean).join(', '),
    C: row.city,
    S: stateLine(row),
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
 * unit on lines of their own.
 */
export function addressLines(row: PostalAddressRow): string[] {
  return layoutOf(row.country)
    .split('%n')
    .flatMap((line) =>
      line.trim() === '%A'
        ? [row.streetAddress, row.extendedAddress]
        : [fillLine(line, row)],
    )
    .filter((line): line is string => Boolean(line?.trim()))
}

/** The address on one line, in its country's order, each part only when set. */
export function formatAddressLine(row: PostalAddressRow): string {
  return addressLines(row).join(', ')
}

/** Returns an Apple Maps link: by AUID where given, else an address search. */
export function appleMapsUrl(address: PostalAddressRow): string | undefined {
  if (address.appleMapsAuid) {
    return `https://maps.apple.com/place?auid=${encodeURIComponent(address.appleMapsAuid)}`
  }
  const query = formatAddressLine(address)
  return query
    ? `https://maps.apple.com/?q=${encodeURIComponent(query)}`
    : undefined
}

/**
 * Returns a Google Maps search link in Google's documented URL form; the Place
 * ID, when the row has one, disambiguates the search.
 * https://developers.google.com/maps/documentation/urls/get-started
 */
export function googleMapsUrl(address: PostalAddressRow): string | undefined {
  const query = formatAddressLine(address) || address.label
  if (!query) return undefined
  const params = new URLSearchParams({ api: '1', query })
  if (address.googleMapsPlaceId) {
    params.set('query_place_id', address.googleMapsPlaceId)
  }
  return `https://www.google.com/maps/search/?${params.toString()}`
}
