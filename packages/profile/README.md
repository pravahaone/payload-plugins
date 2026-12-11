# @pravahaone/payload-profile

The account model for a Payload 4 site: Better Auth on the `users`
collection, the profile fields a member keeps about themselves, and the
account lifecycle from verification to erasure. It is a Payload plugin in
the shape of the first-party ones: your app installs it, passes
what it holds, and generates its own types and migrations.

## Install

```sh
pnpm add @pravahaone/payload-profile
```

`@pravahaone/payload-fields` goes in beside it.

The plugin depends on `@pravahaone/shared` for its helpers, and on `@pravahaone/payload-messaging` for its
mail and texts, and on Better Auth's `@better-auth/i18n` (136 KB, nothing
beyond Better Auth) for its errors in the request's language; each comes
with it, and none is a platform: the plugin requires nothing of Pravaha.
`@pravahaone/payload-fields`, for the name, address and phone fields, is a
peer your app installs at the plugin's version, since the panel's row
labels a member's addresses and phones name are fields' and your app's
import map resolves them from your app. `payload` is a peer, and so are Payload's own `@payloadcms/translations`
and `@payloadcms/ui`: your app's copies, in the range `peerDependencies` names, at the one version Payload releases them at and checks at boot.

The database must make text ids. Better Auth is told the database makes
every id and reads each as text, and Payload's PostgreSQL and SQLite
adapters make numbers unless told otherwise, so set `idType: 'uuidv7'` (or
`'uuid'`) on the adapter. On numeric ids the plugin refuses to boot, since
sign-up would fail when the account is linked.

The module's sections, the account and sign-in screens with
better-auth-ui's copies, are in `@pravahaone/next/profile`, the binding to
Next.js, so an app that installs the plugin alone
takes none of their libraries.

## Use

```ts
import { buildConfig } from 'payload'

import { profilePlugin } from '@pravahaone/payload-profile'

// Your app's own rules, written as Payload's ecommerce template writes one.
const hasRole =
  (...roles: string[]) =>
  ({ req }: { req: { user: { roles?: string[] } | null } }) =>
    Boolean(req.user?.roles?.some((role) => roles.includes(role)))
const isAdmin = hasRole('admin')
const isStaff = hasRole('admin', 'staff')

export default buildConfig({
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
      auth: { baseUrl: 'https://example.org' },
    }),
  ],
})
```

The links in the account's mail are built on Payload's `serverURL`, as
every plugin's are. The plugin extends your app's `users`
collection where your app declares one, and brings a minimal one where it does not. It installs the account
collections it owns (`pending-email-links`, `user-documents`,
`user-journal`, `user-merge-requests`, `user-notes`), Better Auth's own
(`sessions`, `accounts`, `verifications`, `passkeys`,
`twoFactors`, `rateLimits`), its endpoints, and its panel strings under the `profile` translation
namespace, each string overridable from `config.i18n.translations`.

Better Auth's session signs a request in only from the origins the
config's `csrf` lists, as Payload's own cookie does: one whose `Origin`
names another reads as signed out. Set `csrf` to the site's origins; an
empty list checks nothing.

Nothing is read from the environment, as Payload's plugins read none: an
app passes what it holds, its `payload.config.ts` reading the
environment inline:

```ts
profilePlugin({
  access,
  auth: {
    baseUrl: process.env.SITE_URL,
    secret: process.env.BETTER_AUTH_SECRET,
  },
  crypto: { encryptionKeys: process.env.FIELD_ENCRYPTION_KEYS?.split(',') },
  signup: { requireFirstName: process.env.REQUIRE_FIRST_NAME === 'true' },
})
```

At init the plugin warns, through `payload.logger`, of
options a member would otherwise meet first: no `auth.baseUrl`, birthdates
collected with no encryption key, a key too short to be random.

After installing, generate your app's types and a migration:

```sh
pnpm payload generate:types
pnpm payload migrate:create
```

No migration ships in the package; your app's generated types describe the
plugin's collections under your app's own slugs, with each field's
description as its JSDoc.

## Jobs

