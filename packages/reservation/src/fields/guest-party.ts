import type {
  ArrayField,
  CollectionSlug,
  Field,
  LabelFunction,
  PayloadRequest,
} from 'payload'
import { deepMergeWithSourceArrays } from 'payload/shared'

import {
  genderField,
  type GenderOption,
} from '@pravahaone/payload-fields/gender'

import { tr } from '../translations/labels'

/**
 * The `party` field: everyone accompanying the requester on a booking, one
 * entry each, with a name, adult or minor by the app's age of majority, a
 * gender for room allocation, and the person's account where the member picked
 * someone `relatedPeople` returns (`assertValidPartyLinks`). The requester is
 * the booking's `customer`, never an entry here, so `setGuestCount` counts the
 * entries plus one.
 *
 * A name is required where `names` is set: a stay always, a registration where
 * its event asks (the request checks). `rowFields` are added to every entry;
 * `overrides` are deep-merged over the generated field. `exportWith` reads the
 * bookings a person is linked to, for a data export (`custom.exportWith` on
 * `account`), since the collection's own read access leaves them out.
 */
export const guestPartyField = ({
  ageOfMajority,
  exportWith,
  genders,
  names,
  overrides = {},
  rowFields = [],
  users,
}: {
  /** The app's age of majority; `0` labels the groups without a number. */
  ageOfMajority: number
  exportWith?: (args: {
    req: PayloadRequest
    userId: number | string
  }) => Promise<unknown[]>
  genders: readonly GenderOption[]
  /** Whether every party member needs a name. */
  names: boolean
  overrides?: Partial<ArrayField>
  rowFields?: Field[]
  /** The users collection a party member's `account` links to. */
  users: CollectionSlug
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
        required: names,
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
      genderField(genders, { label: tr('reservation:party.genderLabel') }),
      {
        name: 'account',
        type: 'relationship',
        relationTo: users,
        index: true,
        label: tr('reservation:party.accountLabel'),
        admin: { description: tr('reservation:party.accountDescription') },
        ...(exportWith ? { custom: { exportWith } } : {}),
      },
      ...rowFields,
    ],
  }

  return deepMergeWithSourceArrays(generated, overrides)
}

/**
 * The gender field of the person the booking is for (the member, or a hosted
 * guest), from the app's genders: asked only where the booking includes
 * lodging, for room allocation, as each party member's is.
 */
export const requesterGenderField = (genders: readonly GenderOption[]): Field =>
  genderField(genders, {
    label: tr('reservation:party.requesterGenderLabel'),
    admin: { description: tr('reservation:party.requesterGenderDescription') },
  })
