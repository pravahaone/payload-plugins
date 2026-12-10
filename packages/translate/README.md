# @pravahaone/payload-translate

Machine translation for a Payload 4 site's localized content. Every
collection and global an app names has the sync of its locales tracked on
the document (when the default locale was last saved, when each other
locale was last written, by a person or by the job), and a badge in the
admin that says a translation may be stale. A job fills an empty locale from
the default one through a vendor your app passes as an adapter, never
overwriting what a person or an earlier run wrote. It reads and writes the
latest version: where an editor has a draft newer than the published one,
the fill goes into that draft and publishes nothing. What it translates is
read from the field config: every `text`, `textarea` and `richText` field
that says `localized: true`, wherever it sits, the way Payload's own
copy-to-locale decides what belongs to a locale. It is a Payload plugin in
the shape of the first-party ones: your app installs it, passes
what it holds, and generates its own types and migrations.

## Install

```sh
pnpm add @pravahaone/payload-translate
```

Each release on GitHub also carries the package's tarball and the
checksums, the other way to install it, as the repository's README says
under
[Install](https://github.com/pravahaone/payload-plugins/blob/main/README.md#install).

It needs nothing of Pravaha's platform; `@pravahaone/shared` comes with it. `payload` is a peer, and so are Payload's
own `@payloadcms/translations` and `@payloadcms/ui`: your app's copies,
in the range `peerDependencies` names, at the one version Payload
releases them at and checks at boot. The Google adapter needs
`@google-cloud/translate`, a dependency of the package.

## Use

```ts
import { buildConfig } from 'payload'

import {
  googleCloudTranslate,
  translatePlugin,
} from '@pravahaone/payload-translate'

export default buildConfig({
  // ...
  localization: { defaultLocale: 'en', locales: ['en', 'es'] },
  plugins: [
    // ...every plugin that adds a collection or global named below
    translatePlugin({
      collections: {
        pages: { requiresPublished: true },
        posts: { requiresPublished: true },
        'legal-documents': { translate: false },
      },
      globals: { header: {} },
      provider: googleCloudTranslate({ projectId, credentials }),
    }),
  ],
})
```

The plugin declares `order: PLUGIN_ORDER.overAll` (100), so it runs after
every module whatever its place in the list and sees every collection they
added. It keeps in sync only what your app lists, as `plugin-search`
indexes only the collections it is given. A Pravaha site lists each
installed module's from `PRAVAHA_TRANSLATABLE`, with the vendor's adapter
built from its environment:

```ts
translatePlugin({
  collections: {
    ...PRAVAHA_TRANSLATABLE.content.collections,
    ...PRAVAHA_TRANSLATABLE.store.collections,
  },
  globals: {
    ...PRAVAHA_TRANSLATABLE.core.globals,
    ...PRAVAHA_TRANSLATABLE.content.globals,
  },
  provider: process.env.GOOGLE_TRANSLATE_PROJECT_ID?.trim()
    ? googleCloudTranslate({
        credentials: process.env.GOOGLE_TRANSLATE_CREDENTIALS_JSON,
        projectId: process.env.GOOGLE_TRANSLATE_PROJECT_ID.trim(),
      })
    : undefined,
})
```

For every collection and global named, the plugin adds four fields (the two
sync stamps, the badge and a button that asks for a locale anew, shown where
a provider translates the entry), a `beforeChange` hook that writes the stamps, and (unless
the entry says `translate: false` or no provider is given), an
`afterChange` hook that queues the job after a default-locale save (after a
publish, where `requiresPublished` is set). Nothing runs until the
site's job runner does.

After installing, generate your app's types and a migration:

```sh
pnpm payload generate:types
pnpm payload migrate:create
```

No migration ships in the package.

## Jobs

| Task               | Queue     | When                                                               |
| ------------------ | --------- | ------------------------------------------------------------------ |
| `translateContent` | `default` | With `provider` only: queued after a save in the default language. |

Payload runs a task only when your app runs its job queue: `GET
/api/payload-jobs/run` on a schedule, which also queues the scheduled
tasks, with `allQueues=true` where messaging's `mail` queue is in use.
Payload's run endpoint admits only the panel's users by default, so a cron
that calls it needs `jobs.access.run` (a secret it sends, checked there).

## Options

Every option is optional; the default is what an unconfigured app gets.

| Option        | Type                                                                                                 | Default | What it is                                                                                                                                                                                                                                                                                                                                              |
| ------------- | ---------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `collections` | `Record<slug, { requiresPublished?, translate? }>`                                                   | none    | The collections kept in sync. `requiresPublished` queues the job on a publish rather than every default-locale save, for a collection with drafts; `translate: false` keeps the sync tracking and the badge and translates nothing, for text a machine must not reword. Under Pravaha, added over the modules' declarations.                            |
| `globals`     | `Record<slug, { translate? }>`                                                                       | none    | The same for globals.                                                                                                                                                                                                                                                                                                                                   |
| `provider`    | `TranslationProvider` = `{ name, translate(texts, from, to) }`, a batch in and out in the same order | none    | The vendor, as an adapter carrying its own keys: `googleCloudTranslate({ projectId, credentials? })` is Cloud Translation Advanced (v3); an app's own is any object of that shape, which gives back rich text's run markers (`⟦0⟧`, `⟦1⟧`, …) beside the words they went with. Without one, every named document is kept in sync and nothing is queued. |

`googleCloudTranslate`'s `credentials` is the service-account key as an
object or as its text, one line of JSON as a site keeps it in
`GOOGLE_TRANSLATE_CREDENTIALS_JSON`; none falls back to Application Default
Credentials. Text that is not JSON is refused when the adapter is built,
without echoing it.

## What is translated

A `text`, `textarea` or `richText` field that says `localized: true`
itself, wherever it sits. Beneath a localized group or array, or inside a
block that a localized rich text embeds, Payload stores the whole value
once per locale and the flag on a leaf there is the author's word that the
text differs by locale rather than being an identifier or a code. Rich text
is translated whole, its embedded blocks' fields read from the Lexical
adapter's `getSubFields`; rows, collapsibles and unnamed tabs are
flattened; a group, array or blocks field stored per locale is filled whole
where the target has none, one shared across locales only in its localized
leaves. A localized field a machine must not fill (a proper noun an editor
renders by hand) is marked `custom: { translate: false }`.
`deriveSchema(fields, config)` shows what the job would walk.

## What an app reads

`translateOptions(payload)` is the resolved options; `TRANSLATE_PLUGIN_SLUG`
the slug other plugins find it by; `deriveSchema`.

## Subpaths

| Import                                                     | Runs in | Holds                                                                                                                                                                                                                                 |
| ---------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@pravahaone/payload-translate`                            | server  | `translatePlugin`, the options and their reader, `googleCloudTranslate`, `deriveSchema`, the `TranslationProvider` type                                                                                                               |
| `@pravahaone/payload-translate/client`                     | panel   | `NeedsReviewBadge` and `RefreshTranslationButton`, the sidebar notice and action the sync fields name by import path                                                                                                                  |
| `@pravahaone/payload-translate/translations/languages/all` | either  | The panel's strings by Payload's language code (`translations`), each a Payload `Language`, and their types for an app's `useTranslation`, `TranslateTranslations` and `TranslateTranslationKeys`                                     |
| `@pravahaone/payload-translate/translations/languages/*`   | either  | One language's table (`enTranslations`, `esTranslations`, …) and its `Language` (`en`, `es`, …), to extend or reword as Payload's i18n documentation does its own; Hindi's table has no `Language` until Payload's panel speaks Hindi |

## In an app that is not Pravaha

The plugin reads nothing of the platform in any app: your app's own
`collections` and `globals` are all it keeps in sync. Pravaha's boot report
and legal documents read its resolved options from core. `dev/standalone.config.ts` in
the source tree is that app: a collection with one of every shape the
derivation reads, a global, a collection kept in sync only, and a vendor
that upper-cases; its suite is what the shape is held to.

## Documentation

The guide to this plugin is [apps/docs/content/docs/translate.mdx](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/translate.mdx).

## Tested on

The Payload beta the repository builds and tests against, the lowest
the range in `peerDependencies` accepts.

## Development

The package is built with `swc` for JavaScript and `tsc` for declarations
into `dist/`, which is what the tarball carries; in the workspace every
subpath resolves to `src/`. `pnpm build`, `pnpm check`, `pnpm test:unit`
(the fill-empty rules, the derivation, the options), `pnpm test:int` (needs
Postgres; see `vitest.int.config.ts`). `pnpm generate:types` writes
`dev/payload-types.ts`, which is not committed. The `dev/` Payload apps and
the suites are not published.

## License

MIT; see the repository's `LICENSE`.
