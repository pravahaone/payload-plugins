# Payload plugins

Plugins for [Payload CMS](https://payloadcms.com) 4, for sites that take
members, gifts, bookings and orders. Each one is a package under
`packages/` that a Payload config installs on its own; none of them needs
the others' internals, and none needs a particular front end.

| Package        | What it adds                                             |
| -------------- | -------------------------------------------------------- |
| `shared`       | The kit the plugins build on; not a plugin itself        |
| `fields`       | A name, opening hours, a phone number, a postal address  |
| `messaging`    | Email and SMS delivery, and the kit mail is drawn with   |
| `translate`    | Machine translation of localized content                 |
| `content`      | Pages from blocks, posts, search, forms, redirects       |
| `location`     | The places an organization works from                    |
| `publication`  | Periodicals and other long reads, with an ePub           |
| `profile`      | Accounts on Better Auth, from sign-up to erasure         |
| `payment`      | Card payments through Stripe, and a payments inbox       |
| `subscription` | Subscribers, consent per tag, and mailings               |
| `donation`     | One-off and recurring gifts, receipts, the annual letter |
| `reservation`  | Events, registrations, tickets and stays                 |
| `store`        | A shop on Payload's ecommerce plugin                     |

Each package's README has its options, the collections and endpoints it
adds, and what it asks of the app.

## Use a plugin

Add the package and list the plugin in your Payload config. A package
marked `private` in its `package.json` is not on npm yet. Until it is, mount
this repository in your workspace as a git submodule, as the
[pravaha](https://github.com/pravahaone/pravaha) repository does at
`plugins/`.

```sh
pnpm add @pravahaone/payload-translate
```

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
    translatePlugin({
      collections: { pages: {}, posts: {} },
      provider: googleCloudTranslate({ projectId, credentials }),
    }),
  ],
})
```

`payload` and the `@payloadcms/*` packages a plugin uses are peer
dependencies, so the plugin runs on your app's copies. After adding a
plugin, generate your types and a migration as you would for a change of
your own.

## Develop

You need Node 24.22.3 or newer and pnpm 12; the root `package.json` pins
the pnpm version.

```sh
pnpm install
pnpm check:types
pnpm test:unit
pnpm lint
pnpm format:check
```

A package with a `dev/` folder has a Payload config of its own there, for
its generated types and its integration tests. Those tests need a
PostgreSQL server; `pnpm test:int` runs them.

## Contributing

`CONTRIBUTING.md` says how to set up, what a pull request must pass and how
a release is cut. `AI_POLICY.md` is the policy on AI tools, and
`SECURITY.md` says how to report a vulnerability.

`AGENTS.md` is the guide for coding agents: the layout, the commands and the
rules a plugin follows.

## License

MIT; see `LICENSE`.
