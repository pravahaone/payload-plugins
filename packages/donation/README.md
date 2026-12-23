# @pravahaone/payload-donation

A Payload plugin for taking donations, online through Stripe Checkout or
entered by staff. Donors can donate with or without an account.

It is for Payload 4, which is in beta; the peer range starts at
`4.0.0-beta.15`.

- A `donations` collection with one document per donation, whatever the payment method
- A `recurring-donations` collection that follows each recurring donation's Stripe subscription
- One-time and monthly donations through Stripe Checkout, recorded by webhook
- A receipt emailed for each online donation; staff send one for a donation they enter
- The data for a receipt PDF and an annual tax letter, each with a code anyone can verify
- Refunds and disputes recorded on the donation
- Other ways to donate besides paying online, set in your config
  (`waysToDonate`)

## Install

```sh
pnpm add @pravahaone/payload-donation @pravahaone/payload-payment
```

`payload`, `@payloadcms/translations`, `react`, `react-dom` and `sharp` are
peer dependencies, so the plugin uses your app's copies. `sharp` turns the
logo into an image for the receipt and the letter. Keep `payload` and
`@payloadcms/translations` at the same version. `@tanstack/react-query` is
needed only for the `client/react` hooks. `stripe` is a peer too: the
plugin registers the payment plugin's Stripe webhooks, which load it.
`@pravahaone/payload-payment` and `@pravahaone/payload-messaging` are
installed with the plugin. Your config imports
`@pravahaone/payload-payment`, so the line above adds it to your app too.

## Use

The plugin needs the payment plugin, which holds the Stripe connection.

```ts
import { buildConfig } from 'payload'

import { donationPlugin, type Permission } from '@pravahaone/payload-donation'
import { paymentPlugin } from '@pravahaone/payload-payment'
import { stripeAdapter } from '@pravahaone/payload-payment/stripe'

// Your app's own rule for who is staff: here, users whose `role` is 'staff'.
const staff: Permission = ({ req }) =>
  Boolean(req.user && 'role' in req.user && req.user.role === 'staff')

export default buildConfig({
  // ...
  plugins: [
    paymentPlugin({
      access: { managePaymentInstructions: staff, reconcilePayments: staff },
      processors: [
        stripeAdapter({
          secretKey: process.env.STRIPE_SECRET_KEY!,
          webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
        }),
      ],
    }),
    donationPlugin({
      access: { manageDonations: staff, readDonations: staff },
      notify: { failedPayments: () => ['giving@example.com'] },
    }),
  ],
})
```

Then generate your app's types and create a migration:

```sh
pnpm payload generate:types
pnpm payload migrate:create
```

No migration ships in the package. `migrate:create` writes yours from the
collections and fields the plugin adds to your config.

