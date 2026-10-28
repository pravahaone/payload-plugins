import {
  createCreatedByField,
  type CollectionConfig,
  type Where,
} from 'payload'

import {
  canWriteUserRecords,
  canManageUserRecords,
  writeUserRecords,
  manageUserRecords,
} from '../../access'
import { groupLabel, tr } from '../../translations/labels'

/**
 * The `user-notes` collection: staff notes about a person ("prefers phone
 * calls"), which are that person's personal data. Each note is shown to its
 * subject unless staff hide it. A collection, since its access is per row:
 * its author edits it, staff read it, `profile.manageUserRecords` deletes it.
 */
export const UserNotes: CollectionConfig = {
  slug: 'user-notes',
  access: {
    create: canWriteUserRecords,
    // Only `profile.manageUserRecords` deletes a note a colleague may rely on.
    delete: canManageUserRecords,
    read: ({ req }) => {
      const { user } = req
      if (writeUserRecords(req)) return true

      // The subject reads their own notes flagged visible. Without the
      // `: Where` annotation TypeScript widens the `and` into a union that
      // `Where`'s index signature rejects.
      if (user) {
        const ownVisibleNotes: Where = {
          and: [
            { user: { equals: user.id } },
            { visibleToSubject: { equals: true } },
          ],
        }

        return ownVisibleNotes
      }

      return false
    },
    update: ({ req }) => {
      const { user } = req
      if (manageUserRecords(req)) return true

      // Staff edit only their own notes, which carry their name.
      if (writeUserRecords(req)) {
        return { 'createdBy.value': { equals: user?.id } }
      }

      return false
    },
  },
  admin: {
    defaultColumns: ['user', 'createdBy', 'visibleToSubject', 'updatedAt'],
    description: tr('profile:noteDescription'),
    group: groupLabel,
    useAsTitle: 'body',
  },
  fields: [
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
      admin: { description: tr('profile:noteUserDescription') },
    },
    {
      name: 'body',
      type: 'textarea',
      required: true,
      admin: {
        description: tr('profile:noteBodyDescription'),
      },
    },
    {
      name: 'visibleToSubject',
      type: 'checkbox',
      defaultValue: true,
      admin: {
        description: tr('profile:noteVisibleToSubjectDescription'),
      },
    },
    // Payload's authorship stamp, set from the request and refused from a
    // client; the subject sees a note with its author.
    createCreatedByField({
      overrides: {
        admin: {
          description: tr('profile:noteAuthorDescription'),
          hidden: false,
          readOnly: true,
        },
      },
    }),
  ],
  timestamps: true,
  versions: false,
}
