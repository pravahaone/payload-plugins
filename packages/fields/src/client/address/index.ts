/**
 * The admin panel's parts of `./address`, by import-map path
 * (`@pravahaone/payload-fields/address/client#AddressSearchField`), placed
 * by `googleAddressValidation`, and the label of a collapsed address row.
 * An app's own search or check fills the fields beside it with
 * `buildSiblingPath` and records its verdict with `setAddressVerdict`.
 * @packageDocumentation
 */
export { AddressRowLabel } from './address-row-label'
export { AddressSearchField } from './address-search-field'
export { buildSiblingPath } from './build-sibling-path'
export { AddressValidationField } from './address-validation-field'
export { setAddressVerdict, type AddressVerdict } from './set-address-verdict'
