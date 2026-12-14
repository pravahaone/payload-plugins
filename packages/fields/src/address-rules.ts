import { getCountryData } from 'lib-address/lite'

/**
 * The parts of an `addressFields()` row a country's address can have.
 * `dependentLocality` is a neighborhood, district, colonia or bairro, below
 * the city, which only some countries' addresses have.
 */
export type AddressPart =
  | 'city'
  | 'dependentLocality'
  | 'postalCode'
  | 'state'
  | 'streetAddress'

/** A state, province or other first-level division a country lists. */
export type Subdivision = { key: string; name: string }

/**
 * What a country's postal address asks for, from Google's address metadata
 * (`lib-address`): its parts in reading order, the required ones, the
 * postal code's pattern and the subdivisions it lists. Synchronous, so that
 * a Payload validator and a form both read it.
 */
export type AddressRules = {
  parts: readonly AddressPart[]
  postalPattern: null | RegExp
  required: readonly AddressPart[]
  /** Empty when the country's state is written freely, or it has none. */
  subdivisions: readonly Subdivision[]
}

const PART_BY_TOKEN: Record<string, AddressPart> = {
  '%A': 'streetAddress',
  '%C': 'city',
  '%D': 'dependentLocality',
  '%S': 'state',
  '%Z': 'postalCode',
}

const PART_BY_LETTER: Record<string, AddressPart> = {
  A: 'streetAddress',
  C: 'city',
  D: 'dependentLocality',
  S: 'state',
  Z: 'postalCode',
}

/** libaddressinput's default where a country names none: street and city. */
const DEFAULT_REQUIRED = 'AC'

/**
 * A country the metadata does not hold has the four parts most countries
 * have, and requires only the street.
 */
const UNKNOWN_COUNTRY: AddressRules = {
  parts: ['streetAddress', 'city', 'state', 'postalCode'],
  postalPattern: null,
  required: ['streetAddress'],
  subdivisions: [],
}

const cache = new Map<string, AddressRules>()

/** The address rules for an ISO 3166-1 alpha-2 code, in the Latin-script order every platform locale reads. */
export const addressRules = (country: string): AddressRules => {
  const code = country.toUpperCase()
  const cached = cache.get(code)
  if (cached) return cached

  const data = getCountryData(code)
  if (!data?.lfmt) return UNKNOWN_COUNTRY

  const parts: AddressPart[] = []
  for (const [token] of data.lfmt.matchAll(/%[A-Z]/g)) {
    const part = PART_BY_TOKEN[token]
    if (part && !parts.includes(part)) parts.push(part)
  }
  const required = [...(data.require ?? DEFAULT_REQUIRED)]
    .map((letter) => PART_BY_LETTER[letter])
    .filter((part): part is AddressPart => !!part && parts.includes(part))

  const rules: AddressRules = {
    parts,
    // Anchored and case-blind: the metadata's patterns match a whole
    // postal code as written in capitals, and a member may type lower case.
    postalPattern: data.zip ? new RegExp(`^(?:${data.zip})$`, 'i') : null,
    required,
    subdivisions: data.sub_regions.map(({ key, name }) => ({ key, name })),
  }
  cache.set(code, rules)
  return rules
}

/**
 * Whether a postal code is written the way the country writes them. Empty is
 * valid here; whether one is required is `addressRules().required`'s to say.
 */
export const isPostalCodeValid = (country: string, value: string): boolean => {
  const trimmed = value.trim()
  if (!trimmed) return true
  const { postalPattern } = addressRules(country)
  return postalPattern ? postalPattern.test(trimmed) : true
}

/**
 * Returns the code of the state or province `text` names, among those the
 * country lists: by its code, or by the one name Google's address metadata
 * gives it, ignoring case. That name is in the country's own script where
 * the country writes one (`東京都` for Japan, not `Tokyo`). `undefined` when
 * the country lists none or none matches.
 */
export const subdivisionKey = (
  country: string,
  text: string,
): string | undefined => {
  const wanted = text.trim().toLowerCase()
  if (!wanted) return undefined
  return addressRules(country).subdivisions.find(
    ({ key, name }) =>
      key.toLowerCase() === wanted || name.toLowerCase() === wanted,
  )?.key
}
