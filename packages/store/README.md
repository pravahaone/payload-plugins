# @pravahaone/payload-store

A Payload plugin for selling online. It installs Payload's ecommerce plugin
and adds what a shop needs around it: pricing on the server, a card hold
charged when the order ships, pickup at a location, and the customer's
orders.

It is for Payload 4, which is in beta; the peer range starts at
`4.0.0-beta.15`.

- Products with variants, an image gallery, identifiers (ISBN, UPC, ASIN), a scan code and a compare-at price for a sale
- Stock kept per location, and taken by each order for items with `trackStock` on
- A nested `categories` tree beside flat `product-collections`
- Optional CSV import and export of the catalog through Payload's import-export plugin, matched on a unique `sku`
- An export of the orders for the books: tax, shipping, discounts and totals by date
- Volume discounts, shipping by weight and country, and tax by destination and tax class, added to prices or included in them, all set in the plugin's options; and coupons
- A cart for a signed-in customer or a guest, priced on the server before payment, and a note to the store at checkout
- Payment on Stripe Checkout: the card is held, then charged when the order ships or is collected
- Pickup at a location, and optionally payment when the order is collected
- The customer's orders, with cancel and pay again; a guest's order opened by a link in their email
- Staff refunds from the order in the admin panel, whole or in part
- The emails each step sends

## Install

```sh
pnpm add @pravahaone/payload-store @pravahaone/payload-payment @pravahaone/payload-fields @pravahaone/payload-messaging @payloadcms/plugin-ecommerce@beta
```

`payload`, `@payloadcms/plugin-ecommerce`, `@payloadcms/plugin-seo`,
`@payloadcms/richtext-lexical`, `@payloadcms/translations`,
`@payloadcms/ui` and `react` are peer dependencies, so the plugin uses
your app's copies. Keep all of Payload's packages at the same version.
`@tanstack/react-query` is needed only for the `client/react` hooks, and
`@payloadcms/plugin-import-export` only for the `/import-export` entry.
`@pravahaone/payload-payment`, `@pravahaone/payload-messaging` and
`@pravahaone/payload-fields` are peer dependencies too, and the line above
adds them to your app. `@pravahaone/shared` is installed with the plugin.

## Use

The plugin needs the payment plugin, which holds the Stripe connection.
Do not also list `ecommercePlugin`: this plugin installs it.

