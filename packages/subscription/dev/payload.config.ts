import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig, type Access } from 'payload'

import { messagingPlugin } from '@pravahaone/payload-messaging'
import { profilePlugin } from '@pravahaone/payload-profile'

import { subscriptionPlugin } from '../src'

const dirname = path.dirname(fileURLToPath(import.meta.url))

/** The email domains of the dev app's staff and of its post authors. */
export const STAFF_DOMAIN = '@staff.example'
export const AUTHOR_DOMAIN = '@authors.example'
const at =
  (domain: string) =>
  ({ req }: { req: { user?: unknown } }): boolean =>
    (
      (req.user as { email?: unknown } | null)?.email as string | undefined
    )?.endsWith(domain) ?? false
const isStaff = at(STAFF_DOMAIN)
const isAuthor = at(AUTHOR_DOMAIN)
const nobody = () => false
const authorPosts: Access = (args) => isStaff(args) || isAuthor(args)

/**
 * The app the package develops and generates its types against: the plugin
 * with the profile and messaging plugins, and the tags and posts any app
 * brings. Staff hold every permission but the two no one here holds. The
 * schema comes from Payload's dev push into the package's own database, so a
 * new one needs only to exist.
 */
export default buildConfig({
  collections: [
    {
      slug: 'tags',
      fields: [
        { name: 'title', type: 'text', required: true, localized: true },
        { name: 'slug', type: 'text', required: true, unique: true },
      ],
    },
    {
      slug: 'posts',
      access: {
        create: authorPosts,
        delete: authorPosts,
        // A visitor reads what is published and not for members; a
        // member, what is published; whoever writes posts, the rest.
        read: (args) =>
          authorPosts(args) ||
          (args.req.user
            ? { _status: { equals: 'published' } }
            : {
                and: [
                  { _status: { equals: 'published' } },
                  { membersOnly: { not_equals: true } },
                ],
              }),
        update: authorPosts,
      },
      fields: [
        { name: 'title', type: 'text', required: true, localized: true },
        { name: 'slug', type: 'text', required: true },
        { name: 'content', type: 'richText', localized: true },
        { name: 'membersOnly', type: 'checkbox' },
        {
          name: 'tags',
          type: 'relationship',
          relationTo: 'tags',
          hasMany: true,
        },
      ],
      versions: { drafts: true },
    },
  ],
  db: postgresAdapter({
    idType: 'uuidv7',
    migrationDir: path.resolve(dirname, 'migrations'),
    pool: {
      connectionString:
        process.env.PRAVAHA_SUBSCRIPTION_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_subscription',
    },
    push: true,
  }),
  editor: lexicalEditor(),
  localization: { defaultLocale: 'en', locales: ['en', 'es'] },
  plugins: [
    // Delivery, with nothing to deliver through: a suite that reads mail
    // names the sink on the options it finds on the config.
    messagingPlugin({ site: { name: 'Example Organization' } }),
    profilePlugin({
      access: {
        manageCredentials: isStaff,
        updateUsers: isStaff,
        eraseUsers: isStaff,
        writeUserRecords: isStaff,
        manageUserRecords: isStaff,
        memorializeUsers: isStaff,
        mergeUsers: isStaff,
        readUsers: isStaff,
        reassignUserRecords: isStaff,
      },
      auth: { baseUrl: 'http://localhost:3000' },
    }),
    subscriptionPlugin({
      access: {
        manageIssueRecords: nobody,
        manageSubscribers: isStaff,
        removeSuppressions: nobody,
        readIssues: isStaff,
        resendIssues: isStaff,
      },
      collections: ['posts'],
      currentNoticeVersion: async () => '2.1',
      postalAddress: async () => ({
        addressLines: ['1 River Road', 'Anytown'],
        name: 'Example Organization',
      }),
    }),
  ],
  // A secret rotated out, as Payload keeps one to read what it signed.
  previousSecrets: ['pravaha-subscription-dev-before'],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-subscription-dev',
  serverURL: 'http://localhost:3000',
  telemetry: false,
  typescript: {
    // The generated file augments Payload's `GeneratedTypes`, which is how
    // `src/types.ts` resolves document types inside this package. Nothing
    // under `src/` imports it, so an app's program never sees it and
    // its own augmentation stands alone there.
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
})
