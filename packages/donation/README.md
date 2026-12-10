# @pravahaone/payload-donation

Giving for a Payload 4 site, with or without an account: `donations` is
the ledger, one row per donation whatever the rail, carrying the donor's
email and name and linked to their account where they have one: a card or a recurring
donation arrives from the processor, every other one is a row a staff
member enters or confirms from the payments inbox; `recurring-donations`
is the pointer to what the processor knows of a recurring donation; while
one runs, the plugin refuses the trashing of its donor's account, which is
how a site closes one. A
receipt mails when a donation is recorded; the receipt and the annual
tax-substantiation letter are PDFs the donor's browser renders from what
the plugin serves, each carrying a code a public page verifies. A refund
or a dispute Stripe reports of a gift is kept on its row beside what was
charged (`refundedAmount`, and the statuses `refunded` and `disputed`),
and the receipt, the letter and that page count what stands
(`standingAmountOf`); a part refunded of a payment the gift shared with a
booking is raised for a person instead. It needs the webhook endpoint subscribed to
`charge.refunded`, `refund.failed` and `charge.dispute.created`, `.closed`,
`.funds_withdrawn` and `.funds_reinstated`, which the payment plugin
reads. Where your
app has the location plugin, a donation is for a location, and the legal
entity its receipt prints is the location's or the one the ledger's keeper
named; where not, it is your app's `receipt.issuer`. The ways to give that are
not ways to pay are data on the payment plugin's instructions. It is a
Payload plugin in the shape of the first-party ones: your app
installs it, passes what it holds, and generates its own types and
migrations.

## Install

```sh
pnpm add @pravahaone/payload-donation
```