| Task                         | Queue     | When                                                                                                                                              |
| ---------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profileClaimRecords`        | `default` | With `records` only: queued as an account gains an address.                                                                                       |
| `profileClaimNewRecords`     | `default` | With `records` only: every 15 minutes.                                                                                                            |
| `profileDeleteExpired`       | `default` | Every day at 03:40: deletes expired sessions, verifications, rate-limit rows and address links, and clears expired closure, undo and merge links. |
| `profileEraseClosedAccounts` | `default` | Daily at 03:40: warns, then erases, the closed accounts whose recovery window has ended (`recovery.eraseAfterWindow`).                            |

Payload runs a task only when your app runs its job queue: `GET
/api/payload-jobs/run` on a schedule, which also queues the scheduled
tasks, with `allQueues=true` where messaging's `mail` queue is in use.
Payload's run endpoint admits only the panel's users by default, so a cron
that calls it needs `jobs.access.run` (a secret it sends, checked there).

## Options

Every option but `access` is optional; the default is what an
unconfigured app gets.

| Option                                                                                                                                                                         | Type                                           | Default                                       | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `access.readUsers`, `.updateUsers`, `.manageCredentials`, `.writeUserRecords`, `.manageUserRecords`, `.mergeUsers`, `.eraseUsers`, `.memorializeUsers`, `.reassignUserRecords` | `({ req }) => boolean`                         | required                                      | Your app's staff permissions on people's accounts: who reads a person's whole record, who corrects it, who changes what proves who they are, who writes notes and documents about them and who removes them, who merges, erases or memorializes an account, and who moves records between accounts. A member keeps their own record whatever they say. A Pravaha site passes `fromRoles(PROFILE_PERMISSIONS)`.                                         |
| `address.google`                                                                                                                                                               | `{ apiKey?, uspsCass? }`                       | none                                          | Google's place search and Address Validation on a member's addresses, with your app's browser key; without a key, neither shows.                                                                                                                                                                                                                                                                                                                       |
| `avatars.gravatar`                                                                                                                                                             | `boolean`                                      | `false`                                       | Show a member's Gravatar where they have no photo: `/users/me` then carries its address. The viewer's browser loads it from Gravatar, which receives a hash of the member's email and the viewer's IP address.                                                                                                                                                                                                                                         |
| `auth.baseUrl`                                                                                                                                                                 | `string`                                       | none                                          | The absolute origin auth links are made against. Absent, Better Auth writes relative links, which cannot be clicked from mail.                                                                                                                                                                                                                                                                                                                         |
| `auth.trustedOrigins`                                                                                                                                                          | `string[]`                                     | none                                          | The other origins the site answers at (a Vercel preview's branch address): sign-in and the captcha are accepted from them too.                                                                                                                                                                                                                                                                                                                         |
| `auth.secret`                                                                                                                                                                  | `string`                                       | none                                          | Better Auth's secret, which signs sessions. Absent, Better Auth reads `BETTER_AUTH_SECRET` from the environment itself. The example file's placeholder (`YOUR_…_HERE`) stops a production build or start.                                                                                                                                                                                                                                              |
| `auth.translations`                                                                                                                                                            | `Record<string, Record<string, string>>`       | none                                          | Better Auth's error messages by language code, each an error code to its message, merged over Better Auth's own dictionaries. This overrides a message, or adds a language Better Auth has no dictionary for. A page's request is worded in the page's language, which the auth client sends as `Content-Language`; any other in the language Payload resolves (its `payload-lng` cookie, then `Accept-Language`, among `i18n.supportedLanguages`).    |
| `auth.requireTwoFactor`                                                                                                                                                        | `({ req }) => boolean`                         | nobody                                        | Whether an account must sign in with two factors: its password then a code, or a passkey. An emailed link, an emailed code and a social provider then open no session for it, and say how to sign in once the mailbox or provider is proven. A Pravaha site passes `twoFactorByRoles`: the holders of a role that asks for two-step verification, enforced or not.                                                                                     |
| `auth.breachedPasswords`                                                                                                                                                       | `boolean`                                      | `false`                                       | Whether a new password is also checked against Have I Been Pwned's breached passwords. Only the first five characters of the password's SHA-1 are sent. When the service cannot be reached, the password is accepted and the failure is logged.                                                                                                                                                                                                        |
| `captcha`                                                                                                                                                                      | Better Auth's `CaptchaOptions`                 | none                                          | Better Auth's captcha plugin on email/password sign-up, the provider and its secret your app's; `endpoints` is `['/sign-up/email']` unless given, since the panel's login sends no token. Absent, sign-up is unprotected. A Pravaha site passes `turnstileCaptcha(…).auth`, Turnstile on `TURNSTILE_SECRET_KEY`.                                                                                                                                       |
| `overrides.<name>`                                                                                                                                                             | `CollectionOverride`                           | none                                          | `({ defaultCollection }) => CollectionConfig`, as Payload's ecommerce plugin takes: the plugin's own collection in, as your app would have it out, its fields, hooks and the rest merged by your app. The slug stays. Names: `pendingEmailLinks`, `userDocuments`, `userJournal`, `userMergeRequests`, `userNotes`.                                                                                                                                    |
| `crypto.encryptionKeys`                                                                                                                                                        | `string[]`                                     | `[]`                                          | Field-level encryption of what a member writes about themselves, through `@pravahaone/payload-fields/encrypted`, on Payload's `encrypt`: random secrets, the first writing and every one reading. Absent, nothing can be encrypted.                                                                                                                                                                                                                    |
| `documents.staticDir`                                                                                                                                                          | `string`                                       | `user-documents` beside the working directory | Where local storage keeps the documents staff upload for members, outside `public/`; a storage adapter, where your app has one, keeps them instead.                                                                                                                                                                                                                                                                                                    |
| `currentTermsVersion`                                                                                                                                                          | `(payload) => Promise<PublishedTerms \| null>` | none                                          | The terms a member must have accepted, read at sign-in: their `version` and the id of the published version of their text (`versionId`); none where your app keeps no terms. `@pravahaone/payload-content` gives `publishedTermsVersion`.                                                                                                                                                                                                              |
| `genders`                                                                                                                                                                      | `GenderOption[]`                               | `GENDER_OPTIONS`                              | The genders a member may give on their profile, an optional field: each a lowercase code and a label, one string or one per language. The built-in four are female, male, other and prefer not to say, in English and Spanish. Pass the reservation plugin the same list.                                                                                                                                                                              |
| `honorifics`                                                                                                                                                                   | `{ value, label, staffOnly? }[]`               | `[]`                                          | Titles a person may be addressed by beyond the built-in ones (Mr, Mrs, Ms, Dr, Rev, Prof), offered after them in the panel, the name forms and the checkout, and in a composed name. One marked `staffOnly` is left off a member's own choices and refused to a member's own write; staff who edit people set it. A code that is not a lowercase code, a built-in one or one given twice, and an empty label, are refused at boot.                     |
| `locales`                                                                                                                                                                      | `string[]`                                     | your app's locales, else `['en']`             | The languages a member may choose for the site's mail and screens: your app's `localization` by default.                                                                                                                                                                                                                                                                                                                                               |
| `memberPolicy`                                                                                                                                                                 | `Partial<MemberPolicy>`                        | `memberPolicyDefaults`                        | Legal age thresholds: whether a birthdate is asked (`collectBirthdate`), the age of full legal capacity, below which an account is restricted (`ageOfMajority`, 18), the youngest age your app accepts a member at, which sign-up states and under which a birthdate is refused (`minimumAge`, 16; 13 suits an app that serves only the United States), and whether a birthdate under `ageOfMajority` restricts the account (`restrictMinorAccounts`). |
| `records`                                                                                                                                                                      | `{ collection, email, link, where? }[]`        | `[]`                                          | Your app's records a person holds by their address: an address an account verifies links the rows at it that no account holds yet, by a queued job, and a sweep every quarter hour links rows written later at an address an account already holds. A collection your app lacks is passed over; under Pravaha, `PRAVAHA_RECORDS`.                                                                                                                      |
| `recordLabels`                                                                                                                                                                 | `Record<string, string>`                       | profile's own                                 | What a member is told each of their records is, by `collection.field` (the relationship to `users` it hangs by): a plural message key taking `{count}`, shown where the account counts what a member holds and before they close it. A record with none is shown under its collection's name; under Pravaha, `PRAVAHA_RECORD_LABELS`.                                                                                                                  |
| `incidentalRecords`                                                                                                                                                            | `string[]`                                     | profile's own                                 | Rows that point at a person without being theirs to lose, by `collection.field`: moved with them when accounts merge, never counted as what they hold. Profile's journal, notes and second factors are among them; under Pravaha, `PRAVAHA_INCIDENTAL_RECORDS`.                                                                                                                                                                                        |
| `recovery.windowDays`                                                                                                                                                          | `number`                                       | `30`                                          | How long an address a member gave up may be reclaimed by them.                                                                                                                                                                                                                                                                                                                                                                                         |
| `recovery.eraseAfterWindow`                                                                                                                                                    | `boolean`                                      | `true`                                        | Erase a closed account once its recovery window ends, by the daily `profileEraseClosedAccounts` task. A memorialized account is left alone.                                                                                                                                                                                                                                                                                                            |
| `recovery.warningDays`                                                                                                                                                         | `number`                                       | `7`                                           | How many days before that erasure the account is mailed a warning. An account is erased only that many days after its warning; `0` sends none.                                                                                                                                                                                                                                                                                                         |
| `signup.defaultPostLoginPath`                                                                                                                                                  | `string`                                       | the locale home page                          | A locale-agnostic landing page (`/account`, not `/en/account`) for a member who signed in with nowhere more specific to go.                                                                                                                                                                                                                                                                                                                            |
| `signup.defaultTimezone`                                                                                                                                                       | `string`                                       | none                                          | The IANA zone a new account gets when nothing more specific was captured.                                                                                                                                                                                                                                                                                                                                                                              |
| `signup.requireFirstName`                                                                                                                                                      | `boolean`                                      | `false`                                       | Whether sign-up demands a first name.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `site.defaultCountry`                                                                                                                                                          | `CountryCode`                                  | `US`                                          | The country a phone number is read in when it names none, and a new address starts in.                                                                                                                                                                                                                                                                                                                                                                 |
| `social.google`, `social.apple`                                                                                                                                                | `{ clientId, clientSecret }`                   | none                                          | Social sign-in; a provider with both values is offered.                                                                                                                                                                                                                                                                                                                                                                                                |
| `tiers`                                                                                                                                                                        | `{ value, label, parent? }[]`                  | `[]`                                          | The standings a person may hold with the organization (member, volunteer, coordinator): a lowercase code, a label (a string or one per language), and a `parent` tier the child implies. With none, `users` has no `tiers` field. Set by `updateUsers`, never by the person; stored with every implied tier; journalled as `tiers-changed`. A bad or repeated code, an empty label, an unlisted parent and a cycle are refused at boot.                |

An authenticator app and a passkey prompt name the site by messaging's
`site.name`, else by the host of Payload's `serverURL`.

## Subpaths

| Import                                                   | Runs in | Holds                                                                                                                                                                                                                              |
| -------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@pravahaone/payload-profile`                            | server  | `profilePlugin`, the options and their reader, `memberPolicyDefaults`, `PROFILE_PERMISSIONS`                                                                                                                                       |
| `@pravahaone/payload-profile/account`                    | server  | The account lifecycle: verification, merge, erasure, the records a person holds                                                                                                                                                    |
| `@pravahaone/payload-profile/auth`                       | server  | The Better Auth server instance and its helpers                                                                                                                                                                                    |
| `@pravahaone/payload-profile/auth/client`                | browser | The Better Auth client                                                                                                                                                                                                             |
| `@pravahaone/payload-profile/client`                     | browser | Panel components                                                                                                                                                                                                                   |
| `@pravahaone/payload-profile/agents`                     | server  | `agentSessionTokens`: `issueToken` and `authenticate` for `@payloadcms/plugin-mcp`'s built-in OAuth, so a person's AI agent signs in with a Better Auth session of theirs, sealed, listed in their Active sessions and ended there |
| `@pravahaone/payload-profile/api`                        | browser | The requests the account screens make, plain functions with no React, named for the record (`saveAccount`, `pendingEmailsOf`, `requestAccountDeletion`, …)                                                                         |
| `@pravahaone/payload-profile/client/react`               | browser | The headless tier: the signed-in member (`useCurrentUser`), Better Auth's session and sign-out (`useSession`, `signOut`), the reads a section keeps on screen as query hooks over `./api`, and the Better Auth change (`setNames`) |
| `@pravahaone/payload-profile/labels`                     | either  | Labels for the account's records                                                                                                                                                                                                   |
| `@pravahaone/payload-profile/lib`                        | either  | Helpers with no Payload in them, the avatar's source among them (`avatarImageSrc`, `gravatarUrl`)                                                                                                                                  |
| `@pravahaone/payload-profile/messages`                   | either  | `profileMessages(locale)`: the site tier's next-intl strings, also shipped as JSON in `messages/`                                                                                                                                  |
| `@pravahaone/payload-profile/options`                    | server  | The options as the plugin resolved them (`profileOptions`) and the sign-in cookies' lifetimes (`COOKIE_DAYS`), without the rest of the plugin                                                                                      |
| `@pravahaone/payload-profile/roles`                      | either  | The capabilities each permission answers under Pravaha's roles (`PROFILE_PERMISSIONS` is the root's too)                                                                                                                           |
| `@pravahaone/payload-profile/types`                      | either  | The document types, resolved through your app's generated types with the module's own as fallback                                                                                                                                  |
| `@pravahaone/payload-profile/translations/languages/all` | either  | The panel's strings by Payload's language code (`translations`), each a Payload `Language`, and their types for an app's `useTranslation`, `ProfileTranslations` and `ProfileTranslationKeys`                                      |
| `@pravahaone/payload-profile/translations/languages/*`   | either  | One language's table (`enTranslations`, `esTranslations`, …) and its `Language` (`en`, `es`, …), to extend or reword as Payload's i18n documentation does its own                                                                  |

