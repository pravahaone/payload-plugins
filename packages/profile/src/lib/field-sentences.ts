import { INVALID_POSTAL_CODE } from '@pravahaone/payload-fields/address'
import { INVALID_PHONE_NUMBER } from '@pravahaone/payload-fields/phone'

/**
 * What the address and phone lists' validators refuse with. A validator can
 * answer only with a sentence, which Payload returns as the field's error;
 * it is English, for the admin. A page never shows it: `field-refusals.ts`
 * maps each sentence to a message of its own. Constants, so the validator
 * and the map cannot drift apart.
 */
export const ADDRESS_FIELD_SENTENCES = {
  invalidPostalCode: INVALID_POSTAL_CODE,
  labelTaken: 'Label must be unique',
  onePrimary: 'Only one address can be marked primary',
} as const

export const PHONE_FIELD_SENTENCES = {
  invalidNumber: INVALID_PHONE_NUMBER,
  labelTaken: 'Label must be unique',
  onePrimary: 'Only one number can be marked primary',
  primaryNeedsVerified: 'Only a verified number can be marked primary',
} as const

/**
 * Payload's own sentences for the refusals a member's form can meet, as its
 * English translations write them: the request client asks the REST API for
 * English, so these are what it answers with. `test/field-sentences.test.ts`
 * holds them to the installed Payload, so an upgrade that rewords one fails
 * there and not silently on a page.
 */
export const PAYLOAD_FIELD_SENTENCES = {
  invalidEmail: 'Please enter a valid email address.',
  required: 'This field is required.',
  unique: 'Value must be unique',
} as const