Each release on GitHub also carries the package's tarball and the
checksums, the other way to install it, as the repository's README says
under
[Install](https://github.com/pravahaone/payload-plugins/blob/main/README.md#install).

The plugin needs `paymentPlugin` (`@pravahaone/payload-payment`) before it
among your app's plugins: the card processor's adapter, the account's one
customer, the one webhook route, the payments inbox a donation is confirmed
from and the global the ways to give are added to are its. It refuses to
boot without it, and says so. `@pravahaone/payload-location` is an
optional peer, read by its collections' slugs and never imported: with it,
a donation names a location and a receipt prints its legal entity; without
it, no donation names a location and every receipt and letter prints
`receipt.issuer`. A guest gives with no account: Stripe's page takes their email, and the
receipt goes there. `@pravahaone/shared` and `@pravahaone/payload-messaging` come with them.
`payload` is a peer, and so are Payload's own `@payloadcms/translations`:
your app's copies, in the range `peerDependencies` names, at the one
version Payload releases them at and checks at boot. `sharp` is a peer
too: your app's copy, the one Payload resizes images with. The plugin
draws the logo and the signature on a receipt or letter with it.

The module's sections are in `@pravahaone/next/donation`, the binding to
Next.js, so an app that installs the plugin alone
takes none of their libraries.

## Use

```ts
import { buildConfig } from 'payload'

import { donationPlugin, type Permission } from '@pravahaone/payload-donation'
import { messagingPlugin } from '@pravahaone/payload-messaging'
import { paymentPlugin, stripeAdapter } from '@pravahaone/payload-payment'

// Your app's own staff rule, as Payload's ecommerce plugin takes one: here,
// users whose `role` is 'staff'.
const staff: Permission = ({ req }) =>
  Boolean(req.user && 'role' in req.user && req.user.role === 'staff')

export default buildConfig({
  // ...
  plugins: [
    messagingPlugin({
      mail: {
        sender: {
          address: 'giving@example.org',
          name: 'Example Organization',
        },
      },
      site: { name: 'Example Organization' },
    }),
    paymentPlugin({
      access: { managePaymentInstructions: staff, reconcilePayments: staff },
      stripe: stripeAdapter({ secretKey, webhookSecret }),
    }),
    donationPlugin({
      access: { manageDonations: staff, readDonations: staff },
      letter: { logo: path.resolve(dirname, 'public/logo.svg') },
      notify: { failedPayments: () => ['giving@example.org'] },
      receipt: { issuer: { legalName: 'Example Organization' } },
    }),
  ],
})
```

With `@pravahaone/payload-location` installed beside it, a donation is for
a location and its receipts are issued by that location's legal entity, in
place of `receipt.issuer`. A Pravaha site passes the platform's
permissions instead (`access: fromRoles(DONATION_PERMISSIONS)`), and the
platform registers the capabilities, roles and paths for it.

The plugin installs its two collections, adds the ways to give to the
platform's payment-instructions global, registers its processor events,
its allocation target for the payments inbox and its gift recorder (a
gift taken in person beside another module's money, such as a house
desk's), and merges its panel strings under the `donation` translation
namespace, each string overridable from
`config.i18n.translations`. Nothing is read from the environment.

After installing, generate your app's types and a migration:

```sh
pnpm payload generate:types
pnpm payload migrate:create
```

No migration ships in the package. Where a release moves data as well as
schema, its changelog entry carries the SQL, and the statements go at the
end of the `up` that `migrate:create` writes, through
``db.execute(sql`…`)``.

## Options

Every option but `access` and `notify` is optional; the default is what an
unconfigured app gets.

| Option                                                | Type                                          | Default                 | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------- | --------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `access.manageDonations`, `access.readDonations`      | `({ req }) => boolean`                        | required                | Your app's staff permissions: who enters, corrects and removes donations and sends receipts, and who reads donations that are not their own. A donor reads their own rows whatever they say. A Pravaha site passes `fromRoles(DONATION_PERMISSIONS)`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `currency`                                            | `string`                                      | `usd`                   | What the give form asks in and a new row's default: one of `usd`, `eur`, `gbp`, `cad`. A Stripe charge in another is raised in the payments inbox, never recorded as a gift.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `accountPath`                                         | `string`                                      | `/account/donations`    | The account page's path the donor's donations are shown on, which the account navigation links to and the plugin reserves.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `captcha.verify`                                      | `(token, action) => Promise<{ ok, reason? }>` | none                    | Your app's captcha check on a visitor's checkout before it is opened, given the token the give page's widget sends and the action `give`; `ok: false` refuses. None: nothing is enforced. A signed-in donor is never asked. A Pravaha site passes `turnstileCaptcha(…).verify`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `letter.logo`                                         | `string`                                      | `public/logo-light.svg` | The organization's logo, an SVG file on disk, rasterized for the letterhead of the receipt and the annual letter. The default is under the working directory.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `notify.failedPayments`                               | `({ payload, req }) => string[]`              | required                | Who is told, by address, that a payment failed or was disputed, once for each. A gift's after its checkout (a bank debit that was returned): with the donor, the amount, when it was begun, Stripe's reference and a link to its line in the payments inbox. A recurring donation's charge, on its invoice's first attempt (Stripe tries again, and later failures are not told of): with the donor, the amount, when Stripe next tries and a link to the recurring donation; no line is raised. It needs the webhook endpoint subscribed to `invoice.payment_failed`. The plugin does not write to that donor: Stripe's own email for failed payments does, where the site turns it on in its Stripe Dashboard. A gift's dispute by the donor's bank, when it opens and when it is won or lost (not an inquiry, which takes no money): with the donor, the gift and its day, what is disputed and why, when a response is due, whether a receipt is out, what was done to the gift and a link to its line in the payments inbox. The donor is never written to: the address may not be the cardholder's, and writing there is the staff's permission. `() => []` tells nobody; a gift's line is raised in the inbox either way. |
| `receipt.issuer`                                      | `DonationIssuer`                              | none                    | Who issues the receipts where your app has no location plugin: a legal entity's `legalName` (required), `taxId`, `mailingAddress`, `taxStatus` (`us-501c3` or `other`), `taxStatement`, `acknowledgment`, `religiousBenefitsOnly`, `signatoryName`, `signatoryTitle` and `signature`, an image file on disk by its absolute path. Refused at boot beside the location plugin, whose entities issue them. None, and receipts name no issuer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `overrides.donations`, `overrides.recurringDonations` | `CollectionOverride`                          | none                    | `({ defaultCollection }) => CollectionConfig`, as Payload's ecommerce plugin takes: the plugin's own collection in, as your app would have it out, its fields, hooks and the rest merged by your app. The slug stays.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `slugs.users`                                         | `string`                                      | `users`                 | Your app's auth collection a donation may be linked to, which the plugin reaches for and never touches. The account's processor customer is read off it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

## What an app reads

`donationOptions(payload)` is the resolved options; `DONATION_PERMISSIONS`
what a Pravaha site passes to `fromRoles`; `DONATION_PATHS` the
site paths the give page, the verification page and the account page
occupy by default; `DONATIONS_SLUG` and `RECURRING_DONATIONS_SLUG` the
collections; `DONATION_SEGMENT` and `donationPath(locale, subpath)` the
site's own routes.

## Subpaths

| Import                                                    | Runs in | Holds                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@pravahaone/payload-donation`                            | server  | `donationPlugin`, the options, the paths, the slugs                                                                                                                                                                                                                                                    |
| `@pravahaone/payload-donation/types`                      | either  | `Donation`, `RecurringDonation`, `User`: your app's generated types where it has them, the plugin's fallbacks where not                                                                                                                                                                                |
| `@pravahaone/payload-donation/options`                    | server  | The options as the plugin resolved them (`donationOptions`) and their types, without the rest of the plugin                                                                                                                                                                                            |
| `@pravahaone/payload-donation/roles`                      | either  | The capability each permission answers under Pravaha's roles (`DONATION_PERMISSIONS` is the root's too)                                                                                                                                                                                                |
| `@pravahaone/payload-donation/lib`                        | either  | The pure helpers: the currency guard (`isDonationCurrency`), the recurring statuses' guards, what stands of a gift, the fee a donor covers, a gift's year and zone, the inbox target's name, the routes, the signature stamp's dimensions                                                              |
| `@pravahaone/payload-donation/messages`                   | either  | `donationMessages(locale)`: the site tier's next-intl strings, also shipped as JSON in `messages/`                                                                                                                                                                                                     |
| `@pravahaone/payload-donation/server`                     | server  | `sendDonationReceiptEmail`, and the verification codes: `computeDonationVerificationCode`, `computeAnnualLetterVerificationCode`, `parseVerificationCode`, `verifyDonationCode`, `verifyAnnualLetterCode`, each taking the Payload instance's secret                                                   |
| `@pravahaone/payload-donation/api`                        | browser | The requests a section makes, plain functions with no React: `donationPlaces`, `waysToDonate`, `startCheckout`, `recurringDonations`, `openPortal`, `donationsOf`, `latestDonation`, the letter's `letterIdentities`, `letterCode`, `signatureStamp`, `letterLogo`, `verifyLetterCode`, and `siteName` |
| `@pravahaone/payload-donation/client/react`               | browser | The reads a page keeps on screen as TanStack Query hooks over `./api` (`useDonations`, `useRecurringDonations`, `useWaysToDonate`, …), for your app's one query client                                                                                                                                 |
| `@pravahaone/payload-donation/translations/languages/all` | either  | The panel's strings by Payload's language code (`translations`), each a Payload `Language`, and their types for an app's `useTranslation`, `DonationTranslations` and `DonationTranslationKeys`                                                                                                        |
| `@pravahaone/payload-donation/translations/languages/*`   | either  | One language's table (`enTranslations`, `esTranslations`, …) and its `Language` (`en`, `es`, …), to extend or reword as Payload's i18n documentation does its own                                                                                                                                      |

The sections in `@pravahaone/next/donation` reach the plugin only through the
entries above, never by a relative path, so the registry can carry one to a
site as a file. The letter's document, rendered in the browser by
`@react-pdf/renderer`, is there beside them.

## In any app

The plugin asks the platform for nothing: a Pravaha site passes
its permissions as any app does, and core registers the rest for it: the
capabilities, the roles, the paths, deny-by-default access and the account's entry.
Its events, its inbox target and its ways to give register with the
payment plugin, which is there in any app that installs it.
`dev/payload.config.ts` in the source tree is an app of its own accounts,
roles and uploads with the payment, messaging and location plugins, and
`dev/standalone.config.ts` the same plugins under your app's own slugs
(the account page moved, one collection overridden, a guest's gift
receipted at its address), and `test/int/without-locations.int.test.ts`
boots it with the payment and messaging plugins alone, receipting for
`receipt.issuer`; their suites are what the shape is held to.

## Beside other access plugins

The plugin's rules are its collections' and fields' own `access`: a donation
is its donor's and the ledger's keepers'. A plugin that replaces a
collection's `access` wholesale, as `@shefing/authorization` does, wipes
them on an app that installs both, and silently: the site still boots, and
anyone reads what was private. One that composes with the access already
there by `and`, as `@shefing/abac` and `@payloadcms/plugin-multi-tenant` do,
leaves them standing.

## Documentation

The guide to this plugin is [apps/docs/content/docs/donation.mdx](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/donation.mdx).

## Tested on

The Payload beta the repository builds and tests against, the lowest
the range in `peerDependencies` accepts.

## Development

The package is built with `swc` for JavaScript and `tsc` for declarations
into `dist/`, which is what the tarball carries beside `messages/`; in
the workspace every subpath resolves to `src/`. `pnpm build`, `pnpm check`
(the fallback against the dev config's generated file, then the types
against that file, then against no generated file at all:
`src/types.fallback.ts` is what stands in), `pnpm test:unit` (the
verification codes, the receipt's parts, the give page's words),
`pnpm test:int` (needs Postgres; see `vitest.int.config.ts`).
`pnpm generate:types` writes `dev/payload-types.ts`, which is not
committed; `pnpm generate:fallback` derives `src/types.fallback.ts` from
it after the module's collections change. The `dev/` Payload apps, the
scripts and the suites are not published.

## License

MIT; see the repository's `LICENSE`.
