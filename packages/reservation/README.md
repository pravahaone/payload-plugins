# @pravahaone/payload-reservation

A Payload plugin for events that people register for, and for overnight
stays in rooms at your locations. Members and visitors without an account
can book.

- An `events` collection with sessions, a capacity for each session, prices and an optional waiver
- A `registrations` collection with one registration per person and event, confirmed when it fits and waitlisted when it does not
- A ticket with a QR code, which you can offer for Apple Wallet and Google Wallet
- Check-in endpoints for staff at the door, including payment taken there
- Payment online through Stripe Checkout, or on arrival
- Optional stays on [`payload-reserve`](https://www.npmjs.com/package/payload-reserve): rooms, stay types and stay requests a coordinator confirms
- Calendar files for all events, one location's events or one event
- Guest names suggested to a signed-in member, and a guest row linked to a related person's account

## Install

```sh
pnpm add @pravahaone/payload-reservation
```

Each release on GitHub also carries the package's tarball and checksums.
The repository's README explains how to
[install from them](https://github.com/pravahaone/payload-plugins/blob/main/README.md#install).

`payload`, `@payloadcms/plugin-seo`, `@payloadcms/richtext-lexical`,
`@payloadcms/translations`, `@payloadcms/ui`, `react`, `react-dom` and
`sharp` are peer dependencies, so the plugin uses your app's copies. Keep
Payload's packages at the same version. `@tanstack/react-query` is needed
only for the `client/react` hooks. `stripe` is a peer too: the plugin
registers the payment plugin's Stripe webhooks, which load it.
`@pravahaone/payload-payment`,
`@pravahaone/payload-messaging` and `@pravahaone/payload-fields` are
installed with the plugin.

## Use

The plugin needs the payment plugin, which holds the Stripe connection.
Your config must have an auth collection (`users`) and an upload collection
(`media`), or name yours in `slugMap`.

```ts
import { buildConfig } from 'payload'

import { paymentPlugin } from '@pravahaone/payload-payment'
import { stripeAdapter } from '@pravahaone/payload-payment/stripe'
import {
  reservationPlugin,
  type Permission,
} from '@pravahaone/payload-reservation'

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
    reservationPlugin({
      access: {
        manageBookings: staff,
        coordinateEventsAt: staff,
        manageEvents: staff,
        checkInGuestsAt: staff,
      },
      notify: { bookings: () => ['bookings@example.com'] },
    }),
  ],
})
```

This config offers events only. To offer stays, see
[Stays](https://pravahaone.github.io/payload-plugins/docs/reservation/stays).

Then generate your app's types and create a migration:

```sh
pnpm payload generate:types
pnpm payload migrate:create
```

No migration ships in the package. When a release also moves data, its
changelog entry gives the SQL. Add it at the end of the `up` function that
`migrate:create` writes, with ``db.execute(sql`…`)``.

Reminders and other follow-ups are Payload jobs, so your app must run its
job queue. See
[Run the job queue](https://pravahaone.github.io/payload-plugins/docs/reservation#run-the-job-queue).

## Options

`access` and `notify` are required. Every other option is optional. The
plugin reads nothing from the environment.

| Option                                                                                                                                                                                   | Type                                                  | Default                                                     | Description                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `access.manageBookings`, `.confirmStays`, `.coordinateEventsAt`, `.coordinateStaysAt`, `.manageEvents`, `.manageLocations`, `.manageStaySetup`, `.stayWithoutCharge`, `.checkInGuestsAt` | `({ req }) => boolean` or `ScopedPermission`          | required                                                    | Who does the staff work. Each one is described in [Decide who does what](https://pravahaone.github.io/payload-plugins/docs/reservation#decide-who-does-what). Without `stays: true`, the four stays permissions may be left out, and `manageLocations` too without the location plugin. A Pravaha site passes `createRolePermissions(RESERVATION_PERMISSIONS, { byLocation: RESERVATION_LOCATION_PERMISSIONS })`. |
| `notify.bookings`, `notify.stays`                                                                                                                                                        | `({ location, payload, req }) => string[]`            | required                                                    | The email addresses told about registrations (`bookings`) and stays (`stays`) at the booking's location. Return `[]` to tell nobody. Without `stays: true`, `stays` may be left out. A Pravaha site passes `createHolderRecipients(…)` with the matching permissions.                                                                                                                                             |
| `stays`                                                                                                                                                                                  | `boolean`                                             | `false`                                                     | Whether the plugin offers stays. Stays need the location plugin.                                                                                                                                                                                                                                                                                                                                                  |
| `disabled`                                                                                                                                                                               | `boolean`                                             | `false`                                                     | Whether the plugin adds only its collections, fields and tasks, so the database schema stays the same. Disabled, it mounts no endpoints, sends no mail and adds no admin calendar. Its jobs do nothing, except the one that clears guests' contact details. Its only hook on your accounts clears an erased account's links, and it adds none to your locations.                                                  |
| `currency`                                                                                                                                                                               | `string`                                              | `usd`                                                       | The currency of new prices, as an ISO 4217 code. A booking with no currency of its own is shown in it.                                                                                                                                                                                                                                                                                                            |
| `deadlines.selfServiceHours`, `deadlines.reminderHoursBefore`                                                                                                                            | `number`                                              | `48`, `48`                                                  | Hours before a booking starts after which a guest can no longer change or cancel it, and hours before a registration's first session that its reminder is sent. A location or an event can set its own.                                                                                                                                                                                                           |
| `deadlines.pendingStayHours`                                                                                                                                                             | `number \| null`                                      | `null`                                                      | Hours after which a stay request nobody has confirmed is cancelled. `null` keeps it pending.                                                                                                                                                                                                                                                                                                                      |
| `checkInOpensMinutesBefore`                                                                                                                                                              | `number`                                              | `60`                                                        | Minutes before a session that check-in opens, where the event sets no time of its own.                                                                                                                                                                                                                                                                                                                            |
| `largestParty`                                                                                                                                                                           | `number \| null`                                      | `10`                                                        | The most people one registration may bring, the registrant included, where the event sets no limit; `null` for no limit. Staff can go past it with a reason.                                                                                                                                                                                                                                                      |
| `ageOfMajority`                                                                                                                                                                          | `number`                                              | `18`                                                        | The age below which a person in a party counts as a minor. Pass the same value as the profile plugin's `memberPolicy.ageOfMajority`.                                                                                                                                                                                                                                                                              |
| `genders`                                                                                                                                                                                | `GenderOption[]`                                      | `GENDER_OPTIONS`                                            | The genders a booking with a bed asks for. Pass the profile plugin's list so both offer the same.                                                                                                                                                                                                                                                                                                                 |
| `donationsWithBookings`                                                                                                                                                                  | `boolean`                                             | whether `@pravahaone/payload-donation` is among the plugins | Whether a price paid online may invite a donation beside it. The donation plugin records it.                                                                                                                                                                                                                                                                                                                      |
| `captcha.verify`                                                                                                                                                                         | `(token, action) => Promise<{ ok, reason? }>`         | none                                                        | Checks a captcha on a visitor's registration or stay request. It gets the `x-captcha-response` header and the action `register`, and refuses with `ok: false`. Without it, there is no captcha check. A Pravaha site passes `turnstileCaptcha(…).verify`.                                                                                                                                                         |
| `links.donate`                                                                                                                                                                           | `string`                                              | none                                                        | A path or URL of your donation page. Tickets and registration emails link to it.                                                                                                                                                                                                                                                                                                                                  |
| `relatedPeople`                                                                                                                                                                          | `(req) => Promise<{ id, name }[]>`                    | none                                                        | The people a signed-in member may add to a registration or a stay by their account. A row picked from them links to that account, and the function is asked again when the booking is saved. A Pravaha site with the profile plugin gets the people the profile records as related.                                                                                                                               |
| `retention.hostedGuestContactDays`                                                                                                                                                       | `number \| false`                                     | `365`                                                       | Days after a booking ends that the email, phone and address of a guest booked by staff are cleared. The name stays. `false` keeps them.                                                                                                                                                                                                                                                                           |
| `wallet.apple`, `wallet.google`, `wallet.logo`, `wallet.icon`                                                                                                                            | `AppleWalletOptions`, `GoogleWalletOptions`, `string` | none                                                        | Apple Wallet and Google Wallet settings, and the logo and icon files for a pass. Each wallet is offered only when it has settings. See [Add a ticket to a phone's wallet](https://pravahaone.github.io/payload-plugins/docs/reservation/tickets#add-a-ticket-to-a-phones-wallet).                                                                                                                                 |
| `overrides.events`, `overrides.registrations`, `overrides.waiverSnapshots`, `overrides.reservations`, `overrides.schedules`, `overrides.stayRooms`, `overrides.stayTypes`                | `CollectionOverride`                                  | none                                                        | `({ defaultCollection }) => CollectionConfig`, as in Payload's ecommerce plugin. Return the collection with your changes. The slug cannot change.                                                                                                                                                                                                                                                                 |
| `slugMap.users`, `slugMap.media`                                                                                                                                                         | `string`                                              | `users`, `media`                                            | Your auth collection, and the upload collection an event's image comes from.                                                                                                                                                                                                                                                                                                                                      |
| `slugMap.legalDocuments`, `slugMap.posts`, `slugMap.albums`                                                                                                                              | `string`                                              | `legal-documents`, `posts`, `albums`                        | The collection a waiver comes from, and the posts and albums that may name an event. Without a legal documents collection, no waiver is asked.                                                                                                                                                                                                                                                                    |

## Example

Register the signed-in member for every session of an event, from your own
page. `party` lists the people who come with the member. When the
registration must be paid now, the answer carries the Stripe Checkout URL.

```ts
const response = await fetch('/api/registrations/request', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    eventId: event.id,
    sessionIds: event.sessions.map((session) => session.id),
    party: [{ ageGroup: 'adult', name: 'Sam Doe' }],
    waiverAccepted: true,
    locale: 'en',
  }),
})
if (response.ok) {
  const { status, checkoutUrl } = await response.json()
  if (checkoutUrl) window.location.assign(checkoutUrl)
}
```

`status` is `confirmed`, `waitlisted` or, when staff must confirm it first,
`pending`. The member's account needs a `givenName` and a `familyName`, or
the request is refused. `requestRegistration` from `@pravahaone/payload-reservation/api`
sends the same request. The other fields are in
[Take registrations](https://pravahaone.github.io/payload-plugins/docs/reservation/events#take-registrations).

## With other plugins

- **Payment** (`@pravahaone/payload-payment`) is required. It holds the
  Stripe adapter, the webhook route and the payments inbox. The plugin
  refuses to start without `paymentPlugin`. Its place in the `plugins` list
  does not matter.
- **Location** (`@pravahaone/payload-location`) is optional. With it, rooms
  and events belong to a location, and times use the location's time zone.
  Stays need it. Without it, an event has a `venue` in words and uses your
  admin panel's default time zone.
- **Content** (`@pravahaone/payload-content`) is optional. With it, posts and
  albums gain an `event` field, and a waiver is one of its legal documents.
- **SEO** (`@payloadcms/plugin-seo`): where it runs, events get its `meta`
  tab.
- **Messaging** (`@pravahaone/payload-messaging`) sends the plugin's emails
  after the change they report is saved. Without `messagingPlugin`, they are
  sent at once through Payload's email adapter.
- **Donation** (`@pravahaone/payload-donation`): with it,
  `donationsWithBookings` is on.
- **Profile** (`@pravahaone/payload-profile`): pass its `getRelatedPeople`
  from `@pravahaone/payload-profile/account` as the `relatedPeople` option,
  and a member can add the people recorded as related to them by their
  account. See
  [Related people on a booking](https://pravahaone.github.io/payload-plugins/docs/reservation/related-people).
- **Subscription** (`@pravahaone/payload-subscription`) can email events to
  subscribers. See
  [Email an event to subscribers](https://pravahaone.github.io/payload-plugins/docs/reservation/events#email-an-event-to-subscribers).
- **Access plugins.** The plugin's access rules are its collections' and
  fields' own `access`. A plugin that replaces a collection's `access`, as
  `@shefing/authorization` does, removes them without an error, and private
  bookings become readable. A plugin that adds its rules with `and`, as
  `@shefing/abac` and `@payloadcms/plugin-multi-tenant` do, keeps them.

## Tested on

Payload `4.0.0-beta.14`. The peer range is
`>=4.0.0-beta.14 <4.0.0-canary || >=4.0.0-rc.0 <5`.

## Limits

- Stays are off unless you pass `stays: true`, and they need the location
  plugin. One stay books one room. A guest can ask for at most 30 nights.
- Online payment goes through Stripe Checkout only. There is no card hold.
- Nothing is cancelled for being unpaid. Staff decide.
- The plugin does not refund. You refund in the Stripe Dashboard, and the
  refund is added to the payments inbox for staff. The booking itself is
  not changed.
- A pass saved to a phone's wallet does not change after the booking does.
  Check-in refuses a cancelled ticket.
- A registration's sessions and party change only through the change
  endpoint, not by editing the fields.
- A guest row's link to an account is not copied to the stay booked with a
  registration. The ticket and the reminder go to the member who booked,
  not to a linked guest.
- The database adapter must support transactions. The plugin places
  bookings under a row lock, and warns at start-up when transactions are
  off.

## Documentation

- [Guide](https://pravahaone.github.io/payload-plugins/docs/reservation)
- [Guide source](https://github.com/pravahaone/payload-plugins/tree/main/apps/docs/content/docs/reservation)

## Development

`pnpm build` builds `dist/` with `swc`, and the type declarations with
`tsc`. In the workspace, every subpath resolves to `src/`.

| Command                  | What it does                                                                                                      |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `pnpm check`             | Checks that `src/types.fallback.ts` is current, then the types with and without stays and without generated types |
| `pnpm test:unit`         | Runs the unit tests                                                                                               |
| `pnpm test:int`          | Runs the integration tests; needs PostgreSQL (see `vitest.int.config.ts`)                                         |
| `pnpm generate:types`    | Writes `dev/payload-types.ts`, which is not committed                                                             |
| `pnpm generate:fallback` | Writes `src/types.fallback.ts` from it, after a collection changes                                                |

`dev/payload.config.ts` is a test app with the profile, payment, content and
location plugins. `dev/standalone.config.ts` uses its own slugs, a shorter
change deadline and two overridden collections. `dev/without-stays/` runs
the plugin without stays. The `dev/` apps, the scripts and the tests are
not published.

## License

MIT. See the repository's `LICENSE.md`.
