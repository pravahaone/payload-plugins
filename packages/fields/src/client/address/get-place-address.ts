import { getAddressRules } from '../../get-address-rules'
import {
  loadAddressFormat,
  getSubdivisionKey,
} from '../../react/address/address-format'

// What this reads off a Places API (New) `Place`, and no more of
// `@types/google.maps`: the script is loaded without an npm dependency.
export type AddressComponent = {
  longText?: string
  shortText?: string
  types?: string[]
}

type LatLng = { lat: () => number; lng: () => number }

/** A place chosen in Google's search, once its fields are fetched. */
export type ChosenPlace = {
  addressComponents?: AddressComponent[]
  id?: string
  location?: LatLng | null
}

/** The parts of an address row a place chosen in Google's search fills. */
export type PlaceAddress = {
  country?: string
  /** Empty where the country's address has no such line. */
  dependentLocality: string
  locality: string
  postalCode: string
  region: string
  streetAddress: string
}

const getComponent = (
  components: AddressComponent[] | undefined,
  type: string,
): AddressComponent | undefined =>
  components?.find((component) => component.types?.includes(type))

/**
 * Returns the code of the subdivision the place names, matched by any name
 * in the country's data, Google's second level included: its first is the
 * region where the country lists provinces (Spain, Italy). Returns Google's
 * name where none matches, which a country with a list refuses.
 */
const getRegion = (
  country: string | undefined,
  components: AddressComponent[] | undefined,
): string => {
  const first = getComponent(components, 'administrative_area_level_1')
  if (country && getAddressRules(country).subdivisions.length > 0) {
    const second = getComponent(components, 'administrative_area_level_2')
    for (const text of [
      first?.longText,
      first?.shortText,
      second?.longText,
      second?.shortText,
    ]) {
      const key = text && getSubdivisionKey(country, text)
      if (key) return key
    }
  }
  return first?.longText || first?.shortText || ''
}

/**
 * Returns the neighborhood or district below the city, Google's sublocality,
 * where the country's address has such a line; empty otherwise.
 */
const getDependentLocality = (
  country: string | undefined,
  components: AddressComponent[] | undefined,
): string =>
  getAddressRules(country ?? '').parts.includes('dependentLocality')
    ? (
        getComponent(components, 'sublocality_level_1') ??
        getComponent(components, 'sublocality') ??
        getComponent(components, 'neighborhood')
      )?.longText || ''
    : ''

// Six decimals, the step the latitude and longitude inputs take: about ten
// centimeters, finer than any address needs.
const coordinate = (degrees: number): number => Math.round(degrees * 1e6) / 1e6

/**
 * Returns the address parts a place's components fill, as the row stores
 * them: the region as its country's code. Loads the country's address data
 * first, so a name in any language the data has is matched.
 */
export const getPlaceAddress = async (
  components: AddressComponent[] | undefined,
): Promise<PlaceAddress> => {
  const streetNumber = getComponent(components, 'street_number')?.longText
  const route = getComponent(components, 'route')?.longText
  const country = getComponent(components, 'country')?.shortText
  if (country) await loadAddressFormat(country)
  return {
    country,
    dependentLocality: getDependentLocality(country, components),
    locality:
      getComponent(components, 'locality')?.longText ||
      getComponent(components, 'postal_town')?.longText ||
      '',
    postalCode: getComponent(components, 'postal_code')?.longText || '',
    region: getRegion(country, components),
    streetAddress: [streetNumber, route].filter(Boolean).join(' '),
  }
}

/**
 * Returns what a place chosen in Google's search writes to the row, by
 * field name: its address parts, its place id and its coordinates, each
 * cleared where the place has none. Apple's and OpenStreetMap's ids are
 * cleared too: they named the place that was there before, and a map link
 * prefers an id to the address.
 */
export const buildPlaceRowValues = async (
  place: ChosenPlace,
): Promise<Record<string, null | number | string>> => {
  const { country, ...parts } = await getPlaceAddress(place.addressComponents)
  return {
    ...parts,
    ...(country ? { country } : {}),
    appleMapsAuid: null,
    googleMapsPlaceId: place.id || null,
    latitude: place.location ? coordinate(place.location.lat()) : null,
    longitude: place.location ? coordinate(place.location.lng()) : null,
    openStreetMapId: null,
  }
}
