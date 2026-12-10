# @pravahaone/payload-publication

Long-form publications for a Payload 4 site: an issue of a periodical, or
whatever kinds a site names (a book, a course, a report), as a
`publications` document with a cover and a summary,
its text as a tree of `publication-entries` read on the web entry by entry,
`series` that run across issues, and `publication-files` (the ePub the
plugin generates per language when a publication publishes, and the original
edition of a digitized one) behind a wall every document and file carries:
everyone, anyone signed in, or whoever holds a capability a site bundles into
a role of its own. It is a Payload plugin in the shape of the first-party
ones: your app installs it, passes what it holds, and generates
its own types and migrations.

## Install

```sh
pnpm add @pravahaone/payload-publication
```

Each release on GitHub also carries the package's tarball and the
checksums, the other way to install it, as the repository's README says
under
[Install](https://github.com/pravahaone/payload-plugins/blob/main/README.md#install).

The plugin is built on `@pravahaone/payload-content`, which comes with
it: the entries nest through its tree helpers, a publication carries its
SEO tab and a byline names its biographies. `@pravahaone/shared` comes
with both. `payload` is a peer, and so are Payload's own
`@payloadcms/richtext-lexical` and `@payloadcms/translations`: your app's
copies, in the range `peerDependencies` names, at the one version
Payload releases them at and checks at boot.

The module draws nothing: its sections are in `@pravahaone/next/publication`,
the binding to Next.js, so an app that installs the
plugin alone takes none of their libraries.

## Use

```ts
import { buildConfig } from 'payload'

import {
  contentPlugin,
  editorialRecords,
  formBuilder,
  seo,
} from '@pravahaone/payload-content'
import {
  PUBLICATION_KINDS,
  publicationPlugin,
} from '@pravahaone/payload-publication'

// Your app's own rules, written as Payload's ecommerce template writes one.
const hasRole =
  (...roles: string[]) =>
  ({ req }: { req: { user: { roles?: string[] } | null } }) =>
    Boolean(req.user?.roles?.some((role) => roles.includes(role)))
const isAdmin = hasRole('admin')
const isEditor = hasRole('admin', 'editor')
const isTrustee = hasRole('admin', 'trustee')

export default buildConfig({
  // ...
  plugins: [
    contentPlugin({
      access: {
        manageAlbums: isEditor,
        manageHeaderAndFooter: isEditor,
        manageForms: isEditor,
        updateLegalDocuments: isAdmin,
        managePages: isEditor,
        managePosts: isEditor,
        manageRedirects: isEditor,
        manageTags: isEditor,
        addPhotos: isEditor,
        publishContent: isEditor,
        manageLegalDocuments: isAdmin,
        authorPosts: isEditor,
        reindexSearch: isAdmin,
      },
      notify: { legal: () => [] },
    }),
    editorialRecords({ access: { write: isEditor } }),
    formBuilder,
    seo,
    publicationPlugin({
      access: {
        managePublicationFiles: isEditor,
        managePublications: isEditor,
        readRestrictedPublications: isTrustee,
        deletePublicationFiles: isAdmin,
      },
      kinds: [
        ...PUBLICATION_KINDS,
        { label: 'Book', value: 'book' },
        { label: 'Report', value: 'report' },
      ],
      epub: { book: { locales: ['en'] }, report: false },
    }),
  ],
})
```

The plugin installs its four collections, registers the ePub task with
your app's jobs, and merges its panel strings under the `publication`
translation namespace, each string overridable from
`config.i18n.translations`. It runs after content
(`PLUGIN_ORDER.onContent`); a collection its fields point at (`slugs`)
that no plugin adds is named at boot.
Nothing is read from the environment.

After installing, generate your app's types and a migration:

```sh
pnpm payload generate:types
pnpm payload migrate:create
```

No migration ships in the package.

## Jobs

| Task                      | Queue     | When                                                                         |
| ------------------------- | --------- | ---------------------------------------------------------------------------- |
| `publicationGenerateEpub` | `default` | Queued as a publication changes, once for each language its ePub is made in. |

Payload runs a task only when your app runs its job queue: `GET
/api/payload-jobs/run` on a schedule, which also queues the scheduled
tasks, with `allQueues=true` where messaging's `mail` queue is in use.
Payload's run endpoint admits only the panel's users by default, so a cron
that calls it needs `jobs.access.run` (a secret it sends, checked there).

## Options

Every option but `access` is optional; the default is what an
unconfigured app gets.

| Option                                                                                                           | Type                                   | Default                           | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------------------------- | -------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `access.managePublications`, `.managePublicationFiles`, `.deletePublicationFiles`, `.readRestrictedPublications` | `({ req }) => boolean`                 | required                          | Your app's staff permissions: who manages publications, their entries and series (and reads them all, published or not), who adds and replaces their files, who removes a file, and who reads the publications marked restricted; anyone signed in reads those marked for members. A Pravaha site passes `fromRoles(PUBLICATION_PERMISSIONS)`.                                                                                                                                                                                                    |
| `basePath`                                                                                                       | `string`                               | `/publications`                   | The site path the reader's pages are mounted under, which the search and listing entries link to and, under Pravaha, the plugin reserves.                                                                                                                                                                                                                                                                                                                                                                                                         |
| `byline.publications`, `byline.entries`                                                                          | `'linked' \| 'printed' \| 'mixed'`     | `'linked'`                        | How a publication and an entry credit their authors: `linked`, each a biography (`byline`); `printed`, names typed as they are printed (`printedByline`), with no record behind them; `mixed`, both, the printed after the linked. The mode decides which fields the collection has; neither is required. The ePub's creators and a chapter's byline read both. Where both are `printed` your app needs no biographies collection.                                                                                                                |
| `epub`                                                                                                           | `Record<kind, boolean \| { locales }>` | every kind, every language        | Which kinds of publication get a generated ePub, and in which site languages, by a kind's `value`: `true` for all, `false` for none, `{ locales: ['en'] }` for some. A key that names no kind is refused at boot. A publication that keeps its original edition as the download generates none whatever its kind.                                                                                                                                                                                                                                 |
| `kinds`                                                                                                          | `PublicationKind[]`                    | `PUBLICATION_KINDS`: `periodical` | The kinds a publication may be, in place of the plugin's own, each `{ label, value }`; the first is a new publication's. The value is stored as text and checked against the list, so the list changes without a migration; a stored value no longer listed is shown as it is and refused on the next save. A label is a plain string, or a key of the `publication` namespace your app words in `config.i18n.translations`; the reader takes the page message `publication.kind.<value>` where the site's messages have one, else a plain label. |
| `files.staticDir`                                                                                                | `string`                               | Payload's, `publication-files/`   | Where local storage keeps the downloads, outside `public/`: they are served through Payload's file route, which runs the wall, never as static assets.                                                                                                                                                                                                                                                                                                                                                                                            |
| `overrides.publications`, `overrides.entries`, `overrides.series`, `overrides.files`                             | `CollectionOverride`                   | none                              | `({ defaultCollection }) => CollectionConfig`, as Payload's ecommerce plugin takes: the plugin's own collection in, as your app would have it out, its fields, hooks and the rest merged by your app. The slug stays.                                                                                                                                                                                                                                                                                                                             |
| `slugs.media`, `slugs.users`, `slugs.biographies`                                                                | `string`                               | `media`, `users`, `biographies`   | Your app's collections the plugin reaches for and never touches: the upload collection a cover comes from, the auth collection `authors` name, the biographies a byline names (not asked for where every `byline` mode is `printed`).                                                                                                                                                                                                                                                                                                             |

## What an app reads

`publicationOptions(payload)` is the resolved options and
`epubLocalesOf(payload, publication)` the languages a publication's ePub
is generated in; `PUBLICATION_PATHS` the site path the reader occupies by
default; `PUBLICATION_PERMISSIONS` what a Pravaha site passes to
`fromRoles`; `PUBLICATION_KINDS` the kinds a publication may be where
your app names none; `PROVENANCE`,
`FILE_KINDS` and `ACCESS_VALUES` the vocabularies of the fields;
`GENERATE_EPUB_TASK` the task's slug. `publicationSearchable(basePath)`
and `publicationListable(basePath)` are what the plugin writes to
content's search and listing registries, for an app that runs its own.

## Subpaths

| Import                                                       | Runs in | Holds                                                                                                                                                                                                                                 |
| ------------------------------------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@pravahaone/payload-publication`                            | server  | `publicationPlugin`, the options, the paths, the vocabularies, the slugs                                                                                                                                                              |
| `@pravahaone/payload-publication/types`                      | either  | `Publication`, `PublicationEntry`, `Series`, `PublicationFile`, `Biography`, `Media`: your app's generated types where it has them, the plugin's fallbacks where not                                                                  |
| `@pravahaone/payload-publication/options`                    | server  | The options as the plugin resolved them (`publicationOptions`) and their types, without the rest of the plugin                                                                                                                        |
| `@pravahaone/payload-publication/roles`                      | either  | The capability each decision answers under Pravaha's roles (`PUBLICATION_PERMISSIONS` is the root's too)                                                                                                                              |
| `@pravahaone/payload-publication/lib`                        | either  | The pure helpers: `buildEpub`, `richTextToXhtml`, `extractHeadings`, `entryTree`, `flattenTree`, `publicationPath`                                                                                                                    |
| `@pravahaone/payload-publication/messages`                   | either  | `publicationMessages(locale)`: the site tier's next-intl strings, also shipped as JSON in `messages/`                                                                                                                                 |
| `@pravahaone/payload-publication/server`                     | server  | The readers, run as the request's user with the wall enforced: `readPublications`, `readPublication`, `readEntries`, `readEntry`, `readDownload`, `readSeriesParts`, `neighbors`, `ancestors`                                         |
| `@pravahaone/payload-publication/translations/languages/all` | either  | The panel's strings by Payload's language code (`translations`), each a Payload `Language`, and their types for an app's `useTranslation`, `PublicationTranslations` and `PublicationTranslationKeys`                                 |
| `@pravahaone/payload-publication/translations/languages/*`   | either  | One language's table (`enTranslations`, `esTranslations`, …) and its `Language` (`en`, `es`, …), to extend or reword as Payload's i18n documentation does its own; Hindi's table has no `Language` until Payload's panel speaks Hindi |

The sections in `@pravahaone/next/publication` reach the plugin only through
the entries above, never by a relative path, so the registry can carry one
to a site as a file; there is no `./client/react`, since no section
makes a request of its own: the download is a link to Payload's file
route.

## In any app

The plugin asks the platform for nothing: a Pravaha site passes
its permissions as any app does, and core registers the rest for it: the
capabilities, the roles, the reader's path, deny-by-default access and the files among
the private uploads. The plugin writes what the search and the listings
may show, and the wall the index reads by, to content's registries.
`dev/payload.config.ts` in the source tree is an app of its own accounts
and uploads with the content module, and `dev/standalone.config.ts` the
content plugin alone beside this one: kinds of its own, one's ePub
switched off and another's limited to a language, the reader moved, one
collection overridden; their suites are what the shape is held to.

## Beside other access plugins

The plugin's rules are its collections' and fields' own `access`: a
publication is read through the wall it names, and its files are their
keepers'. A plugin that replaces a collection's `access` wholesale, as
`@shefing/authorization` does, wipes them on an app that installs both, and
silently: the site still boots, and anyone reads what was private. One that
composes with the access already there by `and`, as `@shefing/abac` and
`@payloadcms/plugin-multi-tenant` do, leaves them standing.

## Documentation

The guide to this plugin is [apps/docs/content/docs/publication.mdx](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/publication.mdx).

## Tested on

The Payload beta the repository builds and tests against, the lowest
the range in `peerDependencies` accepts.

## Development

The package is built with `swc` for JavaScript and `tsc` for declarations
into `dist/`, which is what the tarball carries beside `messages/`; in
the workspace every subpath resolves to `src/`. `pnpm build`, `pnpm check`
(the fallback against the dev config's generated file, then the types
against that file, then against no generated file at all:
`src/types.fallback.ts` is what stands in), `pnpm test:unit` (the ePub
package, structurally and, when `EPUBCHECK_JAR` names an `epubcheck` jar,
against EPUB 3), `pnpm test:int` (needs Postgres; see
`vitest.int.config.ts`). `pnpm generate:types` writes
`dev/payload-types.ts`, which is not committed; `pnpm generate:fallback`
derives `src/types.fallback.ts` from it after the module's collections
change. The `dev/` Payload apps, the scripts and the suites are not
published.

## License

MIT; see the repository's `LICENSE`.
