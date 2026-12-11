# @pravahaone/payload-fields

Single-value fields any Payload project can take, each at its own
subpath, with the library a subpath uses as that subpath's optional peer.
`./name`, `./hours`, `./phone`, `./address`, `./seo`, `./encrypted` and
`./data-url` are here today, with the address's admin components at
`./address/client`, the phone row's label at `./phone/client`, the data
URL's at `./data-url/client`,
what a site's form shares with them at `./address/react`, and the country
list alone, with none of the address's libraries, at `./countries`.

## Install

```sh
pnpm add @pravahaone/payload-fields
```

`payload` (in the range `peerDependencies` names) is a peer, and so is
`@payloadcms/translations` at the same version, for its types;
`libphonenumber-js` is an optional one for an app that loads `./phone`,
`lib-address` for one that loads `./address`, `@payloadcms/plugin-seo` for
one that loads `./seo`, and `@payloadcms/ui` and React for one whose panel
shows the address's Google components, a phone row's label or the data
URL's picker.

## Use

```ts
import { buildConfig } from 'payload'

import { payloadFields } from '@pravahaone/payload-fields'
import { hoursField } from '@pravahaone/payload-fields/hours'

export default buildConfig({
  collections: [{ slug: 'branches', fields: [hoursField()] }],
  plugins: [payloadFields()],
})
```

- `nameFields({ honorifics? })`: schema.org/Person's five name parts as
  flat sibling fields in two rows, none required: `givenName`,
  `familyName`, `honorificPrefix` (Mr, Mrs, Ms, Dr, Rev, Prof, then your
  app's own `honorifics`), `additionalName` and `honorificSuffix` (Jr, Sr,
  PhD). `composeName(parts, prefixes?)` writes the full name the parts
  make, titles by their labels; `honorificPrefixOptions`,
  `HONORIFIC_SUFFIX_OPTIONS` and `honorificLabel` are the lists a form or
  a reader shares. It imports nothing at run time, so a browser takes it.
- `genderField(genders, overrides?)`: an optional `gender` select over
  your app's list, each option a lowercase code and a label (one string or
  one per language); `GENDER_OPTIONS` is female, male, other and prefer not
  to say in English and Spanish, and `checkedGenders` refuses a bad list
  at boot.
- `phoneNumberField({ defaultCountry, name?, required?, unique? })`: a
  text field that stores a number as E.164 (`+442079460958`) on every write
  path: one without a `+` resolves against `defaultCountry()`, read on each
  write, and a number that does not parse is refused with
  `INVALID_PHONE_NUMBER`; `unique` makes it a claim, indexed.
  `normalizePhoneNumber(value, country)` is the same parse for a hook that
  runs before the field's, and `formatPhoneDisplay` the international form
  for reading. It imports `libphonenumber-js`, which a browser takes too.
  `phoneFields({ defaultCountry, placeholder?, required?, unique? })` is
  that number, named `number`, with its parts beside it as `text`
  siblings, set from it on every write: a read-only `country` (ISO 3166-1
  alpha-2), `ext` (typed, or read from the number) and a hidden
  `nationalNumber`, so a reader needs no second parse. A number from
  another country is typed with its `+`; the country is not a choice.
- `addressFields({ defaultCountry })`: a postal address as flat sibling
  fields named as schema.org/PostalAddress names them (`streetAddress`,
  `extendedAddress`, `city`, `state`, `postalCode`, `country`), for an
  array's row or a named group; the postal code is held to the row's country's
  pattern, or the default's, and refused with `INVALID_POSTAL_CODE`, and the
  country select names each country in the panel's language.
  `placeIdFields()` and `coordinatesField()` add what a map link reads.
  Beside them: `addressRules` and `isPostalCodeValid` (Google's address
  metadata through `lib-address`), the country list (`COUNTRY_CODES`,
  `countryLabel`, `countryOptions`), and a printed address and its map
  links (`addressLines`, `formatAddressLine`, `appleMapsUrl`,
  `googleMapsUrl`).
- `googleAddressValidation({ apiKey, uspsCass? })`: Google's place search
  and Address Validation for an address, with your app's browser key
  handed to the admin components as `clientProps`: `search` goes above the
  address's fields, `columns` (the verdict and when it was reached, hidden)
  beside them and `check`, a "Validate address" action, below them. Without
  a key both components render nothing, and nothing gates a save.
  `./address/react` holds what a site's form shares with them: a
  country's format as a hook (`useAddressFormat`, `subdivisionKey`…),
  `loadGoogleMapsScript` and `validateAddress(input, { apiKey, uspsCass })`.
