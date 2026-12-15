import type { CollectionConfig, Field } from 'payload'

import { createSetPublicIdHook } from '@pravahaone/shared/payload'

import { normalizeZone, timezones } from '../lib/timezones'
import { tr } from '../translations/labels'

/** The users collection's slug, fixed, where Payload lets an app choose one. */
export const USERS_SLUG = 'users'

/** Marks the users collection's preferences group, which plugins add to. */
const PREFERENCES_GROUP = 'pravahaPreferences'

/**
 * Puts fields in the users collection's preferences group, where there is one;
 * at the end of the collection where there is not (an app's own collection).
 * Admin grouping only: the fields' data paths do not change.
 */
export const addUserPreferences = (
  collection: CollectionConfig,
  fields: Field[],
): void => {
  const group = collection.fields.find(
    (field): field is Extract<Field, { type: 'collapsible' }> =>
      field.type === 'collapsible' &&
      Boolean(field.custom?.[PREFERENCES_GROUP]),
  )
  if (group) group.fields.push(...fields)
  else collection.fields.push(...fields)
}

/**
 * Returns the users collection where the app brought none: Payload's auth for
 * Better Auth's strategy to replace, the display name, `publicId`, and the
 * preferences the app reads, in an admin panel group whose fields keep their
 * top-level data paths. `publicId` is derived from the primary key after insert
 * and is deliberately not `unique`: every lookup by it verifies an HMAC tag
 * anyway.
 */
export const createUsersCollection = (
  locales: readonly string[],
): CollectionConfig => ({
  slug: USERS_SLUG,
  admin: { defaultColumns: ['name', 'email'], useAsTitle: 'name' },
  auth: true,
  // An account is not editorial content, and a history of it is a liability.
  versions: false,
  hooks: {
    afterChange: [createSetPublicIdHook({ collection: USERS_SLUG })],
  },
  fields: [
    {
      name: 'publicId',
      type: 'text',
      index: true,
      access: { update: () => false },
      admin: {
        description: tr('profile:users.publicIdDescription'),
        readOnly: true,
      },
    },
    { name: 'name', type: 'text' },
    {
      type: 'collapsible',
      label: tr('profile:users.preferences'),
      custom: { [PREFERENCES_GROUP]: true },
      admin: { initCollapsed: true },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'preferredLocale',
              type: 'select',
              options: [...locales],
              // Generated as `string`, not a union of this app's codes, so
              // a package's types and every app's stay assignable.
              jsonSchema: [
                ({ jsonSchema: { enum: _codes, ...schema } }) => schema,
              ],
              admin: {
                description: tr('profile:users.preferredLocaleDescription'),
              },
            },
            {
              name: 'timezone',
              type: 'select',
              options: [...timezones],
              hooks: { beforeValidate: [({ value }) => normalizeZone(value)] },
              admin: {
                description: tr('profile:users.timezoneDescription'),
              },
            },
          ],
        },
        {
          name: 'deviceTimezone',
          type: 'text',
          maxLength: 64,
          hooks: { beforeValidate: [({ value }) => normalizeZone(value)] },
          admin: {
            description: tr('profile:users.deviceTimezoneDescription'),
            readOnly: true,
          },
        },
      ],
    },
  ],
})