To take donations online, subscribe your Stripe webhook endpoint to the
events in [Subscribe to the Stripe events](https://pravahaone.github.io/payload-plugins/docs/donation#subscribe-to-the-stripe-events),
and add the pages in [Add the pages](https://pravahaone.github.io/payload-plugins/docs/donation#add-the-pages).

## Options

`access` and `notify` are required. Every other option is optional. The
plugin reads nothing from the environment.

| Option                                                | Type                                               | Default                 | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------- | -------------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `access.manageDonations`, `access.readDonations`      | `({ req }) => boolean`                             | required                | Who may create, update and delete donations and send receipts (`manageDonations`; on a donation the processor recorded, what it reported is held), and who may read every donation (`readDonations`). A donor can always read their own donations. Each must return `true` or `false`, not a promise.                                                                                                                                                                                                                                                                 |
| `currency`                                            | `string`                                           | `usd`                   | The currency donations are taken in: any ISO 4217 code, such as `inr` or `jpy`, in either case. A charge in another currency is recorded in that currency.                                                                                                                                                                                                                                                                                                                                                                                                            |
| `disabled`                                            | `boolean`                                          | `false`                 | When `true`, the plugin adds only its collections and fields, so the database schema stays the same, and none of its endpoints, Stripe event handlers, receipts, payments inbox targets or hooks on your collections. Stripe's events for a donation are then acknowledged, and no donation is recorded.                                                                                                                                                                                                                                                              |
| `accountPath`                                         | `string`                                           | `/account/donations`    | The path of the account page that lists a donor's donations. The Stripe billing portal returns the donor there.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `captcha.verify`                                      | `(token, action) => Promise<{ ok, reason? }>`      | none                    | Checks a captcha before a visitor's checkout opens. It gets the `x-captcha-response` header and the action `give`, and refuses the checkout with `ok: false`. Signed-in donors are not checked. Without it, there is no captcha check.                                                                                                                                                                                                                                                                                                                                |
| `letter.fonts`                                        | `{ family: string; src: string }[]`                | `[]`                    | Typefaces for the receipt and the annual letter, each a family and the URL of a TTF or WOFF file the donor's browser fetches. Each character is drawn in the first family that has it, then Helvetica, which has Latin-1 only. Without a font here, a name or an address outside Western European letters prints as other letters.                                                                                                                                                                                                                                    |
| `letter.logo`                                         | `string`                                           | `public/logo-light.svg` | The path of an SVG logo for the receipt and the annual letter. The default is relative to the working directory.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `notify.failedPayments`                               | `({ payload, req }) => string[]`                   | required                | The email addresses told when a payment fails or a donation is disputed. Return `[]` to tell nobody. See [Handle a failed payment](https://pravahaone.github.io/payload-plugins/docs/donation#handle-a-failed-payment) and [Handle refunds and disputes](https://pravahaone.github.io/payload-plugins/docs/donation#handle-refunds-and-disputes).                                                                                                                                                                                                                     |
| `receipt.issuer`                                      | `DonationIssuer`                                   | none                    | The legal entity that issues receipts when your app has no location plugin. `legalName` is required. See [Say who issues the receipt](https://pravahaone.github.io/payload-plugins/docs/donation#say-who-issues-the-receipt) for the other fields. The plugin refuses to start if you set this and the location plugin is installed.                                                                                                                                                                                                                                  |
| `overrides.donations`, `overrides.recurringDonations` | `CollectionOverride`                               | none                    | `({ defaultCollection }) => CollectionConfig`, as in Payload's ecommerce plugin. Return the collection with your changes. The slug cannot change.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `paypalByLocation`                                    | `{ location, link }[]`                             | none                    | With the location plugin: a location's own PayPal link, shown in place of the payment plugin's PayPal row when a donor donates to it. `location` is the location's slug; a slug no location has is logged once and its row skipped. A link is `https://`.                                                                                                                                                                                                                                                                                                             |
| `presetAmounts`                                       | `number[]`                                         | `[25, 50, 100, 250]`    | The amounts the donate page offers, in whole units of `currency`. Set them for your currency, at or above Stripe's least charge in it: the default suits few currencies.                                                                                                                                                                                                                                                                                                                                                                                              |
| `processingFee`                                       | `false \| { percent?, fixed?, recurringPercent? }` | Stripe's standard rate  | The processor's fee a donor may add to a donation: `percent` of the charge (0 to 20, default 2.9), `fixed` per charge, a whole amount in the smallest unit of `currency` (default 30), and `recurringPercent` more on a monthly charge (0 to 20, default 0.7). `false` does not offer it. The fee covers these rates only: a card that costs more, such as one issued abroad, leaves the difference with the organization. See [Let donors cover the processing fee](https://pravahaone.github.io/payload-plugins/docs/donation#let-donors-cover-the-processing-fee). |
| `slugMap.users`                                       | `string`                                           | `users`                 | Your auth collection, which a donation can be linked to. The donor's Stripe customer is read from it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `waysToDonate`                                        | `WayToDonateRow[]`                                 | none                    | Ways to donate that are not ways to pay, after the payment plugin's `waysToPay` on the donate page: `employer-matching` (`name`, `link`), `giving-platform` (`name` and `link`, both required), `securities` and `bequest` (`contact`), and `donor-advised-fund` (the sponsor's `name` and a `link`, both optional; the donor is told your legal entity's name and tax ID). Any row may carry a `note`, a string or a record by locale. Each row is checked at start-up.                                                                                              |
| `waysToDonateIntroduction`                            | `string \| Record<string, string>`                 | none                    | A few words above the ways to donate, a string or a record by locale.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

## Example

Start a donation from your own page. The endpoint answers with the Stripe
Checkout URL to send the donor to. `amount` is in the currency's smallest
unit, so `2500` is 25.00.

```ts
const response = await fetch('/api/donations/checkout', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ amount: 2500, frequency: 'one-time', locale: 'en' }),
})
if (response.ok) {
  const { url } = await response.json()
  window.location.assign(url)
}
```

`startDonationCheckout` from `@pravahaone/payload-donation/api` sends the same
request. The other fields the endpoint takes are in
[Take a donation online](https://pravahaone.github.io/payload-plugins/docs/donation#take-a-donation-online).

## Other ways to donate

Where a donation is sent is an option in `payload.config.ts`, not a setting
in the admin panel: a wrong link or name sends money to the wrong place
without anyone seeing it, so a change is a deploy and is seen in review.

```ts
donationPlugin({
  // ...
  waysToDonate: [
    { kind: 'employer-matching', name: 'Benevity' },
    {
      kind: 'giving-platform',
      link: 'https://www.paypal.com/fundraiser/charity/0000000',
      name: 'PayPal Giving Fund',
    },
    { kind: 'donor-advised-fund' },
  ],
  waysToDonateIntroduction: {
    en: 'Thank you for your support.',
    es: 'Gracias por su apoyo.',
  },
})
```

## With other plugins

- **Payment** (`@pravahaone/payload-payment`) is required. It holds the
  Stripe adapter, the webhook route, the payments inbox and the ways to
  pay (its `waysToPay` option). The plugin refuses to start without
  `paymentPlugin`. Its place in the `plugins` list does not matter.
- **Messaging** (`@pravahaone/payload-messaging`) sends the plugin's emails.
  Add `messagingPlugin` to send them from your own sender, and only after
  the change they report is saved. Without it, emails are sent at once
  through Payload's email adapter, from its default sender.
- **Location** (`@pravahaone/payload-location`) is optional. With it, every
  donation is for a location, and the receipt is issued by that location's
  legal entity. Create at least one location: until then no donation can be
  recorded.
- **Access plugins.** The plugin's access rules are its collections' and
  fields' own `access`. A plugin that replaces a collection's `access`, as
  `@shefing/authorization` does, removes them without an error, and
  private donations become readable. A plugin that adds its rules with
  `and`, as `@shefing/abac` and `@payloadcms/plugin-multi-tenant` do, keeps
  them.

## Tested on

Payload `4.0.0-beta.15`. The peer range is
`>=4.0.0-beta.15 <4.0.0-canary || >=4.0.0-rc.0 <5`.

## Limits

- One currency per app for the donate page and new rows. A row in another
  currency is kept in it.
- Online donations go through Stripe Checkout only. Monthly is the only
  recurring interval a donor can choose.
- The receipt email ships in English only. Your app adds a language whose
  wording it has had checked, through the messaging plugin's `messages`
  option (`email.<locale>.donation.receipt`, in the shape of
  `messages/receipt/en.json`). A language without every message gets the
  receipt in English as a whole. The receipt PDF and the annual letter are
  written in English.
- The plugin does not build the PDFs. Your app renders them in the browser
  from what the plugin's endpoints return.
- The tax fields of `receipt.issuer` and the plugin's own tax wording are
  for the United States. Elsewhere, write your own `taxStatement` and
  `acknowledgment`.
- You answer a dispute in the Stripe Dashboard. The plugin never emails the
  donor about one.
- The database adapter must support transactions. Without them, refunds
  and disputes fail with a 500, and the plugin warns at start-up.

## Documentation

- [Guide](https://pravahaone.github.io/payload-plugins/docs/donation)
- [Guide source](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/donation.mdx)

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

`dev/payload.config.ts` is a test app with the payment, messaging and
location plugins. `dev/standalone.config.ts` uses its own slugs, moves the
account page and overrides a collection.
`test/int/without-locations.int.test.ts` runs the plugin with only the
payment and messaging plugins and a `receipt.issuer`. The `dev/` apps, the
scripts and the tests are not published.

## License

MIT. See the repository's `LICENSE.md`.
