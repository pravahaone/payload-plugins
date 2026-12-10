# @pravahaone/payload-payment

Payments for a Payload 4 site: the card processor as an
adapter your app configures, with its keys as options; the account's one
processor customer on your app's auth collection, created on the first
need and shared by every module that charges; the one webhook route every
module's handlers register on, so a site gives Stripe one URL; the
payments inbox for money that reaches the organization outside the
processor, read from a bank's export and allocated by a person to what it
was for; and the ways to pay a site publishes, one row per method, worded by
the platform in every language. It is a Payload plugin in the shape of the
first-party ones: your app installs it, passes what it holds,
and generates its own types and migrations. The modules that charge
(donation, reservation, store) depend on it and refuse to boot without it.

## Install

```sh
pnpm add @pravahaone/payload-payment
```

Each release on GitHub also carries the package's tarball and the
checksums, the other way to install it, as the repository's README says
under
[Install](https://github.com/pravahaone/payload-plugins/blob/main/README.md#install).

`@pravahaone/shared` comes with it for its helpers and
`@pravahaone/payload-messaging` for its mail; neither is a platform, and
the plugin requires nothing of Pravaha. `payload`, Payload's own
`@payloadcms/translations` and `@payloadcms/ui`, and `react` are peers: your
app's own copies, Payload's in the range `peerDependencies` names, all
at the one version Payload releases them at, and React 19. The inbox's
screen is in the admin panel, so an app regenerates its import map (`payload
generate:importmap`).

The module's sections are in `@pravahaone/next/payment`, the binding to
Next.js, so an app that installs the plugin alone
takes none of their libraries.

## Use

```ts
import { buildConfig } from 'payload'

import {
  paymentPlugin,
  stripeAdapter,
  type BankProfile,
} from '@pravahaone/payload-payment'

// Your app's own rule, written as Payload's ecommerce template writes one.
const isAdmin = ({ req }: { req: { user: { roles?: string[] } | null } }) =>
  Boolean(req.user?.roles?.includes('admin'))

// Your app's bank, as its activity export writes a payment:
//   Direction,Posted,Description,Amount,Type,Balance,Slip
//   CREDIT,09/18/2026,"Zelle payment from JANE Q PUBLIC 2ZK0K9HFGHWB",150.00,P2P_CREDIT,1200.00,,
const exampleBank: BankProfile = {
  key: 'example-bank',
  label: 'Example Bank checking',
  currency: 'usd',
  // Rows before the first transaction, then the columns by position, from
  // zero: a header may have fewer cells than a row has fields.
  headerRows: 1,
  columns: { direction: 0, postingDate: 1, description: 2, amount: 3, type: 4 },
  // What the direction column says on a row of money coming in.
  creditValue: 'CREDIT',
  dateFormat: 'MM/DD/YYYY',
  // Which credits are a payment, by the bank's own type, and what the
  // description yields: a first group is the payer's name, a second the
  // payment's reference. The first rule a row matches names its method.
  methods: [
    {
      method: 'zelle',
      types: ['P2P_CREDIT'],
      pattern: /^zelle payment from\s+(.+?)\s+([A-Za-z0-9]{10,14})$/i,
    },
    // A row with no reference is still a payment: the name alone.
    {
      method: 'zelle',
      types: ['P2P_CREDIT'],
      pattern: /^zelle payment from\s+(.+)$/i,
    },
  ],
}

export default buildConfig({
  // ...
  plugins: [
    paymentPlugin({
      access: {
        managePaymentInstructions: isAdmin,
        reconcilePayments: isAdmin,
      },
      stripe: stripeAdapter({ secretKey, webhookSecret, publishableKey }),
      bank: { profiles: [exampleBank] },
    }),
    // ...the modules that charge
  ],
})
```

The plugin installs its three collections (`incoming-payments`,
`payer-pairings`, `payment-reports`) and its global, puts the
processor's customer on your app's auth collection, mounts the webhook
route when an adapter is given and the instructions endpoint always,
registers each bank as a source of the inbox, adds the `payment:import-bank-csv`
command (and, with a bank feed, the `paymentImportBankFeed` and
`paymentFlagUnfoundReports` jobs, the feed's webhook event and the
`payment:import-bank-feed` command), and merges its panel strings under the `payment` translation
namespace, each string overridable from `config.i18n.translations`. It runs
before every module that charges (`PLUGIN_ORDER.payments`), whatever its
place in the list, so what a module extends (the customer on users, the
ways to pay) is there when it runs. The plugin reads nothing from the
environment: an app builds the adapter from its keys,
`stripeAdapter({ secretKey: process.env.STRIPE_SECRET_KEY, … })`, and
passes none where it has no key. A collection it points at (`slugs`) that
no plugin adds is named at boot.

After installing, generate your app's types and a migration:

```sh
pnpm payload generate:types
pnpm payload migrate:create
```

No migration ships in the package.

## Jobs

| Task                        | Queue     | When                                                         |
| --------------------------- | --------- | ------------------------------------------------------------ |
| `paymentImportBankFeed`     | `default` | With `bank.feed` only: hourly at :07, or `bank.schedule`'s.  |
| `paymentFlagUnfoundReports` | `default` | With `bank.feed` only: daily at 14:45, or `bank.schedule`'s. |

Payload runs a task only when your app runs its job queue: `GET
/api/payload-jobs/run` on a schedule, which also queues the scheduled
tasks, with `allQueues=true` where messaging's `mail` queue is in use.
Payload's run endpoint admits only the panel's users by default, so a cron
that calls it needs `jobs.access.run` (a secret it sends, checked there).

## Options

Every option but `access` is optional; the default is what an
unconfigured app gets.

| Option                                                                              | Type                                                                      | Default          | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stripe`                                                                            | `stripeAdapter({ secretKey, webhookSecret?, publishableKey?, appInfo? })` | none             | The card processor. None: nothing charges, every flow that would says so, and the webhook route is not mounted. Without a webhook secret the route answers 500 and runs nothing, so Stripe retries until the secret is set.                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `currency`                                                                          | `string`                                                                  | `usd`            | The currency a payment or a member's report is recorded in when its source names none, a three-letter code.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `bank.profiles`                                                                     | `BankProfile[]`                                                           | none             | The bank exports the payments inbox reads, each a profile of one bank's format: the columns, the date format, which rows are credits, how a payer's name and reference are read. An app writes one for its bank, as above.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `bank.feed`                                                                         | `stripeBankFeed({ profile, days? })`                                      | none             | The site's own bank account read without a person: every hour (asking Stripe to fetch the bank again whenever it allows, about every hour) and after Stripe's `financial_connections.account.refreshed_transactions` event, the credits of the last `days` (30) on the accounts linked through Stripe Financial Connections under the customer marked `OWN_ACCOUNT_METADATA`, matched by the profile's descriptions. A credit is recorded when it shows, pending or posted, settles a member's report as the statement does, and is taken back out if the bank voids it. Needs `stripe`, with Financial Connections approved for transactions, and the webhook endpoint subscribed to that event. |
| `access.managePaymentInstructions`, `access.reconcilePayments`                      | `({ req }) => boolean`                                                    | required         | Your app's staff permissions: who says where money is sent outside the card processor and links the organization's bank account, and who reconciles payments in the payments inbox. Allocating a payment also asks the module the money is for. A Pravaha site passes `fromRoles(PAYMENT_PERMISSIONS)`.                                                                                                                                                                                                                                                                                                                                                                                           |
| `payee`                                                                             | `(payload, req?) => Promise<{ name?, addressLines? } \| null>`            | none             | Who the organization is when the ways to pay are worded: whom a check row that names no payee is made out to, and where it is mailed. None, or a read that fails, and only what the row says is printed. An app with the location module passes its `organizationIdentity`.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `overrides.incomingPayments`, `overrides.payerPairings`, `overrides.paymentReports` | `CollectionOverride`                                                      | none             | `({ defaultCollection }) => CollectionConfig`, as Payload's ecommerce plugin takes: the plugin's own collection in, as your app would have it out, its fields, hooks and the rest merged by your app. The slug stays.                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `slugs.users`, `slugs.media`                                                        | `string`                                                                  | `users`, `media` | Your app's collections the plugin reaches for and never touches: the auth collection, whose accounts pay and on which the customer is kept, and the upload collection a code's image comes from.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

## What an app reads

`paymentOptions(payload)` is the resolved options. `stripeOf(payload)` is
the site's client, throwing where no adapter was configured;
`stripeConfigured(payload)` says whether one was, so a flow refuses before
it reaches the client; `stripePublishableKeyOf(payload)` is what a page
mounts Stripe.js with. `ensureStripeCustomer` and `adoptStripeCustomer`
keep the account's customer. `registerStripeWebhooks(config, owner,
handlers)` declares the events a module handles, in any order; two modules
may handle the same event, and each handler runs. `registerAllocationTargets`
declares what an incoming payment can be: a key, who may allocate to it,
`suggest` and `allocate`, and with `reports` (`open`, `mark`, `purpose`)
what its members may report paying toward by Zelle or check, which the
`payment-reports` collection keeps until the bank shows the money;
A `BankFeed` is `accounts`, `link` and `transactions` (with `key`,
`profile`, `processor`, `refreshedBy`), so another aggregator is another
adapter; the inbox mounts `GET /api/incoming-payments/bank-feed`,
`POST …/bank-feed/link` (`managePaymentInstructions`) and `POST …/bank-feed/read`,
answering 404 where no feed is set.
`readBankFeed({ feed, payload, req })` reads a feed once, as the job does,
and `voidIncomingPayment` takes back a row its source voided;
`flagUnfoundReports({ now, payload, req })` marks the Zelle reports the
feed has not shown in `bank.unfoundAfterBusinessDays` business days (3),
as its job does;
`reportEndsWhenPaid` is the after-change hook that settles an open report
when its record is paid another way, and `entrySourceOf` says who a ledger
entry written for a payment names. `registerGiftRecorder(config, recorder)` declares who records a gift
taken in person beside another module's money (the donation module does),
and `giftRecorderOf(payload)` finds it, or nothing where no module keeps
donations: a module records a gift without importing the one that keeps
them. `paymentInstructionsFor(payload, locale, req, purpose)` is the worded
ways to pay for a mail; `STRIPE_WEBHOOK_PATH` and the slugs are what your
app wires; `PAYMENT_PERMISSIONS` is what a Pravaha site passes to
`fromRoles`. `registerRefunds(config, registration)` declares how a
module's records meet refunds and disputes: the records a payment paid for
(`find`) and how each is marked, in any order.

## Subpaths

| Import                                                   | Runs in | Holds                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@pravahaone/payload-payment`                            | server  | `paymentPlugin`, the options, the adapter, the customer, the webhook registrations, the inbox's functions and registries, the instructions' readers and the wording, the bank profiles, `paymentEntriesField`, the permissions and slugs                                                                                              |
| `@pravahaone/payload-payment/lib`                        | either  | The vocabulary every module's money is written in, pure and client-safe: the payment methods (`PAYMENT_METHODS`, `COUNTER_PAYMENT_METHODS`, `PAYMENT_METHOD_OPTIONS`), the purposes, `PaymentEntry` and its sums, `PaymentInstruction` and `instructionsToShow`, `attachWindow`, `formatAmount` and `minorUnitsOf`, `stripeMinimumOf` |
| `@pravahaone/payload-payment/types`                      | either  | `IncomingPayment`, `PayerPairing`, `PaymentReport`, `PaymentInstructions`, `User`: your app's generated types where it has them, the plugin's fallbacks where not                                                                                                                                                                     |
| `@pravahaone/payload-payment/client`                     | browser | The admin components, referenced by import-map path from their collections: `AllocatePanel` (each row's Allocate panel), `ReadBankExport` (the list menu's drawer), `BankFeedMenu` and `BankFeedNotice` (the bank feed's drawer and the line above the list), `AmountCell`, `ReportPanel` (a reported payment's receive and close)    |
| `@pravahaone/payload-payment/api`                        | browser | The requests a page or an app makes, plain functions with no React: `paymentInstructions({ locale, purpose })`, `reportPayment`, `withdrawPaymentReport`, `paymentReport`, `openPaymentReports`                                                                                                                                       |
| `@pravahaone/payload-payment/client/react`               | browser | Their query hooks: `usePaymentInstructions`, `usePaymentReport`, `useOpenPaymentReports`                                                                                                                                                                                                                                              |
| `@pravahaone/payload-payment/messages`                   | either  | `paymentMessages(locale)`: the `payment` namespace for an app's next-intl messages                                                                                                                                                                                                                                                    |
| `@pravahaone/payload-payment/options`                    | server  | The options as the plugin resolved them (`paymentOptions`), the slugs, `minutesBetweenRuns` and `STRIPE_API_VERSION`, without the rest of the plugin                                                                                                                                                                                  |
| `@pravahaone/payload-payment/roles`                      | server  | The capability each permission answers under Pravaha's roles (`PAYMENT_PERMISSIONS` is the root's too)                                                                                                                                                                                                                                |
| `@pravahaone/payload-payment/translations/languages/all` | either  | The panel's strings by Payload's language code (`translations`), each a Payload `Language`, and their types for an app's `useTranslation`, `PaymentTranslations` and `PaymentTranslationKeys`                                                                                                                                         |
| `@pravahaone/payload-payment/translations/languages/*`   | either  | One language's table (`enTranslations`, `esTranslations`, …) and its `Language` (`en`, `es`, …), to extend or reword as Payload's i18n documentation does its own; Hindi's table has no `Language` until Payload's panel speaks Hindi                                                                                                 |