```ts
import { buildConfig } from 'payload'

import { paymentPlugin } from '@pravahaone/payload-payment'
import { stripeAdapter } from '@pravahaone/payload-payment/stripe'
import { storePlugin, type Permission } from '@pravahaone/payload-store'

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
    storePlugin({
      access: {
        manageProducts: staff,
        manageInventory: staff,
        manageStoreSettings: staff,
        manageOrders: staff,
      },
      notify: { orders: () => ['orders@example.com'] },
      weightUnit: 'g',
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

To take payments, subscribe your Stripe webhook endpoint to the events in
[Subscribe to the Stripe events](https://pravahaone.github.io/payload-plugins/docs/store#subscribe-to-the-stripe-events).
To charge holds on time, run your app's job queue, as
[Run the jobs](https://pravahaone.github.io/payload-plugins/docs/store#run-the-jobs)
explains.

## Options

`access` and `notify` are required. Every other option is optional. The
plugin reads nothing from the environment.

| Option                                                                               | Type                                                             | Default          | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `captcha.verify`                                                                     | `(token, action) => Promise<{ ok, reason? }>`                    | none             | Checks a captcha before a guest's payment opens. It gets the token the checkout sends and the action `checkout`, and refuses the payment with `ok: false`. Signed-in customers are not checked. Without it, there is no captcha check.                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `currency`                                                                           | `string`                                                         | `USD`            | The one currency the store sells in, as a three-letter ISO 4217 code. Prices are whole numbers in its smallest unit, so `1250` is 12.50.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `currentTermsVersion`                                                                | `(payload) => Promise<PublishedTerms \| null>`                   | none             | The terms of use in force: their `version` (`null` where there is none) and the id of the published text (`versionId`). While it returns them, every order needs the buyer's tick (`acceptedTerms: true`) and records the version accepted. The content plugin's `getTermsVersion` returns both.                                                                                                                                                                                                                                                                                                                                                                      |
| `weightUnit`                                                                         | `'g' \| 'oz'`                                                    | `'g'`            | The unit product weights and shipping bands are entered in. Weights are never converted.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `payAtPickup`                                                                        | `boolean`                                                        | `false`          | Lets an order collected at a location be paid when it is collected, by any means, as staff record. Shipped orders are always paid by card. Needs the location plugin.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `pricesIncludeTax`                                                                   | `boolean`                                                        | `false`          | Whether your prices already hold the tax, as they do where prices are shown with VAT. Off: tax is added. On: tax is taken out of the prices for the order's tax line. A change is a deploy.                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `shippingRates`                                                                      | `{ label, countries?, freeAbove?, bands: { upTo, amount }[] }[]` | `[]`             | The shipping rates. `label` is what the customer reads, a string or a record by locale such as `{ en: 'Standard post', es: 'Correo ordinario' }`, shown in the customer's locale, else the site's default one, where it must not be empty. `countries` are two-letter codes; a rate with none covers every other country, and a country is in one rate at most. `bands` are at least one, by rising `upTo` (at least 1, in `weightUnit`), each with a whole `amount`; a cart heavier than the last band cannot ship there. `freeAbove` is a whole subtotal from which the rate ships free. No rates: nothing ships. A wrong row stops the boot. A change is a deploy. |
| `taxRates`                                                                           | `{ country, region?, taxClass?, percent }[]`                     | `[]`             | The tax rates by the order's destination. `country` is a two-letter code such as `US`; `region` is the code of a state or province of it, such as `IL`; `taxClass` is a code a product names, such as `reduced`; `percent` is from 0 to 100. One rate at most for each country, region and tax class. No rates: nothing is taxed. A wrong row stops the boot. A change is a deploy.                                                                                                                                                                                                                                                                                   |
| `volumeTiers`                                                                        | `{ threshold, percent }[]`                                       | `[]`             | The storewide volume discount: the highest tier a cart's subtotal reaches comes off the whole order. `threshold` is above 0, in the smallest unit of the currency, and rises from one tier to the next; `percent` is from 0 to 100. A wrong row stops the boot. A change is a deploy.                                                                                                                                                                                                                                                                                                                                                                                 |
| `disabled`                                                                           | `boolean`                                                        | `false`          | Adds only what shapes the database: its collections and the ecommerce plugin's, its fields and its job tasks, of which only the abandoned checkout cleanup runs, and the deletion of an erased account's unfinished checkouts. No endpoint, admin component or Stripe event handler; saving an order charges, refunds and emails nothing.                                                                                                                                                                                                                                                                                                                             |
| `access.manageProducts`, `.manageInventory`, `.manageOrders`, `.manageStoreSettings` | `({ req }) => boolean`                                           | required         | Who may edit products, change stock counts, work orders (not what one costs or whose it is), and edit coupons, anyone's carts and an order's amount, currency, account and email. A customer can always read their own orders, and read and change their own carts. A customer can cancel their own pending order, unless its payment failed or was partly refunded, or it is to be paid at pickup and money toward it is recorded or reported. Each must return `true` or `false`.                                                                                                                                                                                   |
| `notify.orders`                                                                      | `({ payload, req }) => string[]`                                 | required         | The email addresses told of an order to fulfill, a hold to charge and a card payment that does not match its order. Return `[]` to tell nobody.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `overrides.categories`, `overrides.productCollections`, `overrides.coupons`          | `CollectionOverride`                                             | none             | `({ defaultCollection }) => CollectionConfig`, as in Payload's ecommerce plugin. Return the collection with your changes. The slug cannot change. The ecommerce plugin's own collections are not overridable here.                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `slugMap.users`, `slugMap.media`                                                     | `string`                                                         | `users`, `media` | Your auth collection, whose accounts are the customers, and your upload collection, which product images come from.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `revalidate`                                                                         | `{ path(path), tag(tag) }`                                       | none             | Your app's cache purge functions. The plugin works out which pages changed, in every locale, and calls them. Without it, nothing is purged. A Next.js app can pass `nextRevalidate` from `@pravahaone/next/revalidate`; `@pravahaone/next` is the Next.js package of the [Pravaha platform](https://github.com/pravahaone/pravaha).                                                                                                                                                                                                                                                                                                                                   |
| `retention.abandonedCheckoutDays`                                                    | `number \| false`                                                | `30`             | Days a checkout that was never paid keeps the buyer's details, and a cart never ordered is kept, before a daily job deletes them. `false` keeps them. Erasing the buyer's account deletes their checkouts at once.                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `retention.guestOrderLinkDays`                                                       | `number \| false`                                                | `90`             | Days the link in a guest's order email opens the order, counted from when it was placed. `false` sets no end.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

## Example

Send the customer to pay. The plugin's own payment endpoint answers with
the Stripe Checkout URL, and Stripe returns the customer to your checkout
page with `session_id` in the query. This is from the Pravaha
platform's checkout, which uses the ecommerce plugin's React client:

```ts
const { initiatePayment, confirmOrder } = usePayments()

