import {
  createCreatedByField,
  type CollectionConfig,
  type Where,
} from 'payload'

import { canWriteUserRecords, canManageUserRecords } from '../../access'
import { groupLabel, tr } from '../../translations/labels'

/**
 * Returns the `user-documents` collection, for files staff upload for one
 * member to download from their account: a tax
 * receipt, a signed agreement. A private upload, never `media` and never a
 * public bucket, so every download passes Payload's file route and its
 * `read`. One owner per row; a file for many people is uploaded
 * once per recipient. Kept in `documents.staticDir`, else Payload's default
 * beside the working directory.
 */
export const createUserDocumentsCollection = (
  staticDir?: string,
): CollectionConfig => ({
  slug: 'user-documents',
  access: {
    // Staff upload on a member's behalf; a member never creates a row.
    create: canWriteUserRecords,
    // Only `profile.manageUserRecords` deletes a document a member may rely on.
    delete: canManageUserRecords,
    read: ({ req }) => {
      const { user } = req
      if (canWriteUserRecords({ req })) return true

      // A member reads only the rows addressed to them.
      if (user) {
        const ownDocuments: Where = { owner: { equals: user.id } }
        return ownDocuments
      }

      return false
    },
    update: canWriteUserRecords,
  },
  admin: {
    defaultColumns: ['title', 'category', 'owner', 'createdBy', 'updatedAt'],
    description: tr('profile:documentDescription'),
    group: groupLabel,
    useAsTitle: 'title',
  },
  fields: [
    {
      name: 'owner',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
      admin: {
        description: tr('profile:documentOwnerDescription'),
      },
      // A record about the person, so it counts in the records registry and
      // keeps the profile from being reclaimed silently.
    },
    {
      name: 'title',
      type: 'text',
      required: true,
      admin: {
        description: tr('profile:documentTitleDescription'),
      },
    },
    {
      name: 'description',
      type: 'textarea',
      admin: {
        description: tr('profile:documentContextDescription'),
      },
    },
    {
      // Tells a tax letter from an ordinary document; the
      // account page lists every row whatever its category.
      name: 'category',
      type: 'select',
      defaultValue: 'general',
      options: [
        { label: tr('profile:documentCategoryGeneral'), value: 'general' },
        {
          label: tr('profile:documentCategoryTaxReceipt'),
          value: 'tax-receipt',
        },
      ],
      admin: {
        description: tr('profile:documentCategoryDescription'),
      },
    },
    // Payload's authorship stamp, set from the request and refused from a
    // client, so no one uploads under a colleague's name.
    createCreatedByField({
      overrides: {
        admin: {
          description: tr('profile:documentUploadedByDescription'),
          hidden: false,
          readOnly: true,
        },
      },
    }),
  ],
  upload: {
    ...(staticDir ? { staticDir } : {}),
    // Images Sharp re-encodes whole, and no other: a HEIC could not be
    // cleaned of its GPS, and a TIFF scan of several pages would keep only
    // its first. Word files in the current format only: an old `.doc`
    // is read from its bytes as a compound file, an installer's type, and
    // would be refused after it was sent.
    mimeTypes: [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/jpeg',
      'image/png',
      'image/webp',
    ],
  },
  versions: false,
})