## Building your own account UI

The sections in `@pravahaone/next/profile` are one way to draw the account;
an app that draws its own needs none of them and none of the libraries
they draw with (the kit, better-auth-ui), only TanStack Query for the
hooks. It takes three entries:

- `./client/react`, inside your app's TanStack Query client:
  `useCurrentUser()` is the signed-in member's document, read from
  `/api/users/me`,
  and `null` when signed out; `useSession()` and
  `signOut()` are Better Auth's own; the reads a page keeps on screen are
  `useEmails`, `useDocuments`, `useDeletionImpact`, `useSignInMethods`,
  `useEmailChange`, `useEmailLink`, `useAddEmailPreview` and
  `useEnrollmentEligibility`; `useSignInAgain` says when a change was refused
  for want of a recent sign-in, for your app's one dialog.
- `./api`, the requests, plain functions any app calls. A change answers
  an `Outcome` from `@pravahaone/shared`: `{ ok: true, result }` with the
  server's answer, or `{ ok: false, refused }` with the refusal the page
  words by its message key (`refusal.key` in the `profile` namespace). A
  read answers what it read, or nothing where the server did not answer.
  A network failure throws. So does a change to how the account is reached
  or recovered (an address added, promoted or removed, a phone promoted, a
  request to close the account) made on a sign-in more than ten minutes old
  by an account that typed no password: it throws `SignInAgain`, which
  `useSignInAgain` catches once for every form.
