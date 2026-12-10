# @pravahaone/payload-location

The places an organization operates from, for a Payload 4 site: a public
`locations` collection with an address, phone numbers, hours and a slug
each; the `legal-entities` they belong to (the legal name, tax ID, mailing
address and signatory that receipts and letters print), with the
signatory's image kept in its row, encrypted, and read only by whoever
keeps the legal entities; and a `location`
relationship attached to whichever of your app's collections should say
which place a document is about. It is a Payload plugin in the shape of
the first-party ones: your app installs it, passes what it
holds, and generates its own types and migrations.

## Install

```sh
pnpm add @pravahaone/payload-location
```

Each release on GitHub also carries the package's tarball and the
checksums, the other way to install it, as the repository's README says
under
[Install](https://github.com/pravahaone/payload-plugins/blob/main/README.md#install). `@pravahaone/payload-fields` goes in beside it.

The plugin depends on `@pravahaone/shared` for its Payload-free utilities,
on `@pravahaone/payload-content` for the pages it lists and on
`@pravahaone/payload-messaging` for the formatter its sentences are worded
with, which come with it.
`@pravahaone/payload-fields`, for the address, the phone numbers, the hours
and the signature, is a peer your app installs at the plugin's version: the
panel's components a location and a legal entity name are fields', and your
app's import map resolves them from your app. `payload` is a peer, and so are Payload's own
`@payloadcms/richtext-lexical` and `@payloadcms/translations`: your app's
copies, in the range `peerDependencies` names, at the one version
Payload releases them at and checks at boot.

The module draws nothing: its sections (the location page, the header
and the header block) are in `@pravahaone/next/location`, the binding to
Next.js, so an app that installs the plugin alone
takes none of their libraries.

## Use

```ts
import { buildConfig } from 'payload'

import { locationPlugin } from '@pravahaone/payload-location'

// Your app's own rules, written as Payload's ecommerce template writes one.
const isAdmin = ({ req }: { req: { user: { roles?: string[] } | null } }) =>
  Boolean(req.user?.roles?.includes('admin'))
const isEditor = ({ req }: { req: { user: { roles?: string[] } | null } }) =>
  Boolean(
    req.user?.roles?.some((role) => role === 'admin' || role === 'editor'),
  )

export default buildConfig({
  // ...
  plugins: [
    locationPlugin({
      access: {
        updateTimeZones: isAdmin,
        manageActivities: isEditor,
        manageLegalEntities: isAdmin,
        manageLocations: isEditor,
      },
      collections: ['pages', 'events'],
      slugs: { media: 'media' },
    }),
  ],
})
```

The plugin installs `locations`, `legal-entities` and `activities` (what
recurs at each location, laid out in the location's zone where a listing
shows it), attaches the
`location` relationship to each collection named in `collections` (each
must already be in the config), and merges its panel strings under the
`location` translation namespace, each string overridable from
`config.i18n.translations`. Nothing is read from the environment.

After installing, generate your app's types and a migration:

```sh
pnpm payload generate:types
pnpm payload migrate:create
```

No migration ships in the package.

## Options

Every option but `access` is optional; the default is what an
unconfigured app gets.
A slug that defaults to the content plugin's is the one that plugin was
given (`contentPlugin({ slugs })`) where it is installed.

| Option                                                                                    | Type                                                | Default              | What it is                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `access.manageLocations`, `.manageLegalEntities`, `.manageActivities`, `.updateTimeZones` | `({ req }) => boolean`                              | required             | Your app's staff permissions: who manages the locations, the legal entities and what recurs at each, and who corrects a saved location's zone, which moves the clock of every session there. Anyone reads them. A Pravaha site passes `fromRoles(LOCATION_PERMISSIONS)`.                 |
| `address.google`                                                                          | `{ apiKey?, uspsCass? }`                            | none                 | Google's place search and Address Validation on the address, with your app's browser key (`googleAddressValidation`); without a key, neither shows.                                                                                                                                      |
| `address.defaultCountry`                                                                  | `string`                                            | `'US'`               | The country a new location's address and a legal entity's mailing address start in, and whose postal code pattern holds where the address names none.                                                                                                                                    |
| `collections`                                                                             | `string[]`                                          | `[]`                 | Your app's collections given the optional `location` relationship, so an editor can say which place a document is about.                                                                                                                                                                 |
| `crypto.encryptionKeys`                                                                   | `string[]`                                          | `[]`                 | The keys a legal entity's signature is encrypted under, through `@pravahaone/payload-fields/encrypted`, never `PAYLOAD_SECRET`: random secrets of at least 32 characters, the first writing and every one reading. Without one, saving a signature throws, and the plugin warns at boot. |
| `overrides.locations`, `.legalEntities`, `.activities`                                    | `CollectionOverride`                                | none                 | `({ defaultCollection }) => CollectionConfig`, as Payload's ecommerce plugin takes: the plugin's own collection in, as your app would have it out, its fields, hooks and the rest merged by your app. The slug stays.                                                                    |
| `pages`                                                                                   | `'module' \| 'tree'`                                | `'module'`           | Who renders `/locations/<slug>`: the module, from the record, or your app's own page tree, in which case the plugin reserves only the contact card beneath each page and holds the landing page's slug to the location's.                                                                |
| `revalidate`                                                                              | `{ path(path), tag(tag) }`                          | none                 | How your app refreshes what it cached of a page that changed: the plugin works out the paths, in every locale, and the tags, and calls these. None purges nothing. A Next.js app passes `nextRevalidate` from `@pravahaone/next/revalidate`.                                             |
| `signatures.normalize`                                                                    | `(bytes, mimeType) => Promise<{ bytes, mimeType }>` | none                 | Your app's processing of a new signature image (its metadata stripped, say), checked again after it; the package depends on no image library.                                                                                                                                            |
| `slugs.media`                                                                             | `string`                                            | the content plugin's | Your app's upload collection a location's hero image comes from.                                                                                                                                                                                                                         |
| `slugs.biographies`                                                                       | `string`                                            | the content plugin's | Your app's biographies an activity's leaders are; without the collection, an activity names no leaders.                                                                                                                                                                                  |
| `slugs.pages`, `slugs.forms`                                                              | `string`                                            | the content plugin's | The pages a location's landing page is in `tree` mode and the `pages` join lists, and the forms whose routes may name a location.                                                                                                                                                        |

## What an app reads

`mainLocationOf(payload)`, `legalEntityOf(payload, location)`,
`legalEntitiesByLocation(payload)`, `revenueLocationSlug(payload, location)`,
`taxStatementOf(entity, locale)` and `signatureImage(payload, entity)`
answer what other modules ask of a location: the main one, whose legal
entity a payment prints, what an entity says of its tax status in the
reader's language, and its signatory's image for a document composed on
the server, read alone. The signature is a PNG, JPEG or WebP of at most
128 KiB, kept as a data URL (`@pravahaone/payload-fields/data-url`); no
location or receipt that populates its entity carries it. `organizationIdentity(payload, req?)` is who the organization
is, the main location's legal entity's name and mailing address, which an
app passes to the payment plugin as its `payee`. `locationField()`
is the relationship for a collection your app composes itself;
`LOCATION_PERMISSIONS` is what a Pravaha site passes to `fromRoles`.

## Subpaths

| Import                                                    | Runs in | Holds                                                                                                                                                                                                                                 |
| --------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@pravahaone/payload-location`                            | server  | `locationPlugin`, the options, the readers above, the field, the slugs, the paths, the permissions                                                                                                                                    |
| `@pravahaone/payload-location/lib`                        | either  | Pure functions over a location: its written address (`addressOf`), its zone (`timeZoneOf`), the `Place` structured data, the vCard, the site paths                                                                                    |
| `@pravahaone/payload-location/messages`                   | either  | `locationMessages(locale)`: the site tier's next-intl strings, also shipped as JSON in `messages/`                                                                                                                                    |
| `@pravahaone/payload-location/options`                    | either  | `locationOptions`: the options as the plugin resolved them, for an app that registers it with its platform                                                                                                                            |
| `@pravahaone/payload-location/roles`                      | either  | `LOCATION_PERMISSIONS`: the capability that answers each permission, for a Pravaha site's `fromRoles`                                                                                                                                 |
| `@pravahaone/payload-location/types`                      | either  | `Location`, `LegalEntity`: your app's generated types where it has them, the plugin's fallbacks where not                                                                                                                             |
| `@pravahaone/payload-location/server`                     | server  | `locationServer(getPayload)`: the cached readers a Next.js route mounts, the vCard route's data                                                                                                                                       |
| `@pravahaone/payload-location/translations/languages/all` | either  | The panel's strings by Payload's language code (`translations`), each a Payload `Language`, and their types for an app's `useTranslation`, `LocationTranslations` and `LocationTranslationKeys`                                       |
| `@pravahaone/payload-location/translations/languages/*`   | either  | One language's table (`enTranslations`, `esTranslations`, …) and its `Language` (`en`, `es`, …), to extend or reword as Payload's i18n documentation does its own; Hindi's table has no `Language` until Payload's panel speaks Hindi |

`./server` needs `next`, the package's optional peer, for its cache.

## In any app

The plugin asks the platform for nothing: a Pravaha site
passes its permissions as any app does, and core registers the rest for
it: the capabilities, the role, the reserved paths, deny-by-default access, and its
image cleaner as `signatures.normalize`. Where the content module is
installed the plugin writes its header block, its listing filter and
what it lists and indexes to content's registries. `dev/payload.config.ts`
in the source tree is an app of its own accounts and uploads with the
content module, and `dev/standalone.config.ts` the plugin alone; their
suites are what the shape is held to.

## Beside other access plugins

The plugin's rules are its collections' and fields' own `access`: a location
is anyone's to read and its keepers' to change, and a legal entity's
signature is staff's. A plugin that replaces a collection's `access`
wholesale, as `@shefing/authorization` does, wipes them on an app that
installs both, and silently: the site still boots, and anyone reads what was
private. One that composes with the access already there by `and`, as
`@shefing/abac` and `@payloadcms/plugin-multi-tenant` do, leaves them
standing.

## Documentation

The guide to this plugin is [apps/docs/content/docs/location.mdx](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/location.mdx).

## Tested on

The Payload beta the repository builds and tests against, the lowest
the range in `peerDependencies` accepts.

## Development

The package is built with `swc` for JavaScript and `tsc` for
declarations into `dist/`, which is what the tarball carries beside
`messages/`; in the workspace every subpath resolves to `src/`. `pnpm
build`, `pnpm check`, `pnpm test:unit`, `pnpm test:int` (needs Postgres;
see `vitest.int.config.ts`). The `dev/` Payload apps and the suites are
not published.

## License

MIT; see the repository's `LICENSE`.
