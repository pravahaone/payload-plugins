# @pravahaone/payload-payment

A Payload plugin that holds what the plugins that take money share: the
Stripe connection, one Stripe customer per account and one webhook route.
It also records money that arrives outside Stripe, such as checks and bank
transfers, in a payments inbox.

It is for Payload 4, which is in beta; the peer range starts at
`4.0.0-beta.15`.

- A Stripe adapter your app configures with its keys, from
  `@pravahaone/payload-payment/stripe`
- One Stripe customer per account, on your auth collection
- One webhook route that every plugin adds its Stripe events to
- Refunds and disputes read from Stripe and marked on the records they paid
  for
- A payments inbox: payments read from a bank export or a bank feed, and
  allocated by staff to what they were for
- Members can report a Zelle payment or a check they sent
- The ways to pay outside Stripe, set in your config (`waysToPay`) and
  worded for the reader in every language

## Install

```sh
pnpm add @pravahaone/payload-payment @pravahaone/payload-messaging stripe
```

`payload`, `@payloadcms/translations`, `@payloadcms/ui` and `react` are peer
dependencies. `stripe` is needed only for the Stripe adapter: an app that
takes no card payments leaves it out. `@tanstack/react-query` is needed only
for the `client/react` hooks. `@pravahaone/payload-messaging` is a peer
dependency too and sends the plugin's mail.

## Use

```ts
import { buildConfig } from 'payload'

import { paymentPlugin } from '@pravahaone/payload-payment'
import { stripeAdapter } from '@pravahaone/payload-payment/stripe'

// Your app's own rule: here, users with an `admin` role.
const isAdmin = ({ req }: { req: { user: { roles?: string[] } | null } }) =>
  Boolean(req.user?.roles?.includes('admin'))

export default buildConfig({
  // ...
  plugins: [
    paymentPlugin({
      access: {
        managePaymentInstructions: isAdmin,
        reconcilePayments: isAdmin,
      },
      processors: [
        stripeAdapter({
          secretKey: process.env.STRIPE_SECRET_KEY!,
          webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
          publishableKey: process.env.STRIPE_PUBLISHABLE_KEY,
        }),
      ],
      waysToPay: [
        { method: 'check', payee: 'Example Organization' },
        {
          handle: 'pay@example.org',
          method: 'zelle',
          note: { en: 'No fees.', es: 'Sin comisiones.' },
        },
      ],
    }),
    // ...the plugins that charge
  ],
})
```

The inbox's screens are admin components, so regenerate the import map.
Then generate your app's types and create a migration:

```sh
pnpm payload generate:importmap
pnpm payload generate:types
pnpm payload migrate:create
```

