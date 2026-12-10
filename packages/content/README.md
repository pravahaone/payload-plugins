# @pravahaone/payload-content

Editorial content for a Payload 4 site: `pages` built from blocks in a
tree with a stored path, `posts` of several kinds under `tags`,
`legal-documents` with a version that triggers re-acceptance, the
`header` and `footer` globals with a mega menu, notices and a promo
card, a quick-search endpoint, and the redirects, SEO and form-builder
integrations a site needs. Beside the plugin, a site tier for a Next.js
app: the header and footer, rich text, the blocks, heros and listing
views, the search UI and the staff bar, built on a headless tier of
providers and hooks. It is a Payload plugin in the shape of the
first-party ones: your app installs it, passes what it holds,
and generates its own types and migrations.

## Install

```sh
pnpm add @pravahaone/payload-content
```

Each release on GitHub also carries the package's tarball and the
checksums, the other way to install it, as the repository's README says
under
[Install](https://github.com/pravahaone/payload-plugins/blob/main/README.md#install).

The plugin depends on `@pravahaone/payload-fields` for the link, address
and phone fields, on `@pravahaone/shared` for its Payload-free utilities,
and on `@pravahaone/payload-messaging` for the mail renderers; all come
with it. `payload` is a peer, and so are Payload's own
`@payloadcms/plugin-form-builder`, `@payloadcms/plugin-redirects`,
`@payloadcms/plugin-search`, `@payloadcms/plugin-seo`,
`@payloadcms/richtext-lexical`, `@payloadcms/transformer-sharp`,
`@payloadcms/translations` and `@payloadcms/ui`: your app's copies,
in the range `peerDependencies` names, at the one version Payload
releases them at and checks at boot. `next` and `next-intl` are optional
peers, needed by the page tier alone.

The module's sections are in `@pravahaone/next/content`, the binding to
Next.js, so an app that installs the plugin alone
takes none of their libraries.

## Use

```ts
import { buildConfig } from 'payload'

import {
  contentPlugin,
  editorialRecords,
  formBuilder,
  seo,
  type Permission,
} from '@pravahaone/payload-content'

// Your app's own rules, written as Payload's ecommerce template writes one:
// here, users whose `roles` hold one of these.
const hasRole =
  (...roles: string[]): Permission =>
  ({ req }) =>
    Boolean(
      req.user &&
      'roles' in req.user &&
      Array.isArray(req.user.roles) &&
      req.user.roles.some((role) => roles.includes(String(role))),
    )
const isAdmin = hasRole('admin')
const isEditor = hasRole('admin', 'editor')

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
      notify: { legal: () => ['legal@example.org'] },
      preview: { secret: process.env.PREVIEW_SECRET },
      slugs: { pages: 'sections', places: 'sites' },
    }),
    editorialRecords({ access: { write: isEditor } }),
    formBuilder,
    seo,
  ],
})
```

The plugin installs `pages`, `posts`, `tags`, `legal-documents`,
`albums` and `album-photos`, the `header` and `footer` globals and the
`/api/quick-search` and `/api/form-suggestions` endpoints,
and merges its panel strings under the `content` translation namespace,
each string overridable from `config.i18n.translations`. The form block
points at `@payloadcms/plugin-form-builder`'s `forms`, the pages carry
`@payloadcms/plugin-seo`'s meta tab, and the editorial records
(biographies, places, facilities, timeline entries and quotes) are a plugin of
their own,
`editorialRecords`, installed beside it, which takes its slugs from the
content plugin's. Every collection and global is installed under your
app's slug where `slugs` gives one, and everything the plugin reads goes
through that map. Nothing
is read from the environment: an app passes its preview secret as
`preview: { secret: process.env.PREVIEW_SECRET }`.

Once every plugin has run, the plugin widens every link and every
"addressed" relationship to the collections that have a site path
(`registerAfterPlugins`), so a menu row or a button can point at whatever
another plugin registered as listable. This is by design, not a
leftover: a link field lists `pages` and `posts` in its config and more
at boot.

After installing, generate your app's types and a migration:

```sh
pnpm payload generate:types
pnpm payload migrate:create
```

No migration ships in the package.

## Jobs

| Task                              | Queue     | When                                                                                                                                                       |
| --------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `contentDeleteExpiredSubmissions` | `default` | Daily at 03:30: deletes the submissions their forms keep no longer.                                                                                        |
| `contentRefreshLegalDocuments`    | `default` | With `legal.policy` only, hourly at :20: drafts anew a published legal document that states a value since changed, and mails whoever keeps the legal text. |

Payload runs a task only when your app runs its job queue: `GET
/api/payload-jobs/run` on a schedule, which also queues the scheduled
tasks, with `allQueues=true` where messaging's `mail` queue is in use.
Payload's run endpoint admits only the panel's users by default, so a cron
that calls it needs `jobs.access.run` (a secret it sends, checked there).

## Options

Every option but `access` and `notify` is optional; the default is what
an unconfigured app gets.

| Option                                                                                                                                                                                                                                                  | Type                                                            | Default                                              | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `access.managePages`, `.managePosts`, `.authorPosts`, `.publishContent`, `.manageTags`, `.manageForms`, `.manageRedirects`, `.manageHeaderAndFooter`, `.updateLegalDocuments`, `.manageLegalDocuments`, `.manageAlbums`, `.addPhotos`, `.reindexSearch` | `({ req }) => boolean`                                          | required                                             | Your app's staff permissions, one per kind of work. An author changes the posts they are listed on whatever they say. Publishing a page, a post, an album or a legal document, and an editorial record where `content()` installs them, is `publishContent`'s, gated on `_status` as Payload's drafts document: without it one saves drafts, and neither changes nor removes a published one. A Pravaha site passes `fromRoles(CONTENT_PERMISSIONS)`.                                                                                                        |
| `access.audiences`, `access.inAudience`                                                                                                                                                                                                                 | `(config) => Audience[]`, `({ audience, req }) => boolean`      | none                                                 | The groups an album or a photo may be walled to besides `public` and `member`, and whether the request's person is in one. A Pravaha site spreads `audiencesByRoles` beside its permissions.                                                                                                                                                                                                                                                                                                                                                                 |
| `notify.legal`                                                                                                                                                                                                                                          | `({ payload, req }) => string[]`                                | required                                             | Who is told, by address, that a published legal document no longer says what is so; `() => []` tells nobody. A Pravaha site passes `holdersOf(CONTENT_PERMISSIONS.updateLegalDocuments)`.                                                                                                                                                                                                                                                                                                                                                                    |
| `overrides.pages`, `overrides.posts`, `overrides.tags`, `overrides.legalDocuments`, `overrides.albums`, `overrides.albumPhotos`                                                                                                                         | `RecordCollectionOverride`                                      | none                                                 | `({ defaultCollection }) => CollectionConfig`, as Payload's ecommerce plugin and the reservation plugin take: the plugin's own collection in, as your app would have it out, a field or a hook added by spreading the plugin's own (`fields: [...defaultCollection.fields, { name: 'reviewedBy', type: 'text' }]`). What the override returns is the collection: one that drops a field or a hook the plugin set loses what it did. The slug stays; a renamed one is refused at boot. The editorial records' are `records.overrides`; the globals take none. |
| `revalidate`                                                                                                                                                                                                                                            | `{ path(path), tag(tag) }`                                      | none                                                 | How your app refreshes what it cached of a page that changed: the plugin works out the paths, in every locale, and the tags, and calls these. None purges nothing. A Next.js app passes `nextRevalidate` from `@pravahaone/next/revalidate`.                                                                                                                                                                                                                                                                                                                 |
| `albums.staticDir`                                                                                                                                                                                                                                      | `string`                                                        | Payload's own, the slug beside the working directory | Where the album photos are kept when no storage adapter claims them. Keep it outside anything the site serves as it is: a photo is read only through the file route and its wall.                                                                                                                                                                                                                                                                                                                                                                            |
| `albums.transformer`                                                                                                                                                                                                                                    | `boolean`                                                       | `true`                                               | Whether the module adds a Sharp transformer over the album photos (re-encoded without their metadata, their variants made). Off only where your app's own transformer drives them.                                                                                                                                                                                                                                                                                                                                                                           |
| `byline.posts`                                                                                                                                                                                                                                          | `'linked' \| 'printed' \| 'mixed'`                              | `'linked'`                                           | How a post credits its authors: `linked`, each a biography (`byline`); `printed`, names typed as they are shown (`printedByline`), with no record behind them; `mixed`, both, the printed names after the linked ones. The mode decides which fields the post has; neither is required. A site that keeps no biographies takes `printed`. `bylineNames` and `formatByline` from `./lib` read either. Changing it adds or drops a field, so it takes a migration.                                                                                             |
| `captcha.verify`                                                                                                                                                                                                                                        | `(token, action) => Promise<{ ok, reason? }>`                   | none                                                 | Your app's captcha check on a form submission from a visitor who is not signed in, given the token and the action `form`; `ok: false` refuses. None: the challenge is not enforced. A Pravaha site passes `turnstileCaptcha(…).verify` from `@pravahaone/core/captcha`, Turnstile on `TURNSTILE_SECRET_KEY`.                                                                                                                                                                                                                                                 |
| `legal.policy`                                                                                                                                                                                                                                          | `(config) => { features, values }`                              | none                                                 | What a legal text may promise and cover, by name: each value a setting decides, each feature a setting turns on and the document types that must cover it. With it the legal documents carry feature tags, fill the values at each save and check their text against both; without it, none of these. A Pravaha site passes `policyOf` from `@pravahaone/core/plugin`.                                                                                                                                                                                       |
| `reservedPathOwner`                                                                                                                                                                                                                                     | `(config, path) => string \| undefined`                         | none                                                 | The module serving a site path your app keeps for it, by name: a page or a redirect cannot take that path. None reserves the module's own paths alone. A Pravaha site passes `reservedPathOwner` from `@pravahaone/core/plugin`.                                                                                                                                                                                                                                                                                                                             |
| `site.identity`                                                                                                                                                                                                                                         | `(payload, locale) => Promise<{ name?, description?, image? }>` | none                                                 | The site's identity in a language, which a page's title, description and share image fall back to; the SEO title generator writes the name after a document's title. None, or a read that fails: the title alone, no description, no default image. A Pravaha site passes `siteIdentityOf` from `@pravahaone/core/plugin`.                                                                                                                                                                                                                                   |
| `map`                                                                                                                                                                                                                                                   | `{ style?, darkStyle? }`                                        | OpenFreeMap's Positron and its dark style            | The listing block's base map: a style URL, and a dark one; a dark style of the default's comes only with the default style, and `darkStyle: null` draws none.                                                                                                                                                                                                                                                                                                                                                                                                |
| `preview.secret`                                                                                                                                                                                                                                        | `string`                                                        | none                                                 | The secret a preview link carries and the preview route checks, so a draft is shown only to the panel's own link. None: preview links carry no secret and a route that requires one refuses them.                                                                                                                                                                                                                                                                                                                                                            |
| `records`                                                                                                                                                                                                                                               | `EditorialRecordsOptions`                                       | `{}`                                                 | The editorial records' options less their access, which is the module's, and their slugs, which are `slugs`': `overrides`, and `kinds`, your app's kinds of place and of facility (`{ icon, label, value }`, the label a plain string or a `content:` key your app words) in place of `PLACE_KINDS` and `FACILITY_KINDS`. Pass the same to `editorialRecords`.                                                                                                                                                                                               |
| `slugs`                                                                                                                                                                                                                                                 | `Partial<ContentSlugs>`                                         | `CONTENT_SLUGS`                                      | The slug of each collection and global the plugin installs, the forms' among them, and of the two collections it reaches for (`media`, `users`), where your app's differ. `editorialRecords` takes its slugs from here.                                                                                                                                                                                                                                                                                                                                      |

## What an app reads

`contentOptions(payload)` is the resolved options, for a route that
checks the preview secret, and `contentSlugsOf(payload)` the slugs the
collections answer to; `postKindsOf(payload)` (`./server`) is the
kinds a post may be. `CONTENT_BLOCKS` (`contentBlocks(slugs)` under an
app's slugs) and `CONTENT_PATHS` name what the plugin offers and
reserves; `CONTENT_PERMISSIONS` what a Pravaha site passes to `fromRoles`.
The field factories
(`link`, `linkGroup`, `optionalLink`, `social`, `metaGroup`, `metaTab`,
`hero`, `bylineFields`) are for a collection your app composes itself,
`hero` given the slugs, `bylineFields` a byline mode; `redirects`,
`seo` and `formBuilder` are the integrations, configured, for an app to
list beside the plugin.

Content keeps the registries other plugins write to, in the light
`./registries` entry: `registerBlocks`
offers a plugin's blocks in named sets (`page`, `post`, `footer`, `panel`,
or one of its own) and `blockSet` is what a blocks field reads;
`registerListable` and `addListableFilters` declare what the listing block
may show and how a listing narrows (`listableOf`, `listableEntry`,
`viewsFor` read them); `registerListingVariants` names a view's further
looks, which an app draws in its renderers; `registerSearchable` and `registerSearchAccess`
declare what the search index holds and which of its walls a reader
passes (`searchableOf`, `searchAccessPassedBy`). They are kept on
`config.custom`, so a plugin registers in any order, and `content()`'s
closing plugin completes the listing block and checks the block sets once
every other plugin has run.

## Subpaths

| Import                                                   | Runs in | Holds                                                                                                                                                                                                                                                                   |
| -------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@pravahaone/payload-content`                            | server  | `contentPlugin`, the options, the field factories, the redirects rules, the search index plugin                                                                                                                                                                         |
| `@pravahaone/payload-content/records`                    | server  | `editorialRecords`, its options and kinds, `facilityField`, `dateWithPrecisionField`                                                                                                                                                                                    |
| `@pravahaone/payload-content/search`                     | server  | The index and the two queries the palette and the search page run                                                                                                                                                                                                       |
| `@pravahaone/payload-content/registration`               | server  | What an app registering the module with its platform reads: the options, `CONTENT_PATHS`, `legalNudges`, `fillLegalFeatures`, `formRetention`                                                                                                                           |
| `@pravahaone/payload-content/registries`                 | server  | The registries other plugins write to and read back (`registerBlocks`, `registerListable`, `registerSearchable` and their readers), without the rest of the plugin                                                                                                      |
| `@pravahaone/payload-content/preview`                    | server  | `generatePreviewPath` on its own: the preview route's URL for a document                                                                                                                                                                                                |
| `@pravahaone/payload-content/roles`                      | either  | `CONTENT_PERMISSIONS`: the capability that answers each permission, for a Pravaha site's `fromRoles`                                                                                                                                                                    |
| `@pravahaone/payload-content/client`                     | admin   | The panel's row labels, the poster button, the legal policy check and the listing's registry select, by import-map path                                                                                                                                                 |
| `@pravahaone/payload-content/rsc`                        | admin   | The legal documents' two labels, which the panel renders on the server, by import-map path                                                                                                                                                                              |
| `@pravahaone/payload-content/email`                      | server  | The mail looks for the blocks a newsletter body may carry                                                                                                                                                                                                               |
| `@pravahaone/payload-content/types`                      | either  | `Page`, `Post`, `Header`, `Footer`, the block and hero types: your app's generated types where it has them, the plugin's fallbacks where not                                                                                                                            |
| `@pravahaone/payload-content/lib`                        | either  | Pure functions: the site paths (an album's among them), the feed, the search hit and its grouping, the byline's names (`bylineNames`, `formatByline`) and its modes (`bylineMode`), the structured data, the saying a quote's renderer is handed (`Saying`, `sayingOf`) |
| `@pravahaone/payload-content/messages`                   | either  | `contentMessages(locale)`: the site tier's next-intl strings, also shipped as JSON in `messages/`                                                                                                                                                                       |
| `@pravahaone/payload-content/api`                        | browser | The requests: `submitForm`, `exitPreview`, `quickSearch` and `pageSuggestions`, plain functions with no React                                                                                                                                                           |
| `@pravahaone/payload-content/client/react`               | browser | The headless tier: `SiteProvider` and `useSite`, the edit target, `useQuickSearch` and `usePageSuggestions` over `./api`, no markup                                                                                                                                     |
| `@pravahaone/payload-content/server`                     | server  | `contentServer(getPayload)`: the cached readers, the metadata, the feeds and the `Redirects` component a Next.js route mounts; the album readers, per request                                                                                                           |
| `@pravahaone/payload-content/server/listing`             | server  | The listing block's read on its own, for the section that runs it                                                                                                                                                                                                       |
| `@pravahaone/payload-content/server/saying`              | server  | The quote block's read of its record on its own, for the section that runs it                                                                                                                                                                                           |
| `@pravahaone/payload-content/translations/languages/all` | either  | The panel's strings by Payload's language code (`translations`), each a Payload `Language`, and their types for an app's `useTranslation`, `ContentTranslations` and `ContentTranslationKeys`                                                                           |
| `@pravahaone/payload-content/translations/languages/*`   | either  | One language's table (`enTranslations`, `esTranslations`, …) and its `Language` (`en`, `es`, …), to extend or reword as Payload's i18n documentation does its own                                                                                                       |

An app that renamed the collections passes the same `slugs` to
`SiteProvider`, which the links the sections draw read to tell a page from
another document. A section in `@pravahaone/next/content` reaches the plugin
only through the entries above, never by a relative path, so the registry
can carry one to a site as a file; `defineRenderers({ blocks, heros,
listingViews })` is how a site names its own renderers over the
plugin's.

## In any app

The plugin asks the platform for nothing: a Pravaha site passes
its permissions, its policy and its reserved paths as any app does, and
core registers the rest for it. Installed with `content()`, the closing
plugin completes the registries; `contentPlugin` alone offers its own
blocks for each set and has no listing block, which lists what the
modules registered. The albums' walls offer `public`, `member` and
whatever `access.audiences` names, and their photos carry no alt text
unless your app gives them one, as Pravaha's alt-text plugin does. The
module re-encodes the photos with a Sharp transformer of its own
(`pravaha-content-albums`), which strips their metadata and makes their
variants; an app whose own transformer drives them sets
`albums.transformer: false`. A title, a description or a share image falls back
to the identity your app passes (`site.identity`), and further where it
passes none. `dev/payload.config.ts` in the source tree is an app of
its own accounts and uploads with `content()`, and
`dev/standalone.config.ts` the plugin alone under your app's slugs; their
suites are what the shape is held to.

## Beside other access plugins

The plugin's rules are its collections' and fields' own `access`: a draft is
its editors', a page behind an audience is that audience's, and a form's
submissions are staff's. A plugin that replaces a collection's `access`
wholesale, as `@shefing/authorization` does, wipes them on an app that
installs both, and silently: the site still boots, and anyone reads what was
private. One that composes with the access already there by `and`, as
`@shefing/abac` and `@payloadcms/plugin-multi-tenant` do, leaves them
standing.

## Documentation

The guide to this plugin is [apps/docs/content/docs/content.mdx](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/content.mdx).

## Tested on

The Payload beta the repository builds and tests against, the lowest
the range in `peerDependencies` accepts.

## Development

The package is built with `swc` for JavaScript and `tsc` for
declarations into `dist/`, which is what the tarball carries beside
`messages/`; in the workspace every subpath resolves to `src/`. `pnpm
build`, `pnpm check` (that the fallback still matches the dev config's
generated file, then the types against that file, then against no
generated file at all: `src/types.fallback.ts` is what stands in, and a
field the code reads that it lacks fails there),
`pnpm test:unit`, `pnpm test:int` (needs Postgres; see
`vitest.int.config.ts`). `pnpm generate:types` writes
`dev/payload-types.ts`, which is not committed; `pnpm generate:fallback`
derives `src/types.fallback.ts` from it after the module's collections
change. The `dev/` Payload apps, the scripts and the suites are not
published.

## License

MIT; see the repository's `LICENSE`.
