/**
 * What an app's address form shares with the admin panel's: a country's
 * format for a form, Google's script and Address Validation, which take the
 * app's key as an argument, and the shape of a check from any service.
 * @packageDocumentation
 */
export {
  subdivisionKey,
  subdivisionLabel,
  subdivisionPostalName,
  useAddressFormat,
  useAddressFormatsLoaded,
} from './format'
export { loadGoogleMapsScript } from './load-google-maps-script'
export {
  validateAddress,
  type AddressCheck,
  type AddressInput,
  type GoogleAddressOptions,
  type AddressValidationResult,
} from './validate'
