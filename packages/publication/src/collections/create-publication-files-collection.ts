import type { CollectionConfig } from 'payload'

import {
  accessField,
  can,
  canManagePublicationFiles,
  canReadPublicationFiles,
} from '../access'
import { syncAccessFromPublication } from '../hooks/sync-access-from-publication'
import type { ResolvedPublicationOptions } from '../options'
import { FILES_SLUG, PUBLICATIONS_SLUG } from '../slugs'
import { groupLabel, tr } from '../translations/labels'

/** The values of a file's `kind`: a generated ePub or an original edition. */
export const FILE_KINDS = [
  { label: tr('publication:files.kindEpub'), value: 'epub' },
  { label: tr('publication:files.kindOriginal'), value: 'original' },
] as const

/**
 * The `publication-files` collection: the downloads, the ePub the plugin
 * generates per locale and the original file of a digitized publication.
 * An upload collection of its own rather than `media`, which everyone may
 * read: these files are served only through Payload's file route, which
 * checks read access on every request. The `access` value is the
 * publication's, copied on save, so the route decides on the file alone.
 */
export const createPublicationFilesCollection = ({
  files: { staticDir },
}: ResolvedPublicationOptions): CollectionConfig => ({
  slug: FILES_SLUG,
  access: {
    create: canManagePublicationFiles,
    // Deleting a file removes a download readers rely on, so it is a
    // permission of its own.
    delete: can('deletePublicationFiles'),
    read: canReadPublicationFiles,
    update: canManagePublicationFiles,
  },
  admin: {
    defaultColumns: ['filename', 'publication', 'kind', 'locale', 'updatedAt'],
    description: tr('publication:files.collectionDescription'),
    group: groupLabel,
    useAsTitle: 'filename',
  },
  hooks: {
    beforeChange: [syncAccessFromPublication],
  },
  upload: {
    // Without `files.staticDir`, Payload's default: the slug, in the working
    // directory.
    ...(staticDir ? { staticDir } : {}),
    mimeTypes: ['application/epub+zip', 'application/pdf'],
    disableLocalStorage: false,
  },
  fields: [
    {
      name: 'publication',
      type: 'relationship',
      relationTo: PUBLICATIONS_SLUG,
      required: true,
      index: true,
    },
    {
      name: 'kind',
      type: 'select',
      required: true,
      defaultValue: 'original',
      options: [...FILE_KINDS],
    },
    {
      name: 'locale',
      type: 'text',
      admin: {
        condition: (data) => data?.kind === 'epub',
        description: tr('publication:files.localeDescription'),
        readOnly: true,
      },
    },
    {
      name: 'builtFrom',
      type: 'date',
      admin: {
        condition: (data) => data?.kind === 'epub',
        date: { pickerAppearance: 'dayAndTime' },
        description: tr('publication:files.builtFromDescription'),
        readOnly: true,
      },
    },
    accessField({ copied: true }),
  ],
  versions: false,
})
