import type { Field } from 'payload'

import {
  nameFields,
  type HonorificOption,
} from '@pravahaone/payload-fields/name'

import { PRONOUN_OPTIONS } from '../labels/pronouns'
import { tr } from '../translations/labels'

/**
 * Returns a person's name and how they are addressed: the name's five parts,
 * schema.org/Person's, from the fields package, which Better Auth's
 * `additionalFields` can carry, with the app's titles and suffixes (the
 * built-in ones where not given); and the pronouns beside them, a curated
 * select with no `other` whose options the self-service dialog shares from
 * `labels/`. The member edits every one but `additionalName`.
 */
export const nameGroup = (
  honorifics?: readonly HonorificOption[],
  honorificSuffixes?: readonly HonorificOption[],
): Field[] => [
  ...nameFields({ honorifics, honorificSuffixes }),
  {
    type: 'row',
    fields: [
      {
        // Given by the person themselves, never by staff on their behalf.
        name: 'pronouns',
        type: 'select',
        label: tr('profile:pronouns'),
        options: PRONOUN_OPTIONS.map(({ value }) => ({
          label: tr(`profile:pronounOptions.${value}`),
          value,
        })),
        admin: {
          description: tr('profile:pronounsDescription'),
        },
      },
    ],
  },
]
