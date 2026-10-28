import type { Field } from 'payload'

import { encryptedField } from '@pravahaone/payload-fields/encrypted'

import { manageCredentialsFieldLevel, readUsersFieldLevel } from '../access'
import { profileOptions } from '../options'
import { tr } from '../translations/labels'

/**
 * Returns the birthdate, one encrypted column, and `minorRestrictedAt`. A write
 * takes the full date (`1985-03-15`) or nothing; `--03-15` and `1985` are still
 * read where already stored. The ciphertext cannot be queried, sorted or
 * filtered, and saving needs `crypto.encryptionKeys`.
 */
export const birthdateFields = (): Field[] => [
  // Payload runs field hooks after the collection's, so this encrypts the
  // value `beforeValidate` already normalized; one that will not decrypt
  // reads as no birthdate.
  encryptedField(
    {
      name: 'birthdate',
      type: 'text',
      // `validateBirthdate` holds the write rule: Payload silently drops a
      // field its access refuses, which would look like a save. The subject
      // reads their own.
      admin: {
        description: tr('profile:birthdateDescription'),
      },
    },
    { keys: (payload) => profileOptions(payload).crypto.encryptionKeys },
  ),
  {
    // That a restriction was applied, an act and the one queryable thing
    // about age. Turning 18 does not clear it; staff do, with a journal entry.
    name: 'minorRestrictedAt',
    type: 'date',
    access: {
      read: readUsersFieldLevel,
      create: manageCredentialsFieldLevel,
      update: manageCredentialsFieldLevel,
    },
    admin: {
      date: { pickerAppearance: 'dayAndTime' },
      description: tr('profile:minorRestrictedAtDescription'),
      position: 'sidebar',
      readOnly: true,
    },
  },
]