- `./types`, the documents (`User`, `UserDocument`, `PendingEmailLink`).

Signing in, signing up, passwords, two-step verification and passkeys are
Better Auth's, through `./auth/client` (`authClient`), under `/api/auth`.
The rest is the plugin's, under `/api`, each answer JSON:

| Request                            | Endpoint                                 | Answer                                                  |
| ---------------------------------- | ---------------------------------------- | ------------------------------------------------------- |
| `saveAccount(userId, changes)`     | `PATCH /users/:id`                       | `{ doc }`, the account as saved                         |
| `acceptTerms()`                    | `POST /users/accept-terms`               | `{ version }`, the terms accepted                       |
| `pendingEmailsOf(userId)`          | `GET /pending-email-links`               | the addresses waiting on their link                     |
| `requestAddEmail(newEmail)`        | `POST /users/request-add-email`          | `{ ok }`; the link is mailed                            |
| `previewAddEmail(token)`           | `POST /users/preview-add-email`          | `{ ok, email, requester }`; who asked, a masked address |
| `confirmAddEmail(token)`           | `POST /users/confirm-add-email`          | `{ ok, alreadyAdded? }`                                 |
| `cancelAddEmail(address)`          | `POST /users/cancel-add-email`           | `{ ok }`                                                |
| `promoteEmail(address, password)`  | `POST /users/promote-email`              | `{ ok, alreadyPrimary? }`                               |
| `removeEmail(address)`             | `POST /users/remove-email`               | `{ ok }`                                                |
| `revertEmail(token)`               | `POST /users/revert-email`               | `{ ok, alreadyReverted? }`                              |
| `requestPhoneVerification(number)` | `POST /users/request-phone-verification` | `{ ok, alreadyVerified? }`; the code is texted          |
| `verifyPhone(number, code)`        | `POST /users/verify-phone`               | `{ ok, alreadyVerified?, becamePrimary? }`              |
| `promotePhone(number)`             | `POST /users/promote-phone`              | `{ ok, alreadyPrimary? }`                               |
| `documentsOf(userId)`              | `GET /user-documents`                    | the files staff keep for the member, newest first       |
| `deletionImpact()`                 | `GET /users/account-deletion-impact`     | `{ counts }`, the member's own records by kind, as rows |
| `requestAccountDeletion(stepUp)`   | `POST /users/request-account-deletion`   | `{ ok }`; the confirmation is mailed                    |
| `confirmAccountDeletion(token)`    | `POST /users/confirm-account-deletion`   | `{ ok, alreadyClosed? }`                                |
| `cancelAccountDeletion()`          | `POST /users/cancel-account-deletion`    | `{ ok }`                                                |
| `confirmMerge(requestId, token)`   | `POST /user-merge-requests/:id/confirm`  | `{ ok, bothConfirmed, side }`                           |

