# @pravahaone/payload-publication

A Payload plugin for long publications, such as an issue of a periodical,
a book or a report. Readers read them on the web one entry at a time, or
download an ePub.

- A `publications` collection with a kind, a cover, a summary and a byline
- A `publication-entries` collection: the text as a tree of articles, chapters or lessons
- A `series` collection for parts that run across issues
- A `publication-files` collection for downloads, kept private
- An ePub generated per language when a publication is published
- Who may read each publication (everyone, anyone signed in, or a restricted group), applied to its entries, files and search results

## Install

```sh
pnpm add @pravahaone/payload-publication
```

Each release on GitHub also carries the package's tarball and checksums.
The repository's README explains how to
[install from them](https://github.com/pravahaone/payload-plugins/blob/main/README.md#install).

`payload`, `@payloadcms/richtext-lexical` and `@payloadcms/translations` are
peer dependencies, so the plugin uses your app's copies. Keep Payload's
packages at the same version. `@pravahaone/payload-content` is installed
with the plugin.

## Use

The plugin needs the content plugin in your config, and your app's upload
(`media`) and auth (`users`) collections.

```ts
import { buildConfig } from 'payload'

import { content } from '@pravahaone/payload-content'
import { publicationPlugin } from '@pravahaone/payload-publication'

// Your app's own rules: here, by the `roles` on each user.
const hasRole =
  (...roles: string[]) =>
  ({ req }: { req: { user: { roles?: string[] } | null } }) =>
    Boolean(req.user?.roles?.some((role) => roles.includes(role)))

export default buildConfig({
  // ...collections including `media` and `users`
  plugins: [
    ...content(contentOptions), // see the content plugin's README
    publicationPlugin({
      access: {
        managePublications: hasRole('admin', 'editor'),
        managePublicationFiles: hasRole('admin', 'editor'),
        deletePublicationFiles: hasRole('admin'),
        readRestrictedPublications: hasRole('admin', 'trustee'),
      },
    }),
  ],
})
```

Then generate your app's types and create a migration:

```sh
pnpm payload generate:types
pnpm payload migrate:create
```

No migration ships in the package. When a release also moves data, its
changelog entry gives the SQL. Add it at the end of the `up` function that
`migrate:create` writes, with ``db.execute(sql`…`)``.

The ePub is made by a Payload job, so your app must run its job queue. See
[Offer an ePub](https://pravahaone.github.io/payload-plugins/docs/publication#offer-an-epub).

## Options

`access` is required. Every other option is optional. The plugin reads
nothing from the environment.

| Option                                                                                                           | Type                                   | Default                           | Description                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------- | -------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `access.managePublications`, `.managePublicationFiles`, `.deletePublicationFiles`, `.readRestrictedPublications` | `({ req }) => boolean`                 | required                          | Who does the staff work, and who reads restricted publications. Each one is described in [Decide who may read a publication](https://pravahaone.github.io/payload-plugins/docs/publication#decide-who-may-read-a-publication). A Pravaha site passes `createRolePermissions(PUBLICATION_PERMISSIONS)`. |
| `kinds`                                                                                                          | `PublicationKind[]`                    | `PUBLICATION_KINDS`: `periodical` | The kinds a publication can be, each `{ label, value }`, with `numbered: true` to number its entries (`1`, `1.1`). Replaces the plugin's list. The first is the default for a new publication.                                                                                                         |
| `epub`                                                                                                           | `Record<kind, boolean \| { locales }>` | every kind, every language        | Which kinds get a generated ePub, by kind `value`: `true` for every language, `false` for none, `{ locales: ['en'] }` for some. A key that names no kind stops the app at start-up.                                                                                                                    |
| `byline.publications`, `byline.entries`                                                                          | `'linked' \| 'printed' \| 'mixed'`     | `'linked'`                        | How authors are credited: `linked` to biographies (`byline`), `printed` as typed names (`printedByline`), or `mixed`, both. With both set to `printed`, your app needs no biographies collection.                                                                                                      |
| `basePath`                                                                                                       | `string`                               | `/publications`                   | The path your reader pages are under. Search results and listings link to it.                                                                                                                                                                                                                          |
| `files.staticDir`                                                                                                | `string`                               | Payload's, `publication-files/`   | Where local storage keeps the downloads. Keep it outside `public/`: files are served only through Payload's file route, which checks who may read them.                                                                                                                                                |
| `overrides.publications`, `overrides.entries`, `overrides.series`, `overrides.files`                             | `CollectionOverride`                   | none                              | `({ defaultCollection }) => CollectionConfig`, as in Payload's ecommerce plugin. Return the collection with your changes. The slug cannot change.                                                                                                                                                      |
| `slugMap.media`, `slugMap.users`, `slugMap.biographies`                                                          | `string`                               | `media`, `users`, `biographies`   | Your upload collection for covers, your auth collection for `authors`, and the biographies a byline links to. The biographies collection comes from the content plugin's `editorialRecords`.                                                                                                           |
| `disabled`                                                                                                       | `boolean`                              | `false`                           | Adds the collections, fields and ePub task alone, so the database schema stays the same, and no ePub is queued or generated. Who may read what, the hooks of the plugin's own collections, and the links to the reader from search, listings, pages and posts still apply.                             |

## Example

Add a book, a course and a report beside the plugin's `periodical`, with an
English-only ePub for courses and none for reports. This is from the
plugin's test app:

```ts
import {
  PUBLICATION_KINDS,
  publicationPlugin,
} from '@pravahaone/payload-publication'

publicationPlugin({
  access,
  basePath: '/library',
  kinds: [
    ...PUBLICATION_KINDS,
    { label: 'Book', value: 'book' },
    { label: 'Course', value: 'course' },
    { label: 'Report', value: 'report' },
  ],
  epub: { course: { locales: ['en'] }, report: false },
})
```

## With other plugins

- **Content** (`@pravahaone/payload-content`) is required. Entries nest
  with its tree helpers, a publication has its SEO tab, and a byline links
  to its biographies. Publications and entries are added to its search and
  listings. Each plugin sets its own place in the order, so the order of the
  `plugins` list does not matter.
- **Access plugins.** Who may read a publication is its collections' own
  `access`. A plugin that replaces a collection's `access`, as
  `@shefing/authorization` does, removes it without an error, and
  restricted publications become readable. A plugin that adds its rules
  with `and`, as `@shefing/abac` and `@payloadcms/plugin-multi-tenant` do,
  keeps them.

## Tested on

Payload `4.0.0-beta.15`. The peer range is
`>=4.0.0-beta.15 <4.0.0-canary || >=4.0.0-rc.0 <5`.

## Limits

- The plugin has no reader pages or components. Your app builds the
  reader, its contents, navigation and download link.
- The ePub embeds no fonts. It uses the reading app's.
- After an entry changes, the publication's ePub is withheld until the
  next one is generated. An entry moved to another publication does this
  to both publications.
- An entry has one address in every language: its `slug` and `path` are
  not localized. Localizing them later would move every stored address.
- No publication may take the slug `series` or `page`: the series pages and
  the further pages of the publications list use them.
- For an entry with a pending draft, a new order reaches the site when that
  entry is published.

## Documentation

- [Guide](https://pravahaone.github.io/payload-plugins/docs/publication)
- [Guide source](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/publication.mdx)

## Development

`pnpm build` builds `dist/` with `swc`, and the type declarations with
`tsc`. In the workspace, every subpath resolves to `src/`.

| Command                  | What it does                                                                                             |
| ------------------------ | -------------------------------------------------------------------------------------------------------- |
| `pnpm check`             | Checks that `src/types.fallback.ts` is current, then the types with and without the generated types      |
| `pnpm test:unit`         | Runs the unit tests. With `EPUBCHECK_JAR` set to an `epubcheck` jar, also checks the ePub against EPUB 3 |
| `pnpm test:int`          | Runs the integration tests; needs PostgreSQL (see `vitest.int.config.ts`)                                |
| `pnpm generate:types`    | Writes `dev/payload-types.ts`, which is not committed                                                    |
| `pnpm generate:fallback` | Writes `src/types.fallback.ts` from it, after a collection changes                                       |

`dev/payload.config.ts` is a test app with the content plugin.
`dev/standalone.config.ts` adds kinds of its own, moves the reader and
overrides a collection. The `dev/` apps, the scripts and the tests are not
published.

## License

MIT. See the repository's `LICENSE.md`.
