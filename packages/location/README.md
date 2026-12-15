# @pravahaone/payload-location

A Payload plugin for the places an organization works from, and the legal
entities those places belong to. Other collections can say which place a
document is about.

- A public `locations` collection: address, phone numbers, opening hours,
  time zone and a page for each place
- A `legal-entities` collection: the legal name, tax ID, mailing address
  and signatory that receipts and letters print
- An `activities` collection for what recurs at each place, such as a
  weekly class
- A `location` relationship added to the collections you name
- One main location, which cannot be removed while others exist
- The signatory's signature kept encrypted, readable only by staff

## Install

```sh
pnpm add @pravahaone/payload-location @pravahaone/payload-fields
```

`@pravahaone/payload-fields` holds the address, phone, hours and signature
fields. It is a peer dependency, so your app's import map finds its admin
components. `payload`, `@payloadcms/richtext-lexical` and
`@payloadcms/translations` are peer dependencies too. `next` is needed only
for the `./server` entry.

## Use

```ts
import { buildConfig } from 'payload'

import { locationPlugin } from '@pravahaone/payload-location'

// Your app's own rules: here, users with an `admin` or `editor` role.
type Args = { req: { user: { roles?: string[] } | null } }
const isAdmin = ({ req }: Args) => Boolean(req.user?.roles?.includes('admin'))
const isEditor = ({ req }: Args) =>
  Boolean(
    req.user?.roles?.some((role) => role === 'admin' || role === 'editor'),
  )

export default buildConfig({
  // ...
  admin: { timezones: { defaultTimezone: 'America/New_York' } },
  plugins: [
    locationPlugin({
      access: {
        manageActivities: isEditor,
        manageLegalEntities: isAdmin,
        manageLocations: isEditor,
        updateTimezones: isAdmin,
      },
      collections: ['pages', 'events'],
      crypto: { encryptionKeys: [process.env.LOCATION_ENCRYPTION_KEY!] },
    }),
  ],
})
```

A new location starts in `admin.timezones.defaultTimezone`, so set it.
Then generate your app's types and create a migration:

```sh
pnpm payload generate:types
pnpm payload migrate:create
```

No migration ships in the package.

## Options

`access` is required. Every other option is optional. The plugin reads
nothing from the environment. A slug that defaults to the content plugin's
is the one given to `contentPlugin({ slugMap })` when that plugin is
installed.