A refusal answers with its status and the refusal's key, either as
Payload's error (`errors[0].data.refusal`) or in the body
(`{ message, refusal }`); `send` reads both into `refused`.

## In an app that is not Pravaha

Without `pravaha()` on the config the plugin registers nothing with a
platform that is not there: your app's `access` decides, mail takes its site from `@pravahaone/payload-messaging`'s context (the site URL and
the kit's theme without Pravaha), and the account's record scan
covers the plugin's own collections. `dev/standalone.config.ts` in the
source tree is that app, and its suite is what the shape is held to.

## Beside other access plugins

The plugin's rules are its collections' and fields' own `access`: an
account's details are its own and staff's, and a member's documents are
theirs to read and staff's to keep. A plugin that replaces a collection's
`access` wholesale, as `@shefing/authorization` does, wipes them on an app
that installs both, and silently: the site still boots, and anyone reads
what was private. One that composes with the access already there by `and`,
as `@shefing/abac` and `@payloadcms/plugin-multi-tenant` do, leaves them
standing.

## Documentation

The guide to this plugin is [apps/docs/content/docs/profile.mdx](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/profile.mdx).

## Tested on

The Payload beta the repository builds and tests against, the lowest
the range in `peerDependencies` accepts.

## Development

The package is built with `swc` for JavaScript and `tsc` for
declarations into `dist/`, which is what the tarball carries beside
`messages/`; in the workspace every subpath resolves to `src/`. `pnpm
build`, `pnpm check` (which first regenerates the dev types and derives
`src/types.fallback.ts` from them, refusing a stale one), `pnpm test:unit`,
`pnpm test:int` (needs Postgres; see `vitest.int.config.ts`). `pnpm
generate:types` writes `dev/payload-types.ts`, which is not committed. The
`dev/` Payload apps and the suites are not published.

## License

MIT; see the repository's `LICENSE`.
