# @pravahaone/payload-profile

A Payload plugin for member accounts: sign-in through Better Auth on your
`users` collection, the details a member keeps about themselves, and the
account's life from sign-up to erasure.

It is for Payload 4, which is in beta; the peer range starts at
`4.0.0-beta.15`.

- Sign-in by password, Google, Apple, passkey, emailed link or emailed code, with optional two-step verification
- Verified email addresses and phones, postal addresses and an optional encrypted birthdate on each account
- Closing an account, with a recovery window, then erasure
- Erasing, memorializing and merging accounts, done by staff, and a merge a member starts for their own two accounts
- Related people a member sees, ends and invites by a link, and `getRelatedPeople(req)` for other plugins to read
- A journal of each step in an account's life, and a download of a member's own data
- Staff notes and private documents about a member
- Records your app keeps by email address, linked to the account that verifies it

## Install

```sh
pnpm add @pravahaone/payload-profile @pravahaone/payload-fields @pravahaone/payload-messaging
```

`payload`, `@payloadcms/translations`, `@payloadcms/ui`, `react`,
`react-dom` and `@pravahaone/payload-fields` are peer dependencies, so the
plugin uses your app's copies. Install `@pravahaone/payload-fields` at the
plugin's version, because your app's import map loads its admin
components. `@tanstack/react-query` is needed only for the `client/react`
hooks. Better Auth is installed with the plugin, and
`@pravahaone/payload-messaging` is a peer dependency too.

The database adapter must make text ids. Set `idType: 'uuidv7'` (or
`'uuid'`) on Payload's PostgreSQL or SQLite adapter. With number ids, the
plugin refuses to start.

## Use

```ts
import { buildConfig } from 'payload'

import { profilePlugin } from '@pravahaone/payload-profile'

// Your app's own rules: here, by the `roles` on each user.
const hasRole =
  (...roles: string[]) =>
  ({ req }: { req: { user: { roles?: string[] } | null } }) =>
    Boolean(req.user?.roles?.some((role) => roles.includes(role)))
const isAdmin = hasRole('admin')
const isStaff = hasRole('admin', 'staff')

export default buildConfig({
  serverURL: 'https://example.com',
  csrf: ['https://example.com'],
  // ...
  plugins: [
    profilePlugin({
      access: {
        manageCredentials: isAdmin,
        updateUsers: isStaff,
        eraseUsers: isAdmin,
        writeUserRecords: isStaff,
        manageUserRecords: isAdmin,
        memorializeUsers: isAdmin,
        mergeUsers: isAdmin,
        readUsers: isStaff,
        reassignUserRecords: isAdmin,
      },
      auth: {
        baseUrl: 'https://example.com',
        secret: process.env.BETTER_AUTH_SECRET,
      },
    }),
  ],
})
```

