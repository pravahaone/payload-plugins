import type { PluginLanguage } from '../types'

/**
 * The admin panel's strings in English, under the `payload-fields` namespace.
 */
export const enTranslations = {
  'payload-fields': {
    additionalName: 'Middle name',
    addressAppleMapsAuid: 'Apple Maps AUID',
    addressApplied: 'Applied Google’s suggested address.',
    addressApply: 'Apply suggested address',
    addressChecking: 'Checking…',
    addressCity: 'City',
    addressConfirmed: 'Confirmed.',
    addressConfirmedTag: '✓ Confirmed',
    addressCouldNotCheck:
      'Could not check right now (Address Validation is not configured or unavailable).',
    addressCountry: 'Country',
    addressDependentLocality: 'Neighborhood / district',
    addressExtended: 'Apartment, suite or unit',
    addressExtendedPlaceholder: 'Unit 4B',
    addressGoogleMapsPlaceId: 'Google Maps Place ID',
    addressLastChecked: ', last checked {{when}}',
    addressLoadingMaps: 'Loading Google Maps…',
    addressNeedsReviewTag: '⚠ Needs review',
    addressOpenStreetMapId: 'OpenStreetMap element',
    addressOpenStreetMapIdDescription:
      'Written node/123, way/123 or relation/123. A mapper’s edit can change it.',
    addressOpenStreetMapIdInvalid:
      'Write an OpenStreetMap element as node/123, way/123 or relation/123.',
    addressOrganization: 'Organization',
    addressPartsUnconfirmed:
      'Some parts of this address could not be confirmed.',
    addressPostalCode: 'Postal code',
    addressRecipient: 'Recipient',
    addressRow: 'Address {{number}}',
    addressRowWith: 'Address {{number}}: {{detail}}',
    addressSearchHint:
      'Optional. Selecting a suggestion fills in the fields below. You can still type an address by hand instead.',
    addressSearchLabel: 'Search for an address',
    addressState: 'State / province',
    addressStateUnknown: 'This is not a state or province of the country.',
    addressStreet: 'Street address',
    addressStreetPlaceholder: '12 Station Road',
    addressSuggests: 'Google suggests: {{address}}',
    addressUnconfirmed: 'Unconfirmed: {{parts}}.',
    addressValidate: 'Validate address',
    addressValidationHint:
      'Optional. Checks the fields above against Google Address Validation. Never blocks saving either way.',
    addressValidationLabel: 'Address validation',
    dataURLChoose: 'Choose a file',
    dataURLInvalid: 'The file could not be read as an image.',
    dataURLPreview: 'Preview',
    dataURLTooLarge: 'The file is over {{size}} KB.',
    dataURLTypeRefused: 'Choose a file of one of these types: {{types}}.',
    dayFriday: 'Friday',
    dayMonday: 'Monday',
    daySaturday: 'Saturday',
    daySunday: 'Sunday',
    dayThursday: 'Thursday',
    dayTuesday: 'Tuesday',
    dayWednesday: 'Wednesday',
    familyName: 'Last name',
    givenName: 'First name',
    honorificPrefix: 'Title',
    honorificSuffix: 'Suffix',
    hours: 'Hours',
    hoursBothTimes: 'Give both the opening and the closing time, or neither.',
    hoursCloses: 'Closes',
    hoursDays: 'Days',
    hoursNote: 'Note',
    hoursOpens: 'Opens',
    hoursRowDescription:
      'A row names the days it covers and the hours; a note says what the row is for.',
    hoursTime: 'A time is written as HH:MM, in 24 hours: 09:30, 17:00.',
    invalidPhoneNumber: 'Invalid phone number',
    invalidPostalCode: 'Invalid postal code',
    phoneCountry: 'Country',
    phoneCountryDescription:
      'Set from the number on save; a number from another country is typed with + and its code.',
    phoneExt: 'Ext.',
    phoneNumber: 'Phone number',
    phoneRow: 'Phone {{number}}',
    phoneRowWith: 'Phone {{number}}: {{detail}}',
    suffixJr: 'Jr',
    suffixPhd: 'PhD',
    suffixSr: 'Sr',
    titleDr: 'Dr',
    titleMr: 'Mr',
    titleMrs: 'Mrs',
    titleMs: 'Ms',
    titleProf: 'Prof',
    titleRev: 'Rev',
  },
}

/** English as one of Payload's languages, for the map in `../index.ts`. */
export const en: PluginLanguage = {
  dateFNSKey: 'en-US',
  translations: enTranslations,
}
