import type { ArrayField, Field, LabelFunction } from 'payload'
import { deepMergeWithSourceArrays } from 'payload/shared'

import { tr } from '../translations/labels'

/**
 * Everyone accompanying the requester on a booking, one row each: name,
 * adult or minor against the site's age of majority, and gender for
 * room allocation. The requester is the booking's `customer` and never a
 * row here; `deriveGuestCount` counts the rows plus one. Shared by every
 * collection that books people in, so a stay and an registration describe a party
 * the same way. `rowFields` are appended to every row for what one
 * booking kind asks of a guest; `overrides` deep-merge over the generated
 * field.
 */
export const guestPartyField = ({
  ageOfMajority,
  overrides = {},
  rowFields = [],
}: {
  /** The app's age of majority; `0` labels the groups without a number. */
  ageOfMajority: number
  overrides?: Partial<ArrayField>
  rowFields?: Field[]
}): Field => {
  const withAge =
    (key: Parameters<typeof tr>[0]): LabelFunction =>
    ({ t }) =>
      t(key as never, { age: ageOfMajority })
  const generated: Field = {
    name: 'party',
    type: 'array',
    admin: {
      description: tr('reservation:party.description'),
    },
    fields: [
      {
        name: 'name',
        type: 'text',
        label: tr('reservation:party.nameLabel'),
        required: true,
      },
      {
        name: 'ageGroup',
        type: 'select',
        label: tr('reservation:party.ageGroupLabel'),
        required: true,
        options: [
          {
            label:
              ageOfMajority > 0
                ? withAge('reservation:party.adultFrom')
                : tr('reservation:panel.adult'),
            value: 'adult',
          },
          {
            label:
              ageOfMajority > 0
                ? withAge('reservation:party.minorUnder')
                : tr('reservation:panel.minor'),
            value: 'minor',
          },
        ],
      },
      {
        name: 'gender',
        type: 'select',
        label: tr('reservation:party.genderLabel'),
        options: [
          { label: tr('reservation:party.genders.female'), value: 'female' },
          { label: tr('reservation:party.genders.male'), value: 'male' },
          { label: tr('reservation:party.genders.other'), value: 'other' },
          {
            label: tr('reservation:party.genders.preferNotToSay'),
            value: 'prefer-not-to-say',
          },
        ],
      },
      ...rowFields,
    ],
  }

  return deepMergeWithSourceArrays(generated, overrides)
}
