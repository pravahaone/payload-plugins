import type { CollectionConfig } from 'payload'

import { accessField, can, canFiles, readByAccessNoDrafts } from '../access'
import { copyAccess } from '../hooks/copy-access'
import type { ResolvedPublicationOptions } from '../options'
import { FILES_SLUG, PUBLICATIONS_SLUG } from '../slugs'
import { groupLabel, tr } from '../translations/labels'

/** Where the file came from. */
export const FILE_KINDS = [
  { label: tr('publication:files.kindEpub'), value: 'epub' },
  { label: tr('publication:files.kindOriginal'), value: 'original' },
] as const

/**
 * The downloads: the ePub the plugin generates per language, and the
 * original file of a digitized edition. A private upload collection, never
 * `media`: `media` serves the public site to everyone, and these files are
 * read only through Payload's own file route, which runs the wall on every
 * request. The `access` value is the publication's, copied on save, so the
 * file route decides on the file alone.
 */
export const files = ({
  files: { staticDir },
}: ResolvedPublicationOptions): CollectionConfig => ({
  slug: FILES_SLUG,
  access: {
    create: canFiles,
    // A file is what readers downloaded and what an edition is: removing
    // one is a permission of its own.
    delete: can('deletePublicationFiles'),
    read: readByAccessNoDrafts,
    update: canFiles,
  },
  admin: {
    defaultColumns: ['filename', 'publication', 'kind', 'locale', 'updatedAt'],
    description: tr('publication:files.collectionDescription'),
    group: groupLabel,
    useAsTitle: 'filename',
  },
  hooks: {
    beforeChange: [copyAccess],
  },
  upload: {
    // Payload's own directory, the slug beside the working directory,
    // unless the site names one; either way outside `public/`.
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