The pages that show how to pay are each module's own, worded in its
namespace, and they read the rows through `./api` or `./client/react` and
place the report form from `@pravahaone/next/payment`. The `messages/` directory ships the plugin's
sentences for the ways to pay and the report form in every language; the
wording reads it on the server, and an app merges it for the form.

## In an app that is not Pravaha

The plugin registers nothing with a platform: it installs the inbox, the
global and the customer field on your app's collections under `slugs`,
the route for the adapter given, and your app's `access` answers every
check. An app that wants a check made out to the organization passes
`payee`.
`dev/standalone.config.ts` in the source tree is that app (its own auth
and upload collections under other slugs, an adapter, a bank and
permissions of its own), and its suite is what the shape is held to.

## Beside other access plugins

The plugin's rules are its collections' and fields' own `access`: an
incoming payment is the inbox's, and a payment report is its member's. A
plugin that replaces a collection's `access` wholesale, as
`@shefing/authorization` does, wipes them on an app that installs both, and
silently: the site still boots, and anyone reads what was private. One that
composes with the access already there by `and`, as `@shefing/abac` and
`@payloadcms/plugin-multi-tenant` do, leaves them standing.

## Documentation

The guide to this plugin is [apps/docs/content/docs/payment.mdx](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/payment.mdx).

## Tested on

The Payload beta the repository builds and tests against, the lowest
the range in `peerDependencies` accepts.

## Development

The package is built with `swc` for JavaScript and `tsc` for declarations
into `dist/`, which is what the tarball carries beside `messages/`; in the
workspace every subpath resolves to `src/`. The message files are imported
with `with { type: 'json' }`, which `swc` keeps
(`jsc.experimental.keepImportAttributes`), so the built module loads under
Node without a bundler. `pnpm build`, `pnpm check` (the fallback against
the dev config's generated file, then the types against that file, then
against no generated file at all: `src/types.fallback.ts` is what stands
in), `pnpm test:unit` (the webhook route, the wording, the bank profiles),
`pnpm test:int` (needs Postgres; see `vitest.int.config.ts`).
`pnpm generate:types` writes `dev/payload-types.ts`, which is not
committed; `pnpm generate:fallback` derives `src/types.fallback.ts` from it
after the module's collections change. The `dev/` Payload apps, the
scripts and the suites are not published.

## License

MIT; see the repository's `LICENSE`.
