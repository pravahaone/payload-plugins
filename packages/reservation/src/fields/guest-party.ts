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
 * Everyone accompanying the requester on a booking, one row each: name,
 * adult or minor against the site's age of majority, gender for room
 * allocation, from the site's genders, and the person's account where the
 * member picked someone the site's `relatedPeople` names (`checkPartyLinks`). The requester is the booking's
 * `customer` and never a row here; `deriveGuestCount` counts the rows plus
 * one. Shared by every collection that books people in, so a stay and a
 * registration describe a party the same way. A name is required where `names`
 * says so: a stay always, a registration where its event asks
 * (`eventAsksNames`), which the request checks. `rowFields` are appended
 * to every row for what one booking kind asks of a guest; `overrides`
 * deep-merge over the generated field. `exportWith` reads the bookings a
 * person is linked to as they may see them, for a data export
 * (`custom.exportWith` on the row's `account`): the collection's own read
 * leaves them out.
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
