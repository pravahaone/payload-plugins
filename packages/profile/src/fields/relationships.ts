import type { Field } from 'payload'

import { getId } from '@pravahaone/shared'

import { canUpdateUsersField, canReadUsersField } from '../access'
import { tr } from '../translations/labels'

/**
 * Returns the `relationships` field: relationships between different people
 * (spouse, sibling, parent), read by staff. A member reads and ends their own
 * rows of the member's types through `relatedPeopleEndpoint` and
 * `endRelationshipEndpoint`, never the note. A relationship grants nothing: no
 * shared view, no sign-in, no role, and no access rule reads it. A type may
 * repeat, and there is no `self`. `syncInverseRelationships` keeps the inverse
 * edge on the other person; the types follow schema.org/Person.
 */
export const relationshipsField = (): Field => ({
  name: 'relationships',
  type: 'array',
  labels: {
    plural: tr('profile:relationships'),
    singular: tr('profile:relationship'),
  },
  access: {
    // A member reading their own document never receives it; the member's
    // endpoints answer for it.
    read: canReadUsersField,
    create: canUpdateUsersField,
    update: canUpdateUsersField,
  },
  admin: {
    description: tr('profile:relationshipsDescription'),
  },
  fields: [
    {
      name: 'type',
      type: 'select',
      required: true,
      options: [
        { label: tr('profile:relationshipTypeSpouse'), value: 'spouse' },
        { label: tr('profile:relationshipTypeParent'), value: 'parent' },
        // schema.org's name, not `child`.
        { label: tr('profile:relationshipTypeChildren'), value: 'children' },
        { label: tr('profile:relationshipTypeSibling'), value: 'sibling' },
        { label: tr('profile:relationshipTypeRelatedTo'), value: 'relatedTo' },
        { label: tr('profile:relationshipTypeColleague'), value: 'colleague' },
        // Friends, and the catch-all.
        { label: tr('profile:relationshipTypeKnows'), value: 'knows' },
        // Whoever handles a memorialized account's affairs, from their own
        // account, never shared credentials.
        {
          label: tr('profile:relationshipTypeHandlesAffairs'),
          value: 'handles-affairs',
        },
        // The mirrored inverse; selectable, so it still reads if the forward
        // edge is removed by hand.
        {
          label: tr('profile:relationshipTypeAffairsHandledBy'),
          value: 'affairs-handled-by',
        },
      ],
    },
    {
      name: 'relatedUser',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      // An association the merge moves in its own step, mirrored on both
      // people; not a record either of them holds.
      custom: { excludeFromRecordsRegistry: true },
      validate: (value: unknown, { id }: { id?: number | string }) => {
        const relatedId = getId(value)?.toString()
        const ownId = id != null ? String(id) : undefined
        // `id` is unset on create; the mirror hook skips a self-edge too.
        if (relatedId && ownId && relatedId === ownId) {
          return 'A user cannot be related to themselves.'
        }
        return true
      },
    },
    {
      name: 'note',
      type: 'text',
      admin: {
        description: tr('profile:relationshipNoteDescription'),
      },
    },
  ],
})