// Price the cart on the server and open Stripe Checkout.
const { url } = await initiatePayment('stripe', {
  additionalData: {
    contactPhone: '+13125550100',
    fulfillment: { method: 'pickup', pickupLocationId },
    locale: 'en',
  },
})
window.location.assign(url)

// Back on the checkout page, record the order from the session.
const sessionID = new URLSearchParams(location.search).get('session_id')
const placed = await confirmOrder('stripe', { additionalData: { sessionID } })
```

The other fields `initiate` takes are in
[Take an order](https://pravahaone.github.io/payload-plugins/docs/store#take-an-order).

## With other plugins

- **Payment** (`@pravahaone/payload-payment`) is required. It holds the
  Stripe adapter, the webhook route, each account's Stripe customer and the
  payments inbox. The plugin refuses to start without it. Each plugin sets
  its own place in the order, so the order of the `plugins` list does not
  matter.
- **Location** (`@pravahaone/payload-location`) is optional. With it, stock
  is kept per location and an order can be collected at one. Without it, every order ships, no stock is counted and
  `payAtPickup` is refused.
- **Profile** (`@pravahaone/payload-profile`) is optional. Its `addresses`
  rows on the account are the customer's saved addresses at checkout.
  Without it, a signed-in customer gives an address for each order, as a
  guest does.
- **Messaging** (`@pravahaone/payload-messaging`) sends the plugin's
  emails. Add `messagingPlugin` to send them from your own sender, only
  after the change they report is saved, and again while the mail provider
  refuses them.
- **SEO** (`@payloadcms/plugin-seo`): where your app runs it, a product
  carries its `meta` group.
- **Import-export** (`@payloadcms/plugin-import-export`): optional. Add
  it with `createStoreImportExportOptions()` from `/import-export`, after the store:
  `Object.assign(importExportPlugin(createStoreImportExportOptions()), { order: 100 })`.
  See
  [Import and export the catalog](https://pravahaone.github.io/payload-plugins/docs/store#import-and-export-the-catalog).
- **Access plugins.** The plugin's access rules are its collections' and
  fields' own `access`. A plugin that replaces a collection's `access`, as
  `@shefing/authorization` does, removes them without an error, and
  private orders become readable. A plugin that adds its rules with `and`,
  as `@shefing/abac` and `@payloadcms/plugin-multi-tenant` do, keeps them.

## Tested on

Payload `4.0.0-beta.15`. The peer range is
`>=4.0.0-beta.15 <4.0.0-canary || >=4.0.0-rc.0 <5`.

## Limits

- One currency per store.
- Online payment goes through Stripe Checkout only. A payment made again
  after a decline is by card only.
- Stock is taken when an order is placed, not when an item is added to a
  cart. A shipment draws on the locations in the order they are listed.
- Weights are never converted between units.
- Shipping is not taxed. Tax is the plugin's own `taxRates`, not Stripe Tax.
- A spreadsheet names images, variant options and stock locations by id.
  Upload the images to the media library first.
- An import runs in the request that uploads it, not as a job. Split a
  very large file.
- An order whose total is zero cannot be placed.
- An order cannot be edited. A change is a cancel and a new order.
- Payment at pickup needs the location plugin. Shipped orders are always
  paid by card.
- A failed refund is for a person to correct, since what the order was
  before is not kept.
- A refund from the admin panel is for a card payment. Money taken at
  pickup is given back by hand.
- Without a job runner, holds are not charged and staff are not reminded.
- A saved profile address ships to the account holder's name. Another
  recipient or an organization is entered as a new address at checkout.

## Documentation

- [Guide](https://pravahaone.github.io/payload-plugins/docs/store)
- [Guide source](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/store.mdx)

## Development

`pnpm build` builds `dist/` with `swc`, and the type declarations with
`tsc`. In the workspace, every subpath resolves to `src/`. The built
server entries load under Node without a bundler; `./client` holds admin
components and needs one.

| Command                  | What it does                                                                                        |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| `pnpm check`             | Checks that `src/types.fallback.ts` is current, then the types with and without the generated types |
| `pnpm test:unit`         | Runs the unit tests                                                                                 |
| `pnpm test:int`          | Runs the integration tests; needs PostgreSQL (see `vitest.int.config.ts`)                           |
| `pnpm generate:types`    | Writes `dev/payload-types.ts`, which is not committed                                               |
| `pnpm generate:fallback` | Writes `src/types.fallback.ts` from it, after a collection changes                                  |

`dev/payload.config.ts` is a test app with the profile, payment, messaging
and location plugins. `dev/standalone.config.ts` runs without profile, in
euros and ounces, with payment at pickup on and a collection overridden. The `dev/` apps, the scripts and the tests are not published.

## License

MIT. See the repository's `LICENSE.md`.
