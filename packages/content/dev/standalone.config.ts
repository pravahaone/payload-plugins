import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig, type Field } from 'payload'

import {
  contentPlugin,
  editorialRecords,
  formBuilder,
  seo,
  type EditorialRecordsOptions,
} from '../src'

const dirname = path.dirname(fileURLToPath(import.meta.url))

// Every signed-in user of this app holds every permission.
const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)

/**
 * The slugs of every collection and global the plugin installs or reads,
 * renamed: the plugin's own, the records, the form builder's forms, the
 * globals, and the app's upload and auth collections.
 */
const slugs = {
  albumPhotos: 'gallery-photos',
  albums: 'galleries',
  biographies: 'people',
  facilities: 'amenities',
  footer: 'colophon',
  formSubmissions: 'inquiries',
  forms: 'inquiry-forms',
  glossary: 'terms',
  header: 'masthead',
  legalDocuments: 'policies',
  media: 'uploads',
  pages: 'sections',
  places: 'sites',
  posts: 'stories',
  quotes: 'sayings',
  timelineEntries: 'milestones',
  tags: 'subjects',
  users: 'accounts',
}

/** The records' options, with one collection overridden. */
const records = {
  access: { write: signedIn },
  overrides: {
    places: ({ defaultCollection }) => ({
      ...defaultCollection,
      admin: { ...defaultCollection.admin, group: 'Standalone' },
      fields: [
        ...defaultCollection.fields,
        { name: 'appField', type: 'text' } as Field,
      ],
    }),
  },
} satisfies EditorialRecordsOptions

/**
 * An app with `contentPlugin` alone, without the plugins `content()` adds
 * beside it: no closing plugin, so no registries, and no environment
 * variable. The app brings its upload and auth collections, the form
 * builder the form block points at, and the SEO plugin the pages use; the
 * redirects plugin, which reads the registries, stays out. One record
 * collection is overridden and every slug is renamed. It shares the
 * package's database with `payload.config.ts` under its own Postgres
 * schema, so the two configs never push over each other.
 */
export default buildConfig({
  admin: { user: slugs.users },
  collections: [
    {
      slug: slugs.media,
      fields: [{ name: 'alt', type: 'text' }],
      upload: { staticDir: path.resolve(dirname, 'media') },
    },
    {
      slug: slugs.users,
      auth: true,
      fields: [{ name: 'name', type: 'text' }],
    },
  ],
  db: postgresAdapter({
    idType: 'uuidv7',
    migrationDir: path.resolve(dirname, 'migrations'),
    pool: {
      connectionString:
        process.env.PRAVAHA_CONTENT_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_content',
    },
    push: true,
    schemaName: 'standalone',
  }),
  editor: lexicalEditor(),
  plugins: [
    contentPlugin({
      access: {
        manageAlbums: signedIn,
        manageHeaderAndFooter: signedIn,
        manageForms: signedIn,
        updateLegalDocuments: signedIn,
        managePages: signedIn,
        managePosts: signedIn,
        manageRedirects: signedIn,
        manageTags: signedIn,
        addPhotos: signedIn,
        publishContent: signedIn,
        manageLegalDocuments: signedIn,
        authorPosts: signedIn,
        reindexSearch: signedIn,
      },
      notify: { legal: () => [] },
      // The app's own field and hook on the posts, beside the plugin's.
      overrides: {
        posts: ({ defaultCollection }) => ({
          ...defaultCollection,
          fields: [
            ...defaultCollection.fields,
            { name: 'reviewedBy', type: 'text' },
          ],
          hooks: {
            ...defaultCollection.hooks,
            beforeChange: [
              ...(defaultCollection.hooks?.beforeChange ?? []),
              ({ data }) => ({
                ...data,
                reviewedBy: data.reviewedBy?.trim() || null,
              }),
            ],
          },
        }),
      },
      albums: { staticDir: path.resolve(dirname, 'album-photos') },
      glossary: true,
      preview: { secret: 'standalone-preview' },
      records,
      slugMap: slugs,
    }),
    // The records are a plugin of their own; an app installs it beside the
    // content plugin with the same options, as `content()` does, and it
    // takes its slugs from the content plugin's `slugMap`.
    editorialRecords(records),
    formBuilder,
    seo,
  ],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-content-standalone',
  telemetry: false,
  typescript: {
    // Types are generated from `payload.config.ts`; this config is booted by
    // the integration suite and generates nothing.
    autoGenerate: false,
    outputFile: path.resolve(dirname, 'standalone-types.ts'),
  },
})