| Option                                                                                    | Type                                                | Default                        | Description                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `access.manageLocations`, `.manageLegalEntities`, `.manageActivities`, `.updateTimezones` | `({ req }) => boolean`                              | required                       | Who may change locations, legal entities and activities, and who may change a saved location's time zone, which moves every time held there. Anyone can read the active locations, legal entities and activities; `manageLocations` reads an inactive location too. A Pravaha site passes `createRolePermissions(LOCATION_PERMISSIONS)`. |
| `address.check`, `address.search`                                                         | `AddressComponent`                                  | Google's                       | Your own admin component, by import-map path, in place of Google's check below a location's address or its search above it. See [another provider](https://pravahaone.github.io/payload-plugins/docs/fields#use-another-address-provider).                                                                                               |
| `address.defaultCountry`                                                                  | `string`                                            | the app's country, else `'US'` | The country a new address starts in, and a location's phone number is read in when it names none: this option, then the app's country (`admin.custom.country`), then `'US'`. Its postal code pattern applies when an address names no country.                                                                                           |
| `address.google`                                                                          | `{ apiKey?, uspsCass? }`                            | none                           | Google's place search and Address Validation on a location's address, with your browser API key. Without a key, neither is shown.                                                                                                                                                                                                        |
| `collections`                                                                             | `string[]`                                          | `[]`                           | The collections that get an optional `location` relationship. Each must already be in the config.                                                                                                                                                                                                                                        |
| `crypto.encryptionKeys`                                                                   | `string[]`                                          | `[]`                           | The keys a legal entity's signature is encrypted with, never `PAYLOAD_SECRET`. Random secrets of at least 32 characters; the first encrypts, every one decrypts. Without a key, saving a signature throws, and the plugin warns at start-up.                                                                                             |
| `disabled`                                                                                | `boolean`                                           | `false`                        | Adds the collections and fields alone, so the database schema stays the same, and none of the plugin's behavior: no warnings at start-up, no live preview of a location, and no rule between a location's slug and its landing page. The hooks of the plugin's own collections still run.                                                |
| `overrides.locations`, `.legalEntities`, `.activities`                                    | `CollectionOverride`                                | none                           | `({ defaultCollection }) => CollectionConfig`, as in Payload's ecommerce plugin. Return the collection with your changes. The slug cannot change.                                                                                                                                                                                        |
| `pages`                                                                                   | `'module' \| 'tree'`                                | `'module'`                     | Who renders `/locations/<slug>`: the plugin, from the location, or your own page tree. See [Choose who renders a location's page](https://pravahaone.github.io/payload-plugins/docs/location#choose-who-renders-a-locations-page).                                                                                                       |
| `revalidate`                                                                              | `{ path(path), tag(tag) }`                          | none                           | Called with each path, in every locale, and each tag to refresh when a location changes. Without it, nothing is refreshed. In Next.js, call `revalidatePath` and `revalidateTag` from these.                                                                                                                                             |
| `signatures.normalize`                                                                    | `(bytes, mimeType) => Promise<{ bytes, mimeType }>` | none                           | Your own processing of a new signature image, such as removing its metadata. The result is checked again. The package has no image library.                                                                                                                                                                                              |
| `slugMap.biographies`                                                                     | `string`                                            | the content plugin's           | The collection an activity's leaders come from. Without it, an activity names no leaders.                                                                                                                                                                                                                                                |
| `slugMap.media`                                                                           | `string`                                            | the content plugin's           | Your upload collection, for a location's hero image.                                                                                                                                                                                                                                                                                     |
| `slugMap.pages`, `slugMap.forms`                                                          | `string`                                            | the content plugin's           | The pages a location's page lives in when `pages` is `'tree'`, and the forms whose routes may send to a location.                                                                                                                                                                                                                        |

## Example

Without the content plugin, name your own upload collection. This is the
plugin's standalone test app, which also adds a field to `legal-entities`:

```ts
locationPlugin({
  access: {
    manageActivities: signedIn,
    manageLegalEntities: signedIn,
    manageLocations: signedIn,
    updateTimezones: signedIn,
  },
  collections: ['notes'],
  crypto: { encryptionKeys: [process.env.LOCATION_ENCRYPTION_KEY!] },
  overrides: {
    legalEntities: ({ defaultCollection }) => ({
      ...defaultCollection,
      fields: [...defaultCollection.fields, { name: 'appField', type: 'text' }],
    }),
  },
  slugMap: { media: 'pictures' },
})
```

## With other plugins

- **Content** (`@pravahaone/payload-content`) is installed with the plugin
  but optional in your config. When `contentPlugin` is there, location takes
  its slugs, adds a location header block to its page builder, and lists
  and indexes locations through it. Each plugin sets its own order, so the
  order of the `plugins` list does not matter.
- **Donation** prints the legal entity of a donation's location on its
  receipts. **Payment** can take `getOrganizationIdentity`, the main
  location's legal entity, as its `payee` option: the name and address
  printed for paying by check.
- **Access plugins.** The plugin's access rules are its collections' and
  fields' own `access`. A plugin that replaces a collection's `access`, as
  `@shefing/authorization` does, removes them without an error. A plugin that adds its rules with `and`, as
  `@shefing/abac` and `@payloadcms/plugin-multi-tenant` do, keeps them.

## Tested on

Payload `4.0.0-beta.14`. The peer range is
`>=4.0.0-beta.14 <4.0.0-canary || >=4.0.0-rc.0 <5`.

## Limits

- The package renders nothing. Your front end renders the location page,
  the header block and the footer list.
- A location holds one street address.
- An inactive location has no page, footer entry, contact card or search
  entry.
- `taxStatus` and the plugin's own tax wording are for the United States.
  Elsewhere, write the entity's own `taxStatement` and `acknowledgment`.

## Documentation

- [Guide](https://pravahaone.github.io/payload-plugins/docs/location)
- [Guide source](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/location.mdx)

## Development

`pnpm build` builds `dist/` with `swc`, and the type declarations with
`tsc`. In the workspace, every subpath resolves to `src/`.

| Command          | What it does                                                              |
| ---------------- | ------------------------------------------------------------------------- |
| `pnpm check`     | Checks the types                                                          |
| `pnpm test:unit` | Runs the unit tests                                                       |
| `pnpm test:int`  | Runs the integration tests; needs PostgreSQL (see `vitest.int.config.ts`) |

`dev/payload.config.ts` is a test app with the content plugin.
`dev/standalone.config.ts` runs the plugin alone. The `dev/` apps and the
tests are not published.

## License

MIT. See the repository's `LICENSE.md`.
