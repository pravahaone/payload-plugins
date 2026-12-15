import {
  formatPostalAddressLines,
  type PostalAddressRow,
} from '@pravahaone/payload-fields/address'

/**
 * Returns a location's address where any line of it is filled in, else
 * undefined. The group is always present and its country is set from the
 * start, so an address with nothing else filled in counts as none.
 */
export const getAddress = (location: {
  address?: null | PostalAddressRow
}): PostalAddressRow | undefined =>
  location.address && formatPostalAddressLines(location.address).length > 0
    ? location.address
    : undefined