Set `csrf` to your site's origins: a request from any other origin is
treated as signed out. The plugin changes your `users` collection, and
turns off Payload's own password sign-in. Read
[What the plugin changes in users](https://pravahaone.github.io/payload-plugins/docs/profile#what-the-plugin-changes-in-users)
before installing it on an existing app.

Then generate your app's types and create a migration:

```sh
pnpm payload generate:types
pnpm payload migrate:create
```

No migration ships in the package. `migrate:create` writes yours from the
collections and fields the plugin adds to your config.

The plugin ships no site pages. Your app builds the sign-in and account
pages, and the pages the plugin's emails link to. See
[Account screens](https://pravahaone.github.io/payload-plugins/docs/profile/account-screens).

## Options

`access` is required. Every other option is optional. The plugin reads
nothing from the environment. At start-up, it logs a warning for a missing
`auth.baseUrl`, for birthdates without an encryption key, and for a key too
short to be random.

| Option                                                                                                                                                                         | Type                                           | Default                                       | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `access.readUsers`, `.updateUsers`, `.manageCredentials`, `.writeUserRecords`, `.manageUserRecords`, `.mergeUsers`, `.eraseUsers`, `.memorializeUsers`, `.reassignUserRecords` | `({ req }) => boolean`                         | required                                      | Who does the staff work on accounts. Each one is described in [Decide who does the staff work](https://pravahaone.github.io/payload-plugins/docs/profile#decide-who-does-the-staff-work). A member can always read and change their own account.                                                                                                                                                                                                                                                                                                                                                       |
| `disabled`                                                                                                                                                                     | `boolean`                                      | `false`                                       | Adds only what shapes the database, so its schema stays the same, as Payload's plugin template does: the collections, Better Auth's among them, the fields on `users`, and the jobs' tasks. The data stays, so closed accounts are still erased and expired data purged; the record claims do nothing. Nobody can sign in: Better Auth's routes and session are not added, and Payload's password sign-in stays off. No other endpoint, start-up check, admin panel view or email on a write is added. The hooks on `users` that keep its data consistent stay, erasure's and the delete's among them. |
| `auth.baseUrl`                                                                                                                                                                 | `string`                                       | none                                          | The origin Better Auth builds its links on. Without it, links in emails are relative and cannot be clicked.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `auth.secret`                                                                                                                                                                  | `string`                                       | none                                          | Better Auth's secret, which signs sessions. Without it, Better Auth reads `BETTER_AUTH_SECRET`. A placeholder value (`YOUR_…_HERE`) stops a production build or start.                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `auth.trustedOrigins`                                                                                                                                                          | `string[]`                                     | none                                          | Other origins your site answers at, such as a preview's address. Sign-in and the captcha accept them too.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `auth.translations`                                                                                                                                                            | `Record<string, Record<string, string>>`       | none                                          | Better Auth's error messages by language code, merged over its own. Use it to change a message or add a language.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `auth.breachedPasswords`                                                                                                                                                       | `boolean \| 'bestEffort'`                      | `false`                                       | Also refuse a new password that Have I Been Pwned knows from a data breach. Only the first five characters of its SHA-1 are sent. With `true`, a check that fails or takes more than five seconds refuses the request, and the person is asked to try again in a few minutes. With `'bestEffort'`, the password is accepted then and the failure logged.                                                                                                                                                                                                                                               |
| `auth.ipAddress`                                                                                                                                                               | `{ ipAddressHeaders?, trustedProxies? }`       | none                                          | Where Better Auth reads the visitor's address, which its rate limits count by: the headers to read, and the proxies whose addresses a forwarded header may end with (addresses or CIDR ranges). Without it, one address in `x-forwarded-for`. An invalid entry stops the start. See [Behind a proxy](https://pravahaone.github.io/payload-plugins/docs/profile/sign-in#behind-a-proxy).                                                                                                                                                                                                                |
| `twoFactor.mode`                                                                                                                                                               | `'voluntary' \| 'mandatory'`                   | `'voluntary'`                                 | `mandatory` turns two-step verification on for every account, at creation or at its next password sign-in, and refuses to turn it off. See [Make two-step verification mandatory](https://pravahaone.github.io/payload-plugins/docs/profile/sign-in#make-two-step-verification-mandatory).                                                                                                                                                                                                                                                                                                             |
| `twoFactor.emailAndTextFallback`                                                                                                                                               | `boolean`                                      | `false`                                       | Keep the emailed and texted code, and the emailed link, for an account that has a passkey or an authenticator app. The mailbox alone then opens every account again. See [Which second step is offered](https://pravahaone.github.io/payload-plugins/docs/profile/sign-in#which-second-step-is-offered).                                                                                                                                                                                                                                                                                               |
| `signIn.password`, `.emailLink`, `.emailCode`, `.passkey`                                                                                                                      | `boolean`                                      | `true`                                        | Each `false` turns one way in off, for the server and the sign-in screens alike: the password, the emailed link (which also signs up), the emailed code, the passkey. A way that is off is not counted for an account that already holds it. A set-up nobody could join stops the start: no password, no emailed link and no Google, or no password with neither the emailed link nor the code                                                                                                                                                                                                         |
| `signIn.passkey.rpID`                                                                                                                                                          | `string`                                       | the host of `auth.baseUrl`                    | The domain passkeys are bound to: the host of `auth.baseUrl` or a parent domain of it, such as `example.org` for `www.example.org`. It needs `auth.baseUrl`; any other domain stops the start. Set it before members add passkeys: after a change, the passkeys already stored no longer sign anyone in. See [The domain of passkeys](https://pravahaone.github.io/payload-plugins/docs/profile/sign-in#the-domain-of-passkeys).                                                                                                                                                                       |
| `captcha`                                                                                                                                                                      | Better Auth's `CaptchaOptions`                 | none                                          | Better Auth's captcha on email and password sign-up and on "which address did I use?". Without it, neither has a captcha.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `social.google`, `social.apple`                                                                                                                                                | `{ clientId, clientSecret }`                   | none                                          | Sign-in with Google or Apple. A provider is offered when both values are set.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `social.apple.relayRegistered`                                                                                                                                                 | `boolean`                                      | `false`                                       | Says the sending domain is registered with Apple, for mail to a member who keeps their address private. Until it is set, the plugin warns at start-up.                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `signup.requireFirstName`                                                                                                                                                      | `boolean`                                      | `false`                                       | Whether sign-up asks for a first name.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `signup.defaultPostLoginPath`                                                                                                                                                  | `string`                                       | the locale home page                          | Where a member lands after signing in when there is nowhere more specific, without a locale (`/account`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `signup.defaultTimezone`                                                                                                                                                       | `string`                                       | none                                          | The IANA time zone a new account gets when none was captured.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `currentTermsVersion`                                                                                                                                                          | `(payload) => Promise<PublishedTerms \| null>` | none                                          | The terms of use a member must have accepted: their `version` (`null` where there is none) and the id of the published text (`versionId`). The content plugin's `getTermsVersion` returns both.                                                                                                                                                                                                                                                                                                                                                                                                        |
| `memberPolicy`                                                                                                                                                                 | `Partial<MemberPolicy>`                        | `memberPolicyDefaults`                        | Age rules: `collectBirthdate` (`false`), `ageOfMajority` (18), `minimumAge` (16) and `restrictMinorAccounts` (`true`). See [Collect a birthdate](https://pravahaone.github.io/payload-plugins/docs/profile/member-details#collect-a-birthdate).                                                                                                                                                                                                                                                                                                                                                        |
| `crypto.encryptionKeys`                                                                                                                                                        | `string[]`                                     | `[]`                                          | Random secrets for encrypting the birthdate with Payload's `encrypt`. The first key encrypts, and every key decrypts. Without keys, a birthdate cannot be saved.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `genders`                                                                                                                                                                      | `GenderOption[]`                               | `GENDER_OPTIONS`                              | The genders a member may give, each a lowercase code and a label. The built-in four are female, male, other and prefer not to say. Pass the same list to the reservation plugin.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `honorifics`                                                                                                                                                                   | `{ value, label, staffOnly? }[]`               | `HONORIFIC_PREFIX_OPTIONS`                    | Titles in place of the built-in Mr, Mrs, Ms, Dr, Rev and Prof. Spread the built-in list in to keep it. Only staff can set one marked `staffOnly`.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `honorificSuffixes`                                                                                                                                                            | `{ value, label }[]`                           | `HONORIFIC_SUFFIX_OPTIONS`                    | Suffixes in place of the built-in Jr, Sr and PhD. Spread the built-in list in to keep it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `tiers`                                                                                                                                                                        | `{ value, label, parent? }[]`                  | `[]`                                          | Standings a person can hold with your organization, such as member or volunteer. With none, `users` has no `tiers` field. See [Record a person's tiers](https://pravahaone.github.io/payload-plugins/docs/profile/member-details#record-a-persons-tiers).                                                                                                                                                                                                                                                                                                                                              |
| `locales`                                                                                                                                                                      | `string[]`                                     | your app's locales, else `['en']`             | The languages a member can choose for emails.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `site.defaultCountry`                                                                                                                                                          | `CountryCode`                                  | the app's country, else `US`                  | The country a phone number is read in when it names none, and that a new address starts in: this option, then the app's country (`admin.custom.country`), then `US`.                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `sms.codeExpiresIn`                                                                                                                                                            | `number`                                       | `300`                                         | How long a texted code that verifies a phone number stays valid, in seconds: a whole number from 60 to 3600. The text that carries the code names this time in whole minutes, rounded down. A texted second-step code keeps Better Auth's own life.                                                                                                                                                                                                                                                                                                                                                    |
| `sms.consent`                                                                                                                                                                  | `{ words }`                                    | none                                          | A consent to texts, asked with your own words by locale: `{ words: { en: '...' } }`. A phone row then keeps whether the member ticked the box, when, and your words in the locale the page named, in `smsConsent`. The codes the plugin texts do not wait for it. See [Ask for consent to texts](https://pravahaone.github.io/payload-plugins/docs/profile/member-details#ask-for-consent-to-texts).                                                                                                                                                                                                   |
| `sms.countries`                                                                                                                                                                | `string[]`                                     | `[site.defaultCountry]`                       | The countries, as ISO codes, whose numbers the plugin texts: phone verification and a texted second-step code. Set the same list at your SMS provider.                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `address.check`, `address.search`                                                                                                                                              | `AddressComponent`                             | Google's                                      | Your own admin component, by import-map path, in place of Google's check below each postal address or its search above it. See [another provider](https://pravahaone.github.io/payload-plugins/docs/fields#use-another-address-provider).                                                                                                                                                                                                                                                                                                                                                              |
| `address.google`                                                                                                                                                               | `{ apiKey?, uspsCass? }`                       | none                                          | Google's place search and Address Validation on postal addresses, with your browser key. `uspsCass: true` adds the USPS check for United States addresses.                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `avatars.gravatar`                                                                                                                                                             | `boolean`                                      | `false`                                       | Show a member's Gravatar when no uploaded or social picture of theirs is shown. The viewer's browser loads it from Gravatar, which receives a hash of the member's email and the viewer's IP address. Where the site sets no `admin.avatar`, it also decides the admin panel's account picture: Gravatar when on, Payload's default when off.                                                                                                                                                                                                                                                          |
| `avatars.social`                                                                                                                                                               | `boolean`                                      | `false`                                       | Show the picture a social sign-in gave a member, such as a Google profile photo. The viewer's browser loads it from the provider, which receives the viewer's IP address.                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `avatars.upload`                                                                                                                                                               | `boolean`                                      | `false`                                       | Take and show a picture a member uploads. It is kept on the account, in the `image` field, and comes before a social sign-in's picture and Gravatar. The value is 8,192 characters at most, and it must begin as the JPEG, PNG or WebP picture it names; any other value is refused on every route. When off, Better Auth's `/update-user` refuses a new one, and one already stored is kept but not shown. With every source off, a member shows the generated avatar: their initials on a color.                                                                                                     |
| `documents.staticDir`                                                                                                                                                          | `string`                                       | `user-documents` beside the working directory | Where local storage keeps the documents staff upload for members. Keep it outside `public/`. A storage adapter, if your app has one, keeps them instead.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `records`                                                                                                                                                                      | `{ collection, email, link, where? }[]`        | `[]`                                          | Your app's records that carry an email address, linked to the account that verifies it. See [Example](#example).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `recordLabels`                                                                                                                                                                 | `Record<string, string>`                       | profile's own                                 | What a member is told each record is, by `collection.field`: a plural message key that takes `{count}`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `incidentalRecords`                                                                                                                                                            | `string[]`                                     | profile's own                                 | Rows about a person, by `collection.field`, that move with them in a merge but are not counted as theirs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `recovery.windowDays`                                                                                                                                                          | `number`                                       | `30`                                          | Days a closed account can be restored, and keeps its email address.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `recovery.eraseAfterWindow`                                                                                                                                                    | `boolean`                                      | `true`                                        | Erase a closed account once its recovery window ends. A memorialized account is left alone.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `recovery.warningDays`                                                                                                                                                         | `number`                                       | `7`                                           | Days before that erasure that the member is emailed a warning. `0` sends none.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `overrides.<name>`                                                                                                                                                             | `CollectionOverride`                           | none                                          | `({ defaultCollection }) => CollectionConfig`, as in Payload's ecommerce plugin, for `pendingEmailLinks`, `userDocuments`, `userJournal`, `userMergeRequests` and `userNotes`. The slug cannot change.                                                                                                                                                                                                                                                                                                                                                                                                 |

An authenticator app and a passkey prompt name your site by the messaging
plugin's `site.name`, else by the host of Payload's `serverURL`.

## Example

Link existing records to an account once it verifies the address they were
made with. `email` is the field that holds the address and `link` is the
relationship to `users`. This is from the plugin's tests:

```ts
profilePlugin({
  // ...
  records: [
    { collection: 'donations', email: 'email', link: 'donor' },
    {
      collection: 'seats',
      email: 'contact.email',
      link: 'holder',
      where: { hosted: { not_equals: true } },
    },
  ],
})
```

A collection your app does not have is skipped. See
[Link the records a person holds](https://pravahaone.github.io/payload-plugins/docs/profile/member-details#link-the-records-a-person-holds)
for when the links are made.

## With other plugins

- **Fields** (`@pravahaone/payload-fields`) is a required peer. The name,
  address and phone fields are its.
- **Messaging** (`@pravahaone/payload-messaging`) sends the plugin's emails
  and texts. Add `messagingPlugin` to send them from your own sender, and
  only after the change they report is saved. To verify phones, it also
  needs an SMS gateway.
- **Content** (`@pravahaone/payload-content`) gives `getTermsVersion`
  for `currentTermsVersion`.
- **MCP** (`@payloadcms/plugin-mcp`): `agentSessionTokens` from
  `@pravahaone/payload-profile/agents` lets a member's AI agent sign in as
  them. See
  [Let a person's AI agent sign in](https://pravahaone.github.io/payload-plugins/docs/profile/sign-in#let-a-persons-ai-agent-sign-in).
- Each plugin sets its own place in the order, so the order of the
  `plugins` list does not matter.
- **Access plugins.** The plugin's access rules are its collections' and
  fields' own `access`. A plugin that replaces a collection's `access`, as
  `@shefing/authorization` does, removes them without an error, and private
  account details become readable. A plugin that adds its rules with `and`,
  as `@shefing/abac` and `@payloadcms/plugin-multi-tenant` do, keeps them.

## Tested on

Payload `4.0.0-beta.15`. The peer range is
`>=4.0.0-beta.15 <4.0.0-canary || >=4.0.0-rc.0 <5`.

## Limits

- The plugin ships no site pages. Your app builds sign-in, sign-up, the
  account pages and the pages its emails link to.
- The auth collection's slug must be `users`.
- Payload's own password sign-in is turned off on `users`. The admin panel
  signs in through Better Auth.
- The plugin makes nobody an administrator. Who can open the admin panel
  is still your `users` collection's `access.admin`.
- Where your `users` collection sets no `access` for an operation, a
  member reads and updates only their own account. `readUsers` reads
  everyone's, `updateUsers` adds and updates them, and `eraseUsers`
  deletes them.
- Phone numbers are verified, never used to sign in. Without an SMS
  gateway, they cannot be verified.
- Texts go only to the countries in `sms.countries`. A phone verification
  code is kept in clear for its five minutes: Better Auth's phone plugin
  cannot store it as a hash.
- The database adapter must make text ids.
- Jobs run only when your app runs Payload's job queue.
- A member sees and invites only five relationship types: spouse or
  partner, parent, child, sibling and other family.

## Documentation

- [Guide](https://pravahaone.github.io/payload-plugins/docs/profile)
- [Guide source](https://github.com/pravahaone/payload-plugins/tree/main/apps/docs/content/docs/profile)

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

`dev/payload.config.ts` is a test app. `dev/standalone.config.ts` runs the
plugin alone with an overridden collection and a shorter recovery window.
The `dev/` apps, the scripts and the tests are not published.

## License

MIT. See the repository's `LICENSE.md`.
