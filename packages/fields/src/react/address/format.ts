'use client'

import { useEffect, useMemo, useState } from 'react'

import {
  addressRules,
  subdivisionKey as listedSubdivisionKey,
  type AddressRules,
  type Subdivision,
} from '../../address-rules'

/** What a country calls its first-level division, as Google's data types it. */
const STATE_LABELS = [
  'area',
  'county',
  'department',
  'district',
  'do_si',
  'emirate',
  'island',
  'oblast',
  'parish',
  'prefecture',
  'province',
  'region',
  'state',
] as const
type StateLabel = (typeof STATE_LABELS)[number]

/** What a country calls its postal code. */
const POSTAL_LABELS = ['eircode', 'pin', 'postal', 'zip'] as const
type PostalLabel = (typeof POSTAL_LABELS)[number]

/** What a country calls the place line of an address. */
const CITY_LABELS = ['city', 'district', 'post_town', 'suburb'] as const
type CityLabel = (typeof CITY_LABELS)[number]

/** What a country calls the line below the city (`dependentLocality`). */
const DEPENDENT_LOCALITY_LABELS = [
  'district',
  'neighborhood',
  'suburb',
  'townland',
  'village_township',
] as const
type DependentLocalityLabel = (typeof DEPENDENT_LOCALITY_LABELS)[number]

/**
 * `addressRules()` with what a form shows: the name of each part, an
 * example postal code, and each subdivision named in the reader's language
 * where the data has it, in Latin script where it has that, and as the
 * country writes it otherwise.
 */
export type AddressFormat = AddressRules & {
  labels: {
    city: CityLabel
    dependentLocality: DependentLocalityLabel
    postalCode: PostalLabel
    state: StateLabel
  }
  postalExample?: string
}

/** The fields of a `lib-address/countries/<code>.json` file this reads. */
type CountryFile = {
  locality_name_type?: string
  sublocality_name_type?: string
  state_name_type?: string
  sub_regions?: { key: string; name: Record<string, string | undefined> }[]
  zip_name_type?: string
  zipex?: string
}

const pick = <T extends string>(
  value: string | undefined,
  allowed: readonly T[],
  fallback: T,
): T => allowed.find((label) => label === value) ?? fallback

const resolved = new Map<string, CountryFile | null>()
const pending = new Map<string, Promise<CountryFile | null>>()

/**
 * Loads a country's full address data, once per page. Each country is its
 * own chunk, fetched when it is first chosen; a code the data does not
 * hold, or a failed fetch, answers `null` and the form keeps the defaults.
 */
export const loadAddressFormat = (
  country: string,
): Promise<CountryFile | null> => {
  const code = country.toUpperCase()
  if (!/^[A-Z]{2}$/.test(code)) return Promise.resolve(null)
  const known = pending.get(code)
  if (known) return known
  const loading = import(`lib-address/countries/${code}.json`)
    .then((module: { default: CountryFile }) => module.default)
    .catch(() => null)
    .then((file) => {
      resolved.set(code, file)
      return file
    })
  pending.set(code, loading)
  return loading
}

/**
 * Returns a country's address format for a form. Synchronous from the rules;
 * labels, the example and localized subdivision names follow once the
 * country's data has loaded, which `loadAddressFormat` can start ahead of
 * time.
 */
export const addressFormat = (
  country: string,
  locale: string,
  file: CountryFile | null | undefined,
): AddressFormat => {
  const rules = addressRules(country)
  const names = new Map(
    (file?.sub_regions ?? []).map(({ key, name }) => [
      key,
      name[locale] ?? name.latin ?? name.default,
    ]),
  )
  const subdivisions: Subdivision[] = rules.subdivisions.map(
    ({ key, name }) => ({ key, name: names.get(key) ?? name }),
  )
  return {
    ...rules,
    labels: {
      city: pick(file?.locality_name_type, CITY_LABELS, 'city'),
      dependentLocality: pick(
        file?.sublocality_name_type,
        DEPENDENT_LOCALITY_LABELS,
        'suburb',
      ),
      postalCode: pick(file?.zip_name_type, POSTAL_LABELS, 'postal'),
      state: pick(file?.state_name_type, STATE_LABELS, 'province'),
    },
    postalExample: file?.zipex?.split(',')[0],
    subdivisions,
  }
}

