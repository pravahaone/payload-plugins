# @pravahaone/payload-store

A storefront on the account model for a Payload 4 site: the ecommerce
plugin wrapped once. Products with variants, an image gallery, external
identifiers and a scan code; stock per location rather than one flat
count; categories as a nested taxonomy and flat merchandising collections;
coupons and the store's rules (volume tiers, shipping rates by country and
weight band, tax rates by destination), as a global; a cart for an account
or a guest, which follows them into the account they sign in to, and whose
order carries the address it is sent to; a checkout that
ships to an address from the plugin's own address book or one a guest
gives, or collects at a location that offers pickup, priced by the server
before a card is asked for; a hold on
the card captured when the order ships or is collected, or paid when
collected where the site takes that; the customer's orders in their
account, a guest's by a link in their mail, with cancelling and paying again
after a decline; and the mails
each step sends. It is a Payload plugin in the shape of the first-party
ones: your app installs it, passes what it holds, and generates
its own types and migrations.

## Install

```sh
pnpm add @pravahaone/payload-store
```

The plugin needs `paymentPlugin` (`@pravahaone/payload-payment`) before it
among your app's plugins: the card processor's adapter, the account's one
customer, the one webhook route and the payments inbox an order paid when
collected is confirmed from are its. It refuses to boot without it, and says
so. `@pravahaone/payload-location` is an optional peer: where your app has
it before the store, an order may be collected at a location, stock is kept
per location, and the plugin adds to the location whether it offers pickup;
without it the store ships every order, keeps no stock count and refuses
`payAtPickup`. Where your app runs `@payloadcms/plugin-seo`, a product
carries its `meta` group. `@pravahaone/payload-content` is an optional
peer the store never imports: an app that runs it puts products in the
site's search itself, as a Pravaha site's `pravaha()` does.
`@pravahaone/shared`, `@pravahaone/payload-fields` and `@pravahaone/payload-messaging` come with it. A
product's images are your app's uploads, `media` unless `slugs.media` names
another, and a customer is an account of your app's auth collection,
`users` unless `slugs.users` names another.
`payload` is a peer, and so are Payload's own
`@payloadcms/plugin-ecommerce`, `@payloadcms/plugin-seo`,
`@payloadcms/richtext-lexical`, `@payloadcms/translations` and
`@payloadcms/ui`: your app's copies, in the range `peerDependencies` names, at the one version Payload releases them at and checks at boot.

The module's sections are in `@pravahaone/next/store`, the binding to Next.js, so an app that installs the plugin alone takes none
of their libraries.

## Use

```ts
import { buildConfig } from 'payload'

import { paymentPlugin, stripeAdapter } from '@pravahaone/payload-payment'
import { storePlugin, type Permission } from '@pravahaone/payload-store'

// Your app's own staff rule, as Payload's ecommerce plugin takes one: here,
// users whose `role` is 'staff'.
const staff: Permission = ({ req }) =>
  Boolean(req.user && 'role' in req.user && req.user.role === 'staff')

export default buildConfig({
  // ...
  plugins: [
    paymentPlugin({
      access: { managePaymentInstructions: staff, reconcilePayments: staff },
      stripe: stripeAdapter({ secretKey, webhookSecret }),
    }),
    storePlugin({
      access: {
        manageProducts: staff,
        manageInventory: staff,
        manageStoreSettings: staff,
        manageOrders: staff,
      },
      notify: { orders: () => ['orders@example.org'] },
      weightUnit: 'g',
    }),
  ],
})
```

With `@pravahaone/payload-location` installed beside it, an order may be
collected at a location and stock is counted there; without it every
order ships. A Pravaha site passes the platform's permissions instead
(`access: fromRoles(STORE_PERMISSIONS)`), and the platform registers the
capabilities, roles and paths for it.

The plugin installs the ecommerce plugin's eight collections as the module
shapes them (products, variants, variant types and options, carts,
addresses, orders, transactions) and its own three with its global
(categories, product collections, coupons, store settings); adds the cart
join to your app's accounts and the pickup flag to its locations;
registers its processor events and, where payment at pickup is on, its
allocation target with the payment plugin; mounts the quote and order
endpoints on the carts and orders collections; queues the jobs that
capture a hold, remind staff and lapse a declined order; and merges its
panel strings under the `store` translation namespace, each string
overridable from `config.i18n.translations`. The plugin reads nothing from the environment.

After installing, generate your app's types and a migration:

```sh
pnpm payload generate:types
pnpm payload migrate:create
```

No migration ships in the package.

## Jobs

| Task                                                             | Queue     | When                                                                                                                                    |
| ---------------------------------------------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `storeCaptureHold`, `storeRemindStaff`, `storeCancelLapsedOrder` | `default` | Queued for an order paid by a hold: to capture it, and if the capture is declined, to remind staff and lapse the order at its deadline. |
| `storeDeleteAbandonedCheckouts`                                  | `default` | Daily at 04:00: deletes the payment attempts that never became an order and were not paid, after `retention.abandonedCheckoutDays`.     |

