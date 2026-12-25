# @pravahaone/payload-content

A Payload plugin for a site's editorial content: pages built from blocks,
posts, legal documents, the header and footer, photo albums, forms, search,
redirects and SEO. Other plugins can add blocks, listings and search
entries to it.

It is for Payload 4, which is in beta; the peer range starts at
`4.0.0-beta.15`.

- `pages` in a tree, each with its full path stored, built from blocks
- `posts` of three kinds, filed under nested `tags`, with a byline
- `legal-documents` with versions, and a check of their text against your
  config
- `header` and `footer` globals, with menu panels and notices
- Photo `albums` with access per album and per photo, and a review before
  publishing
- Editorial records: biographies, places, facilities, timeline entries and
  quotes
- A `glossary`, off unless you turn it on: terms an author marks in a text,
  each with a short meaning in every language
- Footnotes, off unless you turn them on: a note written where a text cites
  its source, and numbered for the author
- Payload's form builder, redirects, search and SEO plugins, set up to work
  with the above
- Drafts on every collection, and one permission that decides who publishes

## Install

```sh
pnpm add @pravahaone/payload-content @pravahaone/payload-fields @pravahaone/payload-messaging @payloadcms/plugin-form-builder@beta @payloadcms/plugin-redirects@beta @payloadcms/plugin-search@beta @payloadcms/plugin-seo@beta
```

`payload`, `react` and `react-dom` are peer dependencies, and so are
Payload's `@payloadcms/plugin-form-builder`, `@payloadcms/plugin-redirects`,
`@payloadcms/plugin-search`, `@payloadcms/plugin-seo`,
`@payloadcms/richtext-lexical`, `@payloadcms/transformer-sharp`,
`@payloadcms/translations` and `@payloadcms/ui`. `next`, `next-intl` and
`@tanstack/react-query` are needed only by the code your Next.js pages use.
Your app brings its upload collection (`media`) and its auth collection
(`users`).

## Use

`content()` returns a list of plugins, so spread it:

```ts
import { buildConfig } from 'payload'

import {
  content,
  searchIndex,
  type Permission,
} from '@pravahaone/payload-content'

// Your app's own rules: here, users whose `roles` hold one of these.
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
    ...content({
      access: {
        addPhotos: isEditor,
        authorPosts: hasRole('admin', 'editor', 'author'),
        manageAlbums: isEditor,
        manageForms: isEditor,
        manageHeaderAndFooter: isEditor,
        manageLegalDocuments: isAdmin,
        managePages: isEditor,
        managePosts: isEditor,
        manageRedirects: isEditor,
        manageTags: isEditor,
        publishContent: isEditor,
        reindexSearch: isAdmin,
        updateLegalDocuments: isAdmin,
      },
      notify: { legal: () => ['legal@example.com'] },
      preview: { secret: process.env.PREVIEW_SECRET },
    }),
    searchIndex,
  ],
})
```

`content()` lists `contentPlugin`, a last plugin that completes what
other plugins registered, `editorialRecords`, and the `redirects`, `seo`
and `formBuilder` integrations. Each sets its own order, so the order of
the `plugins` list does not matter.

Then generate your app's types and create a migration:

```sh
pnpm payload generate:types
pnpm payload migrate:create
```

No migration ships in the package. Two tasks run on a schedule, so run
your app's job queue. See [Jobs](https://pravahaone.dev/payload-plugins/docs/content#jobs).

## Options

`access` and `notify` are required. Every other option is optional. The
plugin reads nothing from the environment.

