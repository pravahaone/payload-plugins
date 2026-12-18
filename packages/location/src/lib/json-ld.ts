import {
  buildGoogleMapsUrl,
  getPostalRegion,
  type PostalAddressRow,
} from '@pravahaone/payload-fields/address'
import type { HoursRow } from '@pravahaone/payload-fields/hours'

import { getAddress } from './get-address'

type Phone = { isPrimary?: boolean | null; number?: null | string }

export type PlaceSubject = {
  address?: null | PostalAddressRow
  /** What people call it, where that differs from the name. */
  alternateName?: null | string
  /**
   * The larger place it is officially in, where the postal city does not say
   * it.
   */
  containedInPlace?: null | string
  hours?: null | HoursRow[]
  /** The hero image's absolute URL, when there is one. */
  image?: null | string
  name: string
  phones?: null | Phone[]
  /** The place's own page; left out where it has none. */
  url?: null | string
}

/**
 * Returns a location as schema.org structured data for search engines. The
 * type is the generic `Place`, the one type true of every location, since
 * the collection does not say what kind of place a location is. The
 * telephone is the primary number, else the first; the map is the Google
 * Maps link; the address carries only the parts that are set.
 */
export const buildPlaceJsonLd = ({
  address,
  alternateName,
  containedInPlace,
  hours,
  image,
  name,
  phones,
  url,
}: PlaceSubject): Record<string, unknown> => {
  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Place',
    name,
  }
  if (url) jsonLd.url = url
  if (alternateName) jsonLd.alternateName = alternateName
  if (containedInPlace) {
    jsonLd.containedInPlace = { '@type': 'Place', name: containedInPlace }
  }
  if (image) jsonLd.image = image

  // A row with days and both times is a specification; one that names
  // only a note ("by appointment") is for the page, not the data.
  const specifications = (hours ?? []).flatMap((row) =>
    row.days?.length && row.opens && row.closes
      ? [
          {
            '@type': 'OpeningHoursSpecification',
            closes: row.closes,
            dayOfWeek: row.days,
            opens: row.opens,
          },
        ]
      : [],
  )
  if (specifications.length > 0) {
    jsonLd.openingHoursSpecification = specifications
  }

  const primaryPhone =
    (phones ?? []).find((phone) => phone.isPrimary) ?? phones?.[0]
  if (primaryPhone?.number) jsonLd.telephone = primaryPhone.number

  const written = getAddress({ address })
  if (written) {
    const mapsUrl = buildGoogleMapsUrl(written)
    if (mapsUrl) jsonLd.hasMap = mapsUrl

    const postalAddress: Record<string, string> = {}
    if (written.streetAddress)
      postalAddress.streetAddress = written.streetAddress
    if (written.extendedAddress)
      postalAddress.extendedAddress = written.extendedAddress
    if (written.locality) postalAddress.addressLocality = written.locality
    const region = getPostalRegion(written)
    if (region) postalAddress.addressRegion = region
    if (written.postalCode) postalAddress.postalCode = written.postalCode
    if (written.country) postalAddress.addressCountry = written.country
    if (Object.keys(postalAddress).length > 0) {
      jsonLd.address = { '@type': 'PostalAddress', ...postalAddress }
    }
    if (
      typeof written.latitude === 'number' &&
      typeof written.longitude === 'number'
    ) {
      jsonLd.geo = {
        '@type': 'GeoCoordinates',
        latitude: written.latitude,
        longitude: written.longitude,
      }
    }
  }

  return jsonLd
}