Payload runs a task only when your app runs its job queue: `GET
/api/payload-jobs/run` on a schedule, which also queues the scheduled
tasks, with `allQueues=true` where messaging's `mail` queue is in use.
Payload's run endpoint admits only the panel's users by default, so a cron
that calls it needs `jobs.access.run` (a secret it sends, checked there).

## Options

Every option but `access` and `notify` is optional; the default is what
an unconfigured app gets.

| Option                                                                               | Type                                          | Default          | What it is                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------ | --------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `captcha.verify`                                                                     | `(token, action) => Promise<{ ok, reason? }>` | none             | Your app's captcha check on a guest's payment before it is opened, given the token the checkout's widget sends and the action `checkout`; `ok: false` refuses. None: nothing is enforced. A Pravaha site passes `turnstileCaptcha(…).verify`.                                                                                                                                                          |
| `currency`                                                                           | `string`                                      | `USD`            | The one currency the store sells in, a three-letter ISO 4217 code; the plugin's `Currency` is read from it. Prices are whole numbers in its smallest unit.                                                                                                                                                                                                                                             |
| `weightUnit`                                                                         | `'g' \| 'oz'`                                 | `'g'`            | The unit product weights and shipping bands are entered in; the arithmetic never converts.                                                                                                                                                                                                                                                                                                             |
| `payAtPickup`                                                                        | `boolean`                                     | `false`          | Whether an order collected in person may be paid when it is collected, by any means, recorded by staff before it is handed over. Shipping is paid by card either way. Needs the location plugin.                                                                                                                                                                                                       |
| `access.manageProducts`, `.manageInventory`, `.manageOrders`, `.manageStoreSettings` | `({ req }) => boolean`                        | required         | Your app's staff permissions: who manages products, who changes the stock counts, who manages orders, and who manages the store's settings, coupons, shipping and anyone's carts and addresses, asked by the module's rules and the ecommerce plugin's `access` alike. A customer keeps their own carts, addresses and orders whatever they say. A Pravaha site passes `fromRoles(STORE_PERMISSIONS)`. |
| `notify.orders`                                                                      | `({ payload, req }) => string[]`              | required         | Who is told of an order to fulfill, a card hold to charge and a card payment that did not match its order, by address; `() => []` tells nobody. A Pravaha site passes `holdersOf(STORE_PERMISSIONS.manageOrders)`.                                                                                                                                                                                     |
| `overrides.categories`, `overrides.productCollections`, `overrides.coupons`          | `CollectionOverride`                          | none             | `({ defaultCollection }) => CollectionConfig`, as Payload's ecommerce plugin takes: the plugin's own collection in, as your app would have it out, its fields, hooks and the rest merged by your app. The slug stays. The ecommerce plugin's collections take the module's overrides and are not re-exposed.                                                                                           |
| `overrides.storeSettings`                                                            | `GlobalOverride`                              | none             | The store's rules global the same way: `({ defaultGlobal }) => GlobalConfig`.                                                                                                                                                                                                                                                                                                                          |
| `slugs.users`, `slugs.media`                                                         | `string`                                      | `users`, `media` | Your app's collections the plugin reaches for and never touches: the auth collection a customer is an account of, which becomes the ecommerce plugin's customers and gains the cart join, and the upload collection a product's images come from. The location module names its own.                                                                                                                   |
| `revalidate`                                                                         | `{ path(path), tag(tag) }`                    | none             | How your app refreshes what it cached of a page that changed: the plugin works out the paths, in every locale, and the tags, and calls these. None purges nothing. A Next.js app passes `nextRevalidate` from `@pravahaone/next/revalidate`.                                                                                                                                                           |
| `retention.abandonedCheckoutDays`                                                    | `number \| false`                             | `30`             | Days a checkout that was never paid keeps the buyer's details before it is deleted. `false` keeps them.                                                                                                                                                                                                                                                                                                |
| `retention.guestOrderLinkDays`                                                       | `number \| false`                             | `90`             | Days the link in a guest's order mail opens the order, from when it was placed. `false` sets no end.                                                                                                                                                                                                                                                                                                   |

## What an app reads

`storeOptions(payload)` is the resolved options; `STORE_PERMISSIONS` what a
Pravaha site passes to `fromRoles`; `STORE_PATHS` the site
paths the catalog, the product pages, the checkout and the orders
section occupy by default; the slugs; the routes (`storePath`, `productPath`, `checkoutPath`,
`ordersPath`); the fields another collection composes
(`productImagesField`, `productIdentifiersField`, `scanCodeFields`,
`inventoryByLocationField`); the extensions (`usersStore`,
`locationsStore`); `isCustomerFieldLevel` for a
field that is the customer's alone.

## Subpaths