| Option                                                                                                                                                                                                                                                  | Type                                                            | Default                                              | Description                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `access.managePages`, `.managePosts`, `.authorPosts`, `.publishContent`, `.manageTags`, `.manageForms`, `.manageRedirects`, `.manageHeaderAndFooter`, `.updateLegalDocuments`, `.manageLegalDocuments`, `.manageAlbums`, `.addPhotos`, `.reindexSearch` | `({ req }) => boolean`                                          | required                                             | Who may do each kind of work. Each must return `true` or `false`, not a promise. `publishContent` decides who publishes pages, posts, albums, legal documents and editorial records; without it, a person saves drafts only. See [Decide who publishes](https://pravahaone.dev/payload-plugins/docs/content#decide-who-publishes).                                                                           |
| `access.audiences`, `access.inAudience`                                                                                                                                                                                                                 | `(config) => Audience[]`, `({ audience, req }) => boolean`      | none                                                 | The groups an album or a photo can be restricted to besides `public` and `member`, and whether the request's person is in one.                                                                                                                                                                                                                                                                               |
| `notify.legal`                                                                                                                                                                                                                                          | `({ payload, req }) => string[]`                                | required                                             | The email addresses told when a published legal document no longer matches your config. Return `[]` to tell nobody.                                                                                                                                                                                                                                                                                          |
| `overrides.pages`, `overrides.posts`, `overrides.tags`, `overrides.legalDocuments`, `overrides.albums`, `overrides.albumPhotos`, `overrides.glossary`                                                                                                   | `RecordCollectionOverride`                                      | none                                                 | `({ defaultCollection }) => CollectionConfig`, as in Payload's ecommerce plugin. Return the collection with your changes, spreading the plugin's fields and hooks. The slug cannot change. The editorial records take `records.overrides`; the globals take none.                                                                                                                                            |
| `revalidate`                                                                                                                                                                                                                                            | `{ path(path), tag(tag) }`                                      | none                                                 | Called with each path, in every locale, and each tag to refresh when content changes. Without it, nothing is refreshed. In Next.js, call `revalidatePath` and `revalidateTag` from these.                                                                                                                                                                                                                    |
| `albums.staticDir`                                                                                                                                                                                                                                      | `string`                                                        | Payload's own, the slug beside the working directory | Where album photos are stored when no storage adapter handles them. Keep it outside any folder the site serves directly: a photo is read only through Payload's file route and its access rule.                                                                                                                                                                                                              |
| `albums.transformer`                                                                                                                                                                                                                                    | `boolean`                                                       | `true`                                               | Whether the plugin adds a Sharp transformer that re-encodes album photos without their metadata and makes their sizes. Turn it off only if your own transformer handles them.                                                                                                                                                                                                                                |
| `byline.posts`                                                                                                                                                                                                                                          | `'linked' \| 'printed' \| 'mixed'`                              | `'linked'`                                           | How a post credits its authors: `linked` to biographies (`byline`), `printed` as typed names (`printedByline`), or `mixed`, both. Changing it adds or removes a field, so it needs a migration.                                                                                                                                                                                                              |
| `captcha.verify`                                                                                                                                                                                                                                        | `(token, action) => Promise<{ ok, reason? }>`                   | none                                                 | Checks a captcha on a form submission from a visitor who is not signed in. It gets the token and the action `form`, and refuses with `ok: false`. Without it, there is no captcha check.                                                                                                                                                                                                                     |
| `disabled`                                                                                                                                                                                                                                              | `boolean`                                                       | `false`                                              | Whether the plugin adds only its collections, globals and fields. Disabled, it adds no endpoint, start-up check, form mail or hook on another plugin's collection, its two tasks stay registered (form submissions past their keeping are still deleted), and `searchIndex` and `seo` add only their collection and strings. The database schema stays the same, so turning it on or off needs no migration. |
| `footnotes`                                                                                                                                                                                                                                             | `boolean`                                                       | `false`                                              | Whether posts, the text blocks of a page and the entries of the publication plugin offer footnotes. It needs no migration. Remove the footnotes from your texts before you turn it off: a post that has one cannot be published without the option. See [Footnotes](https://pravahaone.dev/payload-plugins/docs/content/footnotes).                                                                          |
| `glossary`                                                                                                                                                                                                                                              | `boolean \| { path }`                                           | `false`                                              | Whether the plugin adds the `glossary` collection. It adds tables, so it needs a migration. See [Glossary](https://pravahaone.dev/payload-plugins/docs/content/glossary).                                                                                                                                                                                                                                    |
| `glossary.path`                                                                                                                                                                                                                                         | `string`                                                        | `'/glossary'`                                        | The path of the glossary page, which no page or redirect can then take.                                                                                                                                                                                                                                                                                                                                      |
| `legal.policy`                                                                                                                                                                                                                                          | `(config) => { features, values }`                              | none                                                 | The values and features your config decides, which legal documents must state and cover. With it, documents fill the values at each save and are checked against both. See [Check legal text against your config](https://pravahaone.dev/payload-plugins/docs/content/legal-documents#check-legal-text-against-your-config).                                                                                 |
| `reservedPathOwner`                                                                                                                                                                                                                                     | `(config, path) => string \| undefined`                         | none                                                 | Names the plugin that serves a path, so no page or redirect can take it. Without it, only the plugin's own paths are reserved.                                                                                                                                                                                                                                                                               |
| `site.identity`                                                                                                                                                                                                                                         | `(payload, locale) => Promise<{ name?, description?, image? }>` | none                                                 | Your site's name, description and share image in a language. A page's title, description and share image fall back to it, and the SEO title adds the name after a document's title. Without it, the title stands alone.                                                                                                                                                                                      |
| `map`                                                                                                                                                                                                                                                   | `{ style?, darkStyle? }`                                        | OpenFreeMap's Positron and its dark style            | The listing block's map style URL, and a dark one. `darkStyle: null` uses one style for both.                                                                                                                                                                                                                                                                                                                |
| `preview.secret`                                                                                                                                                                                                                                        | `string`                                                        | none                                                 | The secret a preview link carries, which your preview route checks. Without it, preview links carry no secret.                                                                                                                                                                                                                                                                                               |
| `records`                                                                                                                                                                                                                                               | `EditorialRecordsOptions`                                       | `{}`                                                 | The editorial records' `overrides`, `kinds` (your kinds of place and facility) and `languages` (what a name in its own script and a quote's original are marked in; none by default, and with none those two fields are not added). Pass the same to `editorialRecords` if you list it yourself.                                                                                                             |
| `slugMap`                                                                                                                                                                                                                                               | `Partial<ContentSlugMap>`                                       | `CONTENT_SLUGS`                                      | Your slug for each collection and global the plugin installs, and for the two it reads (`media`, `users`), where they differ.                                                                                                                                                                                                                                                                                |

## Example

Add a field and a hook to `posts`, as the plugin's standalone test app does.
Spread the plugin's own, so its fields and hooks keep working:

```ts
content({
  // ...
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
})
```

A field you add needs its own migration.

## With other plugins

- **Payload's plugins**: `content()` installs `@payloadcms/plugin-redirects`,
  `@payloadcms/plugin-seo` and `@payloadcms/plugin-form-builder`, set up for
  these collections. `searchIndex` installs `@payloadcms/plugin-search`
  over every collection other plugins register as searchable.
- **Other `@pravahaone` plugins** add blocks, listings and search entries
  through `./registries`, as location and publication do. Reservation adds
  an `event` field to posts and albums.
- **Fields** (`@pravahaone/payload-fields`) is a peer dependency and holds
  the plugin's link, address and SEO fields.
- **Messaging** (`@pravahaone/payload-messaging`) is a peer dependency and
  sends the plugin's mail. It also sends the form builder's own emails,
  with the sender and copies each names, once the submission is saved.
- **Access plugins.** The plugin's access rules are its collections' and
  fields' own `access`. A plugin that replaces a collection's `access`, as
  `@shefing/authorization` does, removes them without an error, and drafts
  and private albums become readable. A plugin that adds its rules with
  `and`, as `@shefing/abac` and `@payloadcms/plugin-multi-tenant` do, keeps
  them.

## Tested on

Payload `4.0.0-beta.15`. The peer range is
`>=4.0.0-beta.15 <4.0.0-canary || >=4.0.0-rc.0 <5`.

## Limits

- The package renders nothing. Your front end renders blocks, heros,
  listing views, the header and the footer.
- Search matches with `like`. It is not a full-text engine.
- A search in one language does not find a document written only in
  another.
- Posts have three kinds: `article`, `announcement` and `report`. There is
  no option to add more.
- No legal text is supplied. The documents are yours to write.
- Album photos have no alt text field unless your app adds one.

## Documentation

- [Guide](https://pravahaone.dev/payload-plugins/docs/content)
- [Guide source](https://github.com/pravahaone/payload-plugins/tree/main/apps/docs/content/docs/content)

## Development

`pnpm build` builds `dist/` with `swc`, and the type declarations with
`tsc`. In the workspace, every subpath resolves to `src/`.

| Command                  | What it does                                                                                        |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| `pnpm check`             | Checks that `src/types.fallback.ts` is current, then the types with and without the generated types |
| `pnpm test:unit`         | Runs the unit tests                                                                                 |
| `pnpm test:int`          | Runs the integration tests; needs PostgreSQL (see `vitest.int.config.ts`)                           |
| `pnpm generate:types`    | Writes `dev/payload-types.ts`, which is not committed                                               |
| `pnpm generate:fallback` | Writes `src/types.fallback.ts` from it, after a collection changes                                  |

`dev/payload.config.ts` is a test app with `content()`.
`dev/standalone.config.ts` runs `contentPlugin` alone under its own slugs.
The `dev/` apps, the scripts and the tests are not published.

## License

MIT. See the repository's `LICENSE.md`.