/** `addressFormat` for a country that can change, loading as it does. */
export const useAddressFormat = (
  country: string,
  locale: string,
): AddressFormat => {
  const code = country.toUpperCase()
  const [loaded, setLoaded] = useState(() => ({
    code,
    file: resolved.get(code),
  }))
  useEffect(() => {
    let live = true
    void loadAddressFormat(code).then((file) => {
      if (live) setLoaded({ code, file })
    })
    return () => {
      live = false
    }
  }, [code])
  const file = loaded.code === code ? loaded.file : resolved.get(code)
  return useMemo(() => addressFormat(code, locale, file), [code, file, locale])
}

/**
 * Returns the code of the subdivision a written state names, by its code or any
 * of its names, ignoring case: what Google's address search or check returns,
 * or a value typed before the country listed its subdivisions. `undefined` when
 * none matches.
 */
export const subdivisionKey = (
  country: string,
  text: string,
): string | undefined => {
  const wanted = text.trim().toLowerCase()
  if (!wanted) return undefined
  const code = country.toUpperCase()
  const file = resolved.get(code)
  const byName = file?.sub_regions?.find(
    ({ key, name }) =>
      key.toLowerCase() === wanted ||
      Object.values(name).some((value) => value?.toLowerCase() === wanted),
  )
  return byName ? byName.key : listedSubdivisionKey(code, text)
}

/**
 * Returns a stored state as a person reads it: the subdivision's name in the
 * reader's language, Latin script or the country's own, when the value is
 * one of the country's codes; the value as stored otherwise. Names come
 * from data already loaded (`useAddressFormatsLoaded`), the country's own
 * script until then.
 */
export const subdivisionLabel = (
  country: string,
  value: string,
  locale: string,
): string => {
  if (!value) return value
  const code = country.toUpperCase()
  const name = resolved
    .get(code)
    ?.sub_regions?.find(({ key }) => key === value)?.name
  if (name) return name[locale] ?? name.latin ?? name.default ?? value
  return (
    addressRules(code).subdivisions.find(({ key }) => key === value)?.name ??
    value
  )
}

/**
 * Loads the address data of every country given and re-renders once it has
 * arrived, for a list whose rows name their state by `subdivisionLabel`.
 */
export const useAddressFormatsLoaded = (countries: readonly string[]) => {
  const wanted = [...new Set(countries.map((code) => code.toUpperCase()))]
    .filter((code) => !resolved.has(code))
    .sort()
    .join(',')
  const [, setLoaded] = useState('')
  useEffect(() => {
    if (!wanted) return
    let live = true
    void Promise.all(wanted.split(',').map(loadAddressFormat)).then(() => {
      if (live) setLoaded(wanted)
    })
    return () => {
      live = false
    }
  }, [wanted])
}

/**
 * Returns a subdivision as an address is written for the post: its name in
 * Latin script where the data has one, as the country writes it otherwise
 * ("Tokyo", "Andhra Pradesh", "Illinois"). For a value people read in a record
 * or a mail, where a code ("13") would not do. The code when the country's data
 * holds no such subdivision.
 */
export const subdivisionPostalName = (country: string, key: string): string => {
  const code = country.toUpperCase()
  const name = resolved
    .get(code)
    ?.sub_regions?.find((region) => region.key === key)?.name
  if (name) return name.latin ?? name.default ?? key
  return (
    addressRules(code).subdivisions.find((region) => region.key === key)
      ?.name ?? key
  )
}