| Import                                                 | Runs in | Holds                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@pravahaone/payload-store`                            | server  | `storePlugin`, the options, the paths, the slugs, the routes, the fields, the extensions, the option lists                                                                                                                                                                                       |
| `@pravahaone/payload-store/types`                      | either  | `Product`, `Variant`, `VariantType`, `VariantOption`, `Cart`, `Order`, `Transaction`, `Address`, `Category`, `ProductCollection`, `Coupon`, `StoreSettings`, `User`, `Media`, `StoreLocation`, `PickupLocation`: your app's generated types where it has them, the plugin's fallbacks where not  |
| `@pravahaone/payload-store/options`                    | server  | The options as the plugin resolved them (`storeOptions`) and their types, without the rest of the plugin                                                                                                                                                                                         |
| `@pravahaone/payload-store/roles`                      | either  | The capability each permission answers under Pravaha's roles (`STORE_PERMISSIONS` is the root's too)                                                                                                                                                                                             |
| `@pravahaone/payload-store/lib`                        | either  | The pure helpers: the pricing (`quote`), the routes, the category tree, `priceOf`, `currencyFor`, the fulfillment and coupon types, what a payment's return carries (`returnedIntentOf`, `returnedPaymentOf`), `PICKUP_PAYMENT_METHOD`, the identifier types, `orderNumberOf`, `paymentErrorKey` |
| `@pravahaone/payload-store/messages`                   | either  | `storeMessages(locale)`: the site tier's next-intl strings, also shipped as JSON in `messages/`                                                                                                                                                                                                  |
| `@pravahaone/payload-store/server`                     | server  | `storeServer` (the catalog readers, the pickup locations), the quote (`quoteCart`, `resolveCoupon`, `readStoreRules`), `resolveFulfillment`, `recordOrder`, `orderNumberOf`                                                                                                                      |
| `@pravahaone/payload-store/api`                        | browser | The requests beyond the ecommerce plugin's own hooks, plain functions with no React: `quoteCart`, `ordersOf`, `cancelOrder`, `payAgain`, `markPaid`                                                                                                                                              |
| `@pravahaone/payload-store/client/react`               | browser | Their query hooks (`useCartQuote`, `useOrders`, `useGuestOrder`) and the payment methods the provider is given (`STORE_PAYMENT_METHODS`)                                                                                                                                                         |
| `@pravahaone/payload-store/client`                     | panel   | The admin component the scan code field names by import path: its preview                                                                                                                                                                                                                        |
| `@pravahaone/payload-store/translations/languages/all` | either  | The panel's strings by Payload's language code (`translations`), each a Payload `Language`, and their types for an app's `useTranslation`, `StoreTranslations` and `StoreTranslationKeys`                                                                                                        |
| `@pravahaone/payload-store/translations/languages/*`   | either  | One language's table (`enTranslations`, `esTranslations`, …) and its `Language` (`en`, `es`, …), to extend or reword as Payload's i18n documentation does its own                                                                                                                                |

The sections in `@pravahaone/next/store` reach the plugin only through the
entries above, never by a relative path, so the registry can carry one to a
site as a file (`store-*` in the workspace's `registry.json`). The cart, the addresses and the payment itself are the
ecommerce plugin's `@payloadcms/plugin-ecommerce/client/react`.

## In any app

The plugin asks the platform for nothing: a Pravaha site passes
its permissions and who is told as any app does, and core registers the
rest for it: the capabilities, the roles, the paths, the account's entry,
deny-by-default access and the access declarations of its and the ecommerce plugin's
collections. Its processor events and its allocation target register with
the payment plugin, which is there in any app that installs it.
`dev/payload.config.ts` in the source tree is an app of its own roles and
uploads with the profile, payment, content and location plugins, and
`dev/standalone.config.ts` one without profile: in euros and ounces,
payment at pickup on, a collection and the global overridden; their
suites are what the shape is held to.

## Beside other access plugins

The plugin's rules are its collections' and fields' own `access`: an order,
a cart and an address are their customer's, and a draft product is the
catalog's. A plugin that replaces a collection's `access` wholesale, as
`@shefing/authorization` does, wipes them on an app that installs both, and
silently: the site still boots, and anyone reads what was private. One that
composes with the access already there by `and`, as `@shefing/abac` and
`@payloadcms/plugin-multi-tenant` do, leaves them standing.

## Documentation

The guide to this plugin is [apps/docs/content/docs/store.mdx](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/store.mdx).

## Tested on

The Payload beta the repository builds and tests against, the lowest
the range in `peerDependencies` accepts.

## Development

The package is built with `swc` for JavaScript and `tsc` for declarations
into `dist/`, which is what the tarball carries beside `messages/`; in the
workspace every subpath resolves to `src/`. The message files are imported
with `with { type: 'json' }`, which `swc` keeps
(`jsc.experimental.keepImportAttributes`), so the built server entries
load under Node without a bundler once their dependencies are built too;
`./client` needs one, as its admin components do.
`pnpm build`, `pnpm check` (the fallback against the dev config's
generated file, then the types against that file, then against no
generated file at all: `src/types.fallback.ts` is what stands in),
`pnpm test:unit` (the pricing, the hold, the category tree, the customer
predicate, the headless tier), `pnpm test:int` (needs Postgres; see
`vitest.int.config.ts`). `pnpm generate:types` writes `dev/payload-types.ts`,
which is not committed; `pnpm generate:fallback` derives
`src/types.fallback.ts` from it after the module's collections change. The
`dev/` Payload apps, the scripts and the suites are not published.

## License

MIT; see the repository's `LICENSE`.
