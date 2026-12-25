# @pravahaone/payload-fields

Reusable fields for Payload: functions that return plain field config, each
at its own import path. A path that needs a library has it as an optional
peer dependency, so you install only what you use.

It is for Payload 4, which is in beta; the peer range starts at
`4.0.0-beta.15`.

- A person's name in parts, with titles and suffixes
- A gender select over your own list
- A phone number stored as E.164
- A postal address that follows its country's format, with an optional
  search and check: Google's, or your own on another service
- Opening hours
- `@payloadcms/plugin-seo`'s fields as a tab or a group
- An encrypted text field, with a command to rotate its keys
- A small image kept in a text field as a data URL

## Install

```sh
pnpm add @pravahaone/payload-fields
```

`payload` and `@payloadcms/translations` are peer dependencies. Install the
others only for the paths you import:

| Import                                                                    | Needs                        |
| ------------------------------------------------------------------------- | ---------------------------- |
| `./phone`                                                                 | `libphonenumber-js`          |
| `./address`                                                               | `lib-address`                |
| `./seo`                                                                   | `@payloadcms/plugin-seo`     |
| `./address/client`, `./data-url/client`, `./day/client`, `./phone/client` | `@payloadcms/ui` and `react` |
| `./address/react`                                                         | `react` and `lib-address`    |

## Use

Add a field to a collection, and add `payloadFields()` to `plugins` so the
fields' labels and errors appear in the admin panel's languages:

```ts
import { buildConfig } from 'payload'

import { payloadFields } from '@pravahaone/payload-fields'
import { hoursField } from '@pravahaone/payload-fields/hours'

export default buildConfig({
  collections: [{ slug: 'branches', fields: [hoursField()] }],
  plugins: [payloadFields()],
})
```

Then generate your app's types and create a migration:

```sh
pnpm payload generate:types
pnpm payload migrate:create
```

## Options

`payloadFields()` takes one option:

| Option     | Type      | Default | Description                                                                                                                            |
| ---------- | --------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `disabled` | `boolean` | `false` | Adds the admin panel strings alone, which the fields' labels read, and not the `fields:reencrypt` command. The fields work either way. |

Each field function takes its own options. `defaultCountry` is a function
that returns an ISO country code, read on each write:

| Function                  | Import        | Options                                                                                                                  |
| ------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `nameFields`              | `./name`      | `honorifics`: titles in place of Mr, Mrs, Ms, Dr, Rev and Prof. `honorificSuffixes`: suffixes in place of Jr, Sr and PhD |
| `genderField`             | `./gender`    | `genders` (required): your list of options. `overrides`: field config to merge                                           |
| `phoneNumberField`        | `./phone`     | `defaultCountry` (required), `name` (default `number`), `required`, `unique`                                             |
| `phoneFields`             | `./phone`     | `defaultCountry` (required), `placeholder`, `required`, `unique`                                                         |
| `addressFields`           | `./address`   | `defaultCountry` (required). `recipient`: adds `recipient` and `organization` (default `false`)                          |
| `addressValidation`       | `./address`   | `search`, `check`: your own admin components, by import-map path                                                         |
| `googleAddressValidation` | `./address`   | `apiKey`, `uspsCass`                                                                                                     |
| `hoursField`              | `./hours`     | `description`                                                                                                            |
| `metaTab`, `metaGroup`    | `./seo`       | `image` (`false` leaves the image out), `media` (default `media`)                                                        |
| `encryptedField`          | `./encrypted` | The `text` or `textarea` field to wrap, and `keys` (required)                                                            |
| `dataURLField`            | `./data-url`  | `name` (required), `label`, `required`, `mimeTypes`, `maxBytes` (default 128 KiB), `normalize`                           |

`./hours` also exports `isClockTime(value)`, the hours field's own check:
whether a value is a time written as `HH:MM` on a 24-hour clock. Use it
for any other time of day you store as text.

`./address` also exports `googleAddressComponents({ apiKey, uspsCass })`,
Google's search and check as the two components `addressValidation` takes,
so you can put your own in one place and keep Google's in the other.
`./address/client` exports `setAddressVerdict` and `buildSiblingPath` for a
component of your own.

The [guide](https://pravahaone.github.io/payload-plugins/docs/fields) shows
each field's stored shape and validation.

## Example

A signature image kept in a text field and encrypted, as a test of the
package builds it. `keys` returns your keys, the newest first. Each key is
at least 32 characters.

```ts
import { dataURLField } from '@pravahaone/payload-fields/data-url'
import { encryptedField } from '@pravahaone/payload-fields/encrypted'

const signature = encryptedField(dataURLField({ name: 'signature' }), {
  keys: () => [process.env.FIELDS_ENCRYPTION_KEY!],
})
```

To rotate the key, put the new key first and run
`pnpm payload fields:reencrypt` until it writes nothing. Then remove the old
key, unless versions, globals or fields inside groups or arrays hold
encrypted values: the command skips those, and they still need the old key.

## With other plugins

- **SEO** (`@payloadcms/plugin-seo`): `metaTab` and `metaGroup` place its
  fields in your collection. The SEO plugin finds them and generates their
  values.
- The other `@pravahaone` plugins build their collections on these fields
  and add `payloadFields()` themselves. Adding it twice changes nothing.

## Tested on

Payload `4.0.0-beta.15`. The peer range is
`>=4.0.0-beta.15 <4.0.0-canary || >=4.0.0-rc.0 <5`.

## Limits

- An encrypted field cannot be indexed, unique, `hasMany` or localized, and
  the admin panel offers no column, filter or group-by on it.
- Encryption protects a value from whoever reads a backup or the database,
  not from whoever can write to the database.
- `fields:reencrypt` rewrites encrypted fields at the top level of a
  collection only. It skips versions, globals, and fields inside groups or
  arrays.
- A data URL field recognizes PNG, JPEG and WebP only. It resizes nothing
  unless you pass `normalize`.
- Google's address search and validation need your own browser API key.
  Another service needs a component of your own, which this package does
  not ship.

## Documentation

- [Guide](https://pravahaone.github.io/payload-plugins/docs/fields)
- [Guide source](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/fields.mdx)

## Development

`pnpm build` builds `dist/` with `swc`, and the type declarations with
`tsc`. In the workspace, every subpath resolves to `src/`.

| Command          | What it does        |
| ---------------- | ------------------- |
| `pnpm check`     | Checks the types    |
| `pnpm test:unit` | Runs the unit tests |

## License

MIT. See the repository's `LICENSE.md`.
