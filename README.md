# Payload plugins

Plugins for [Payload CMS](https://payloadcms.com) 4, for sites that take
members, donations, bookings and orders. Each package is a plugin you add
to a Payload config, except `@pravahaone/shared`, which holds the helpers
the plugins have in common. Each plugin's README says under "With other
plugins" which others it needs. None needs a particular front end.

| Package                                                     | What it adds                                              |
| ----------------------------------------------------------- | --------------------------------------------------------- |
| [`@pravahaone/shared`](packages/shared)                     | Helpers the plugins share; not a plugin itself            |
| [`@pravahaone/payload-fields`](packages/fields)             | Name, phone, address, opening hours and other fields      |
| [`@pravahaone/payload-messaging`](packages/messaging)       | Email and text messages for every plugin                  |
| [`@pravahaone/payload-translate`](packages/translate)       | Machine translation of localized content                  |
| [`@pravahaone/payload-content`](packages/content)           | Pages from blocks, posts, search, forms, redirects        |
| [`@pravahaone/payload-location`](packages/location)         | The places an organization works from                     |
| [`@pravahaone/payload-publication`](packages/publication)   | Periodicals and other long reads, with an ePub            |
| [`@pravahaone/payload-profile`](packages/profile)           | Accounts on Better Auth, from sign-up to erasure          |
| [`@pravahaone/payload-payment`](packages/payment)           | Stripe payments, and a payments inbox                     |
| [`@pravahaone/payload-subscription`](packages/subscription) | Subscribers, consent per tag, and mailings                |
| [`@pravahaone/payload-donation`](packages/donation)         | One-time and recurring donations, receipts, annual letter |
| [`@pravahaone/payload-reservation`](packages/reservation)   | Events, registrations, tickets and stays                  |
| [`@pravahaone/payload-store`](packages/store)               | A shop on Payload's ecommerce plugin                      |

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
uses, and with each one the plugins it names as peer dependencies:

```sh
pnpm add @pravahaone/payload-content @pravahaone/payload-payment @pravahaone/payload-profile @pravahaone/payload-fields @pravahaone/payload-messaging @payloadcms/plugin-form-builder@beta @payloadcms/plugin-redirects@beta @payloadcms/plugin-search@beta @payloadcms/plugin-seo@beta
```

`payload`, the `@payloadcms/*` packages a plugin uses, `react` and
`react-dom` are peer dependencies, so the plugins use your app's copies.

pnpm 12 stops at a build script nobody approved. With Payload's PostgreSQL
adapter that is `esbuild`'s, so list it in your `pnpm-workspace.yaml`:

```yaml
allowBuilds:
  esbuild: true
```

Every package of a release has the same version, and each names the others
at exactly that version. To upgrade, set every `@pravahaone/*` package in
your app to the new version and run `pnpm install`.

## Use a plugin

List the plugin in your Payload config. This example uses
`@pravahaone/payload-translate` with its Google adapter, which needs
`@google-cloud/translate`. Add both:

```sh
pnpm add @pravahaone/payload-translate @google-cloud/translate
```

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