- `hoursField({ description? })`: an `hours` array of rows: `days`
  (schema.org's day names, `DAYS`), `opens` and `closes` as `HH:MM` on a
  24-hour clock, and a localized `note` saying what the row is for.
  `HoursRow` is a row as a document carries it.
- `metaTab({ image?, media? })` and `metaGroup(…)`: `@payloadcms/plugin-seo`'s
  fields under `meta`, as a tab or a named group, placed by the collection
  that carries them, as Payload's templates place them: the overview, the
  title, the image from `media` (default `media`; `image: false` leaves it
  out) and the description, and the preview. The plugin finds them and
  generates for them.
- `encryptedField(field, { keys })`: wraps a `text` or `textarea` field
  so its value is stored as Payload's `v1:` envelope (AES-256-GCM, from
  `payload.encrypt`) under your app's keys, never `PAYLOAD_SECRET`, so the
  two rotate apart. `keys` is `(payload) => readonly string[]`, read on
  each call: the first key writes, every key reads, so a key is rotated by
  putting the new one first, then running `payload fields:reencrypt`
  (with `payloadFields()` installed) to write every value again under it. A write with no key, or a first key shorter
  than `SHORTEST_ENCRYPTION_KEY` (32) characters, throws rather than store
  plaintext, and every string is encrypted, one that looks like an
  envelope too; an empty value stays `null`; a value no key opens reads as
  `null`, and a save that does not send it keeps it as stored, so a key put
  back reads it again. The wrapped field's own `validate` and hooks see
  plaintext. Since ciphertext is random, `index`, `unique`, `hasMany` and
  `localized` are refused, and the panel offers no column, filter or
  group-by on it. It keeps the value from whoever reads a backup or the
  database, not from whoever can write to the database: an envelope is not
  bound to its row. `encryptValue`,
  `decryptValue` and `isEncrypted` are the same for a hook that decrypts by
  hand. The cipher is reached through the `payload` argument, so it adds no
  dependency. Payload validates after a field's `beforeChange` hooks, so
  the wrapped `validate` (Payload's own where the field sets none) is
  handed the decrypted value.
- `dataURLField({ name, label?, required?, mimeTypes?, maxBytes?, normalize? })`
  is one small file kept in a `text` field as a data URL,
  `data:<type>;base64,<bytes>`, with no file storage. Every write is
  checked on the server, by `validate` and again before it is stored: the
  shape, canonical base64, the decoded size against `maxBytes` (default
  128 KiB), and the type read from the file's first bytes, which must match
  the declared one and be among `mimeTypes` (PNG, JPEG and WebP, the
  default and the only types it can recognize by content; SVG is never
  accepted), each refusal worded in the panel's language. A value a save
  leaves as it was is not checked again, so a narrower `mimeTypes` or
  `maxBytes` holds new files only. `normalize(bytes, mimeType)` is your
  app's own processing of a new file (metadata stripped, resized), and its
  result is checked again; the package depends on no image library. `bytesOf(value)`
  answers `{ bytes, mimeType }` for a server reading the file. The panel
  shows `DataURLInput` from `./data-url/client`: a file picker, a preview
  and a remove button, which check the size, and the type read from the
  file's bytes rather than its name, for the editor's sake. Wrapped in `encryptedField`, the plaintext is checked and then
  encrypted; stored, it is about 2.7 times the file.
- `payloadFields()`: merges the fields' panel strings, the
  `payload-fields:*` keys, into every language your app enables, under your
  app's own values, so an app rewords any of them in `i18n.translations`.
  They are in English and Spanish, the built-in titles, suffixes and days
  among them; another language takes English. A plugin that builds
  collections on these fields installs it; installing it twice changes
  nothing. `@pravahaone/payload-fields/translations/languages/all` exports
  the strings by Payload's language code with their types
  (`FieldsTranslations`, `FieldsTranslationKeys`), and
  `…/translations/languages/*` each language's table, as Payload's own
  plugins export theirs.

`pnpm check:install` packs the package and installs it into a bare
project outside the workspace with `payload` and `@payloadcms/translations`
alone, where every entry but
the phone's, the address's, `./seo` and `./data-url/client` loads, and each of those once its
libraries are added.

## Documentation

The guide to this package is [apps/docs/content/docs/fields.mdx](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/fields.mdx).

## Tested on

The Payload beta the repository builds and tests against, the lowest
the range in `peerDependencies` accepts.

## License

MIT; see the repository's `LICENSE`.
