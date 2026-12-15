import {
  ADDRESS_FIELD_SENTENCES,
  PAYLOAD_FIELD_SENTENCES,
  PHONE_FIELD_SENTENCES,
} from './field-sentences'

/**
 * The message that words each sentence a field validator on `users` can refuse
 * a member's own write with (`formatRefusalMessage` in `@pravahaone/shared` has
 * the rule). The address and the phone list share "Label must be unique", and
 * share its message.
 */
export const PROFILE_FIELD_REFUSALS: Readonly<Record<string, string>> = {
  [ADDRESS_FIELD_SENTENCES.invalidPostalCode]:
    'profile.refusals.fields.invalidPostalCode',
  [ADDRESS_FIELD_SENTENCES.labelTaken]: 'profile.refusals.fields.labelTaken',
  [ADDRESS_FIELD_SENTENCES.onePrimary]:
    'profile.refusals.fields.onePrimaryAddress',
  [PAYLOAD_FIELD_SENTENCES.invalidEmail]:
    'profile.refusals.fields.invalidEmail',
  [PAYLOAD_FIELD_SENTENCES.required]: 'profile.refusals.fields.required',
  [PAYLOAD_FIELD_SENTENCES.unique]: 'profile.refusals.fields.unique',
  [PHONE_FIELD_SENTENCES.invalidNumber]: 'profile.refusals.fields.invalidPhone',
  [PHONE_FIELD_SENTENCES.onePrimary]: 'profile.refusals.fields.onePrimaryPhone',
  [PHONE_FIELD_SENTENCES.primaryNeedsVerified]:
    'profile.refusals.fields.primaryNeedsVerified',
}
