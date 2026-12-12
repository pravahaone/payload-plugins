import { addressRules } from '../../address-rules'
import { loadAddressFormat, subdivisionKey } from '../../react/address/format'

// What this reads off a Places API (New) `Place`, and no more of
// `@types/google.maps`: the script is loaded without an npm dependency.
export type AddressComponent = {
  longText?: string
  shortText?: string
  types?: string[]
}

/** The parts of an address row a place chosen in Google's search fills. */
export type PlaceAddress = {
  city: string
  country?: string
  postalCode: string
  state: string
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
const stateOf = (
  country: string | undefined,
  components: AddressComponent[] | undefined,
): string => {
  const first = getComponent(components, 'administrative_area_level_1')
  if (country && addressRules(country).subdivisions.length > 0) {
    const second = getComponent(components, 'administrative_area_level_2')
    for (const text of [
      first?.longText,
      first?.shortText,
      second?.longText,
      second?.shortText,
    ]) {
      const key = text && subdivisionKey(country, text)
      if (key) return key
    }
  }
  return first?.longText || first?.shortText || ''
}

/**
 * Returns the address parts a place's components fill, as the row stores
 * them: the state as its country's code. Loads the country's address data
 * first, so a name in any language the data has is matched.
 */
export const placeAddress = async (
  components: AddressComponent[] | undefined,
): Promise<PlaceAddress> => {
  const streetNumber = getComponent(components, 'street_number')?.longText
  const route = getComponent(components, 'route')?.longText
  const country = getComponent(components, 'country')?.shortText
  if (country) await loadAddressFormat(country)
  return {
    city:
      getComponent(components, 'locality')?.longText ||
      getComponent(components, 'postal_town')?.longText ||
      '',
    country,
    postalCode: getComponent(components, 'postal_code')?.longText || '',
    state: stateOf(country, components),
    streetAddress: [streetNumber, route].filter(Boolean).join(' '),
  }
}
