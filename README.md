# Payload plugins

Plugins for [Payload CMS](https://payloadcms.com) 4, for sites that take
members, donations, bookings and orders. Each package is a plugin you add
to a Payload config on its own. None needs a particular front end.

| Package        | What it adds                                              |
| -------------- | --------------------------------------------------------- |
| `shared`       | Helpers the plugins share; not a plugin itself            |
| `fields`       | Name, phone, address, opening hours and other fields      |
| `messaging`    | Email and text messages for every plugin                  |
| `translate`    | Machine translation of localized content                  |
| `content`      | Pages from blocks, posts, search, forms, redirects        |
| `location`     | The places an organization works from                     |
| `publication`  | Periodicals and other long reads, with an ePub            |
| `profile`      | Accounts on Better Auth, from sign-up to erasure          |
| `payment`      | Stripe payments, and a payments inbox                     |
| `subscription` | Subscribers, consent per tag, and mailings                |
| `donation`     | One-time and recurring donations, receipts, annual letter |
| `reservation`  | Events, registrations, tickets and stays                  |
| `store`        | A shop on Payload's ecommerce plugin                      |

Each package's README lists its options. The guides are at
<https://pravahaone.github.io/payload-plugins/>, for the latest release.

## Before you adopt

- The plugins are built on Payload 4 while it is in beta. Each package is
  tested on the beta this repository pins, and accepts that beta or a later
  one, never a canary build.
- The integration tests run on PostgreSQL. Other databases have not been
  tested.
- The strings ship in English and Spanish. The Spanish is machine
  translation that no speaker has reviewed yet. Your app can add a language
  or reword a string, as
  [Strings and languages](https://pravahaone.github.io/payload-plugins/docs/conventions#strings-and-languages)
  shows.

## Install

Each package is on npm under `@pravahaone`. Add the plugins your site
uses, and pnpm installs what they depend on:

```sh
pnpm add @pravahaone/payload-content @pravahaone/payload-payment @pravahaone/payload-profile @pravahaone/payload-fields
```

`payload`, the `@payloadcms/*` packages a plugin uses, `react` and
`react-dom` are peer dependencies, so the plugins use your app's copies.

pnpm 12 stops at a build script nobody approved. With Payload's PostgreSQL
adapter that is `esbuild`'s, so list it in your `pnpm-workspace.yaml`:

```yaml
allowBuilds:
  esbuild: true
```

Every package of a release has the same version. To upgrade, set each
`@pravahaone/*` package to the new version and run `pnpm install`.

## Use a plugin

List the plugin in your Payload config:

```ts
import { buildConfig } from 'payload'

import { translatePlugin } from '@pravahaone/payload-translate'
import { googleCloudTranslate } from '@pravahaone/payload-translate/google-cloud'

export default buildConfig({
  // ...
  localization: { defaultLocale: 'en', locales: ['en', 'es'] },
  plugins: [
    translatePlugin({
      collections: { pages: {}, posts: {} },
      provider: googleCloudTranslate({ projectId, credentials }),
    }),
  ],
})
```

Then generate your types and create a migration, as for a change of your
own. [Getting started](https://pravahaone.github.io/payload-plugins/docs/getting-started)
has the full path.

## Develop

You need Node 24.22.3 or a later 24, or Node 26.13.1 or later, and pnpm 12. The root `package.json` pins the pnpm version.

```sh
pnpm install
pnpm check
pnpm test:unit
pnpm lint
pnpm format:check
```

A package with a `dev/` folder has its own Payload config there, for its
generated types and its integration tests. `pnpm test:int` runs those
tests and needs a PostgreSQL server.

The guides' source is in [`apps/docs/content/docs`](apps/docs/content/docs).
`pnpm --filter @pravahaone/payload-plugins-docs dev` serves them on port 3200.

## Contributing

- `CONTRIBUTING.md`: how to set up, what a pull request must pass and how a
  release is made
- <https://github.com/pravahaone/.github>: the policy on AI tools and how to
  report a vulnerability
- `AGENTS.md`: the guide for coding agents

## License

MIT. See `LICENSE.md`.