No migration ships in the package. Then create a webhook endpoint in Stripe,
as [Connect Stripe](https://pravahaone.github.io/payload-plugins/docs/payment#connect-stripe)
describes.

## Options

`access` is required. Every other option is optional. The plugin reads
nothing from the environment.

| Option                                                                              | Type                                                                                   | Default                        | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `access.managePaymentInstructions`, `access.reconcilePayments`                      | `({ req }) => boolean`                                                                 | required                       | Who may link the organization's bank account to the bank feed (`managePaymentInstructions`), and who may work the payments inbox (`reconcilePayments`). Allocating a payment also asks the plugin the money is for.                                                                                                                                                                                                                                                                                                                                                                          |
| `processors`                                                                        | `[stripeAdapter({ secretKey, webhookSecret?, publishableKey?, appInfo?, siteMark? })]` | none                           | The payment processors, each listed once. Stripe is the one adapter. Without one, nothing charges and the webhook route is not mounted. Without a `webhookSecret`, the route answers 500, so Stripe retries until it is set. On a Stripe account other sites share, give each site its own `siteMark`, a metadata pair `{ key, value }`: every Checkout session, payment and subscription the plugins make carries it, and their webhooks leave alone an object whose key has another value. See [Connect Stripe](https://pravahaone.github.io/payload-plugins/docs/payment#connect-stripe). |
| `currency`                                                                          | `string`                                                                               | `usd`                          | The ISO 4217 currency a payment or a member's report is recorded in when its source names none. Any other code stops the app at start-up.                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `disabled`                                                                          | `boolean`                                                                              | `false`                        | Adds only what shapes the database, so its schema stays the same, as Payload's plugin template does: the collections, the `stripeCustomerId` field and the jobs' tasks, whose names are values in Payload's jobs table (the bank feed's then find no feed). No route, endpoint, command or start-up check is added, and a plugin that charges finds no processor. The account hooks that delete a person's reports and payer pairings stay.                                                                                                                                                  |
| `bank.profiles`                                                                     | `BankProfile[]`                                                                        | none                           | How to read each bank's export: the columns, the date format, which rows are credits, and how to read the payer's name and reference. See the [Example](#example).                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `bank.feed`                                                                         | `stripeBankFeed({ profile, days?, ownAccount? })`                                      | none                           | Reads your own bank account through Stripe Financial Connections, every hour and when Stripe reports new transactions. It reads the accounts linked under the Stripe customer whose metadata carries `ownAccount`, `{ key: 'bank_feed', value: 'own-account' }` by default, and makes that customer on the first link. See [Read the bank account automatically](https://pravahaone.github.io/payload-plugins/docs/payment/inbox#read-the-bank-account-automatically).                                                                                                                       |
| `bank.unfoundAfterBusinessDays`                                                     | `number`                                                                               | `3`                            | With a bank feed: business days a reported Zelle payment waits for the feed to show it before it is flagged.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `bank.schedule.read`, `bank.schedule.flagUnfound`                                   | `string`                                                                               | `0 7 * * * *`, `0 45 14 * * *` | With a bank feed: when the feed is read and when unfound reports are flagged, as cron patterns with seconds first, in server time.                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `payee`                                                                             | `(payload, req?) => Promise<{ name?, addressLines? } \| null>`                         | none                           | The name and address printed for paying by check, when the check row names none. Without it, or when it fails, only what the row says is printed. With the location plugin, pass its `getOrganizationIdentity`.                                                                                                                                                                                                                                                                                                                                                                              |
| `overrides.incomingPayments`, `overrides.payerPairings`, `overrides.paymentReports` | `CollectionOverride`                                                                   | none                           | `({ defaultCollection }) => CollectionConfig`, as in Payload's ecommerce plugin. Return the collection with your changes. The slug cannot change.                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `slugMap.users`                                                                     | `string`                                                                               | `users`                        | Your auth collection, which holds each account's Stripe customer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `waysToPay`                                                                         | `PaymentInstructionRow[]`                                                              | none                           | How to pay the organization outside Stripe, in the order the pages show them: one row per `method` (`check`, `zelle`, `paypal`, `bank-transfer`, `cash`, or several `other`), with `offeredFor` (`donations`, `bookings`, `orders`; none is all) and the fields true of it. `name`, `where` and `note` are a string or a record by locale. `qr` is the URL or the site path of an image the site serves. A bank transfer's account fields are sent only with `bankDetails: 'published'`. Each row is checked at start-up. See [Ways to pay](#ways-to-pay).                                   |

## Ways to pay

What a person is charged and where money is sent are options in
`payload.config.ts`, not settings in the admin panel: a wrong value sends
money to the wrong place without anyone seeing it, so a change is a deploy
and is seen in review. `GET /api/payment-instructions?locale=&for=` and
`getPaymentInstructions()` word the rows in the reader's language; a row's
own words fall back as your localization says, then to the default locale.

A row that would say nothing stops the app at start-up, with a message that
names it: a Zelle row with no `handle` and no `qr`, a PayPal row with no
`link`, an `other` row with no `name` in the default locale. So do a second
row for a named method, a link that is not `https://`, and an unknown method
or purpose.

## Example

A bank export profile, from the plugin's test app. The bank's export writes
a Zelle payment like this:

```text
Direction,Posted,Description,Amount,Type,Balance,Slip
CREDIT,09/18/2026,"Zelle payment from JANE Q PUBLIC 2ZK0K9HFGHWB",150.00,P2P_CREDIT,1200.00,,
```

```ts
import type { BankProfile } from '@pravahaone/payload-payment'

export const exampleBank: BankProfile = {
  key: 'example-bank',
  label: 'Example Bank checking',
  currency: 'usd',
  // Rows before the first transaction, then the columns by position, from zero.
  headerRows: 1,
  columns: { direction: 0, postingDate: 1, description: 2, amount: 3, type: 4 },
  // What the direction column says on a row of money coming in.
  creditValue: 'CREDIT',
  dateFormat: 'MM/DD/YYYY',
  // The first rule a credit matches names its method. In the pattern, the
  // first group is the payer's name and the second the reference.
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
```

Pass it as `bank: { profiles: [exampleBank] }`. Staff then read an export
from the inbox's list, or you run
`pnpm payload payment:import-bank-csv example-bank ./activity.csv`.

## With other plugins

- **Donation**, **Reservation** and **Store** need this plugin and refuse
  to start without it. Each sets its own order, so the order of the
  `plugins` list does not matter.
- **Messaging** (`@pravahaone/payload-messaging`) sends the plugin's mail.
- **Location** (`@pravahaone/payload-location`): pass its
  `getOrganizationIdentity` as `payee`.
- **Profile** (`@pravahaone/payload-profile`): when an account is erased,
  this plugin deletes its payer pairings and its Stripe customer. Stripe
  keeps the past payments.
- **Access plugins.** The plugin's access rules are its collections' and
  fields' own `access`. A plugin that replaces a collection's `access`, as
  `@shefing/authorization` does, removes them without an error. A plugin
  that adds its rules with `and`, as `@shefing/abac` and
  `@payloadcms/plugin-multi-tenant` do, keeps them.

## Tested on

Payload `4.0.0-beta.15`. The peer range is
`>=4.0.0-beta.15 <4.0.0-canary || >=4.0.0-rc.0 <5`.

## Limits

- Stripe is the only payment processor.
- The bank feed reads through Stripe Financial Connections only.
- You answer a dispute in the Stripe Dashboard. The plugin sends no
  evidence.
- A partial refund of a payment shared by two records is not divided
  between them. Staff decide.
- An allocation cannot be undone from the inbox. Only a bank feed credit
  that the bank voids is taken back.
- Zelle, and a check's routing number, are United States forms. Elsewhere,
  publish and record such payments as `bank-transfer` or `other`.
- Business days count Monday to Friday. Bank holidays count as business
  days.
- The database adapter must support transactions. Without them,
  allocating a payment and receiving a report fail with a 500, and the
  plugin warns at start-up.

## Documentation

- [Guide](https://pravahaone.github.io/payload-plugins/docs/payment)
- [Guide source](https://github.com/pravahaone/payload-plugins/tree/main/apps/docs/content/docs/payment)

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

`dev/payload.config.ts` is a test app. `dev/standalone.config.ts` uses its
own auth collection under another slug. The `dev/` apps, the
scripts and the tests are not published.

## License

MIT. See the repository's `LICENSE.md`.
