# @pravahaone/payload-translate

A Payload plugin that machine-translates your localized content. It fills
each empty locale from the default one, and shows in the admin panel when a
translation may be out of date.

- Three fields on each collection and global you name: the locale the document was written in, when it was last saved there, and when each other locale was last written
- A badge in the admin panel when a locale may be out of date
- A job that fills empty locales from the one the document was written in, never overwriting what is there
- A "Re-translate" button for an editor, after a large edit
- Reads which fields to translate from your field config: every localized `text`, `textarea` and `richText` field
- A Google Cloud Translation adapter, or your own

## Install

```sh
pnpm add @pravahaone/payload-translate
```

Each release on GitHub also carries the package's tarball and checksums.
The repository's README explains how to
[install from them](https://github.com/pravahaone/payload-plugins/blob/main/README.md#install).

`payload`, `@payloadcms/translations`, `@payloadcms/ui` and `react` are
peer dependencies, so the plugin uses your app's copies. Keep Payload's
packages at the same version. `@google-cloud/translate` is an optional
peer: install it beside the plugin when you use the Google adapter, which
`@pravahaone/payload-translate/google-cloud` exports.

## Use

Your config needs [localization](https://payloadcms.com/docs/configuration/localization).

```ts
import { buildConfig } from 'payload'

import { translatePlugin } from '@pravahaone/payload-translate'
import { googleCloudTranslate } from '@pravahaone/payload-translate/google-cloud'

export default buildConfig({
  // ...
  localization: { defaultLocale: 'en', locales: ['en', 'es'] },
  plugins: [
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

The plugin runs after every other plugin, whatever its place in the
`plugins` list, so it sees the collections they add. It stops at start-up if
a slug you name has no collection or global.

Then generate your app's types and create a migration:

```sh
pnpm payload generate:types
pnpm payload migrate:create
```

No migration ships in the package. When a release also moves data, its
changelog entry gives the SQL. Add it at the end of the `up` function that
`migrate:create` writes, with ``db.execute(sql`…`)``.

Translations are made by a Payload job, so your app must run its job queue.
See [Run the job](https://pravahaone.github.io/payload-plugins/docs/translate#run-the-job).

## Options

Every option is optional. The plugin reads nothing from the environment.

| Option        | Type                                                                                                 | Default | Description                                                                                                                                                                                                                                                                                                           |
| ------------- | ---------------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `collections` | `Record<slug, { requiresPublished?, translate? }>`                                                   | none    | The collections to track. `requiresPublished: true` queues the job after a publish rather than every save, for a collection with drafts; the job sends only published text either way. `translate: false` tracks the locales and shows the badge, but translates nothing. A Pravaha site adds the modules' own lists. |
| `disabled`    | `boolean`                                                                                            | `false` | `true` adds the fields and the job's task, so the database schema stays the same, and nothing that runs: no hooks, endpoint or start-up check, the badge and button hidden, and the job does nothing. A save made while the plugin is disabled stamps no date, so it is not flagged once the plugin is enabled again. |
| `globals`     | `Record<slug, { translate? }>`                                                                       | none    | The globals to track, in the same way.                                                                                                                                                                                                                                                                                |
| `provider`    | `TranslationProvider` = `{ name, translate(texts, from, to) }`, a batch in and out in the same order | none    | The translation service: `googleCloudTranslate({ projectId, credentials? })` for Google Cloud Translation, or your own adapter. Without one, the plugin tracks the locales and translates nothing.                                                                                                                    |

`googleCloudTranslate`'s `credentials` is the service account key, as an
object or as one line of JSON text. Without it, the adapter uses Google's
Application Default Credentials.

## Example

Keep a localized field out of machine translation, such as a name an
editor writes by hand in each language. It shows the default locale's
value until an editor types one. This is from the plugin's tests:

```ts
{
  name: 'siteName',
  type: 'text',
  localized: true,
  custom: { translate: false },
}
```

`buildTranslationSchema(fields, config)` shows which fields the job would translate.

## Drafts

Payload keeps a status for each locale of a collection or global with
drafts and localized fields. There, the job publishes each locale it
fills, so a later publish of the default locale alone keeps it. A locale
with a draft of its own, written by a person or by "Re-translate", is
filled in that draft instead, and waits for an editor to publish it.
"Re-translate" reads the published text of the locale the document was
written in, so a draft there does not hold it back.

## With other plugins

The plugin works with any collection or global that has localized fields,
including those other plugins add. It needs no other plugin from this
repository.

## Tested on

Payload `4.0.0-beta.15`. The peer range is
`>=4.0.0-beta.15 <4.0.0-canary || >=4.0.0-rc.0 <5`.

## Limits

- It needs Payload's `localization`. Without it, the job does nothing.
- It translates `text`, `textarea` and `richText` fields only.
- It never overwrites a value, unless an editor asks to re-translate.
- Google Cloud Translation is the only service it ships an adapter for.

## Documentation

- [Guide](https://pravahaone.github.io/payload-plugins/docs/translate)
- [Guide source](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/translate.mdx)

## Development

`pnpm build` builds `dist/` with `swc`, and the type declarations with
`tsc`. In the workspace, every subpath resolves to `src/`.

| Command               | What it does                                                              |
| --------------------- | ------------------------------------------------------------------------- |
| `pnpm check`          | Checks the types                                                          |
| `pnpm test:unit`      | Runs the unit tests                                                       |
| `pnpm test:int`       | Runs the integration tests; needs PostgreSQL (see `vitest.int.config.ts`) |
| `pnpm generate:types` | Writes `dev/payload-types.ts`, which is not committed                     |

`dev/standalone.config.ts` has a collection with every field shape the job
reads, a global, a collection that is tracked but not translated, and a
test provider that upper-cases text. The `dev/` apps and the tests are not
published.

## License

MIT. See the repository's `LICENSE.md`.
