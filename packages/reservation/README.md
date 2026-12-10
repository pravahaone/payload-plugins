# @pravahaone/payload-reservation

Booking on the account model for a Payload 4 site, in two halves. Stays are
rooms, stay types and stay reservations on `payload-reserve`, whose
availability, conflicts and status machine are used as they are, with the
module's request flow, a coordinator's approval per location and a
self-service deadline on top. Events and registrations are the module's own
collections: an event is content with sessions and a capacity each, a
registration is one member's place at it, taken under a lock within
capacity or waitlisted, with a ticket the desk scans, a bed where the event
offers one, and money settled by card through the payment plugin's processor or
at the desk. A visitor with no account registers as the guest they name,
behind a captcha, and comes back by their ticket's link, which pays and
cancels the registration; one who asks for a stay comes back by the
stay's link. Both halves share the guest party, the
waiver frozen at booking, the payment record, the deadlines and the
messages a booking sends. The calendar files a site publishes (the site's events, a
location's, one event's) are the plugin's own endpoints. It is a Payload
plugin in the shape of the first-party ones: your app installs
it, passes what it holds, and generates its own types and migrations.

## Install

```sh
pnpm add @pravahaone/payload-reservation
```

The plugin needs `paymentPlugin` (`@pravahaone/payload-payment`) before it
among your app's plugins: the card processor's adapter, the account's one
customer, the one webhook route and the payments inbox a booking's money is
confirmed from are its. It refuses to boot without it, and says so.
A waiver is frozen from your app's legal documents,
`@pravahaone/payload-content`'s where your app runs it or the collection
`slugs.legalDocuments` names; an app without them asks no waiver and has
none of its fields. An event carries `@payloadcms/plugin-seo`'s `meta` tab
where your app runs that plugin. `@pravahaone/payload-content` is an
optional peer, read by its slugs and never imported: where your app runs
it, a post and an album may name an event, and an event is in the site's
search and listings where your app registers it there, as a Pravaha
site's `pravaha()` does.
`@pravahaone/payload-location` is an optional peer: where your app has it,
a room and an event belong to a location and the plugin adds to the
location who may confirm a stay there; without it, an event is held at a
`venue` in words on the site's clock, and `stays: true` is refused. An
event with both is held at its venue and names its location as the
organizer, on the page, in its structured data, calendars and mail
(`eventPlace` from `./lib`);
`@pravahaone/shared`, `@pravahaone/payload-fields` and `@pravahaone/payload-messaging` come with them.
`payload` is a peer, and so are Payload's own `@payloadcms/plugin-seo`,
`@payloadcms/richtext-lexical`, `@payloadcms/translations` and
`@payloadcms/ui`: your app's copies, in the range `peerDependencies` names, at the one version Payload releases them at and checks at boot.
`sharp` is a peer too: your app's copy, the one Payload resizes images
with. The plugin draws a wallet pass's images with it.

The module's sections are in `@pravahaone/next/reservation`, the binding to
Next.js, so an app that installs the plugin alone
takes none of their libraries.

## Use

```ts
import { buildConfig } from 'payload'

import { paymentPlugin, stripeAdapter } from '@pravahaone/payload-payment'
import {
  reservationPlugin,
  type Permission,
} from '@pravahaone/payload-reservation'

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
    reservationPlugin({
      access: {
        manageBookings: staff,
        coordinateEventsAt: staff,
        manageEvents: staff,
        checkInGuestsAt: staff,
      },
      notify: { bookings: () => ['bookings@example.org'] },
    }),
  ],
})
```

This is events alone, which is what the plugin offers unless your app
asks for stays (`stays: true`); stays, on `payload-reserve`, need the
location plugin and add their own permissions and `notify.stays`. An app
with the location plugin names places, and one
with legal documents asks a waiver. A Pravaha site passes the platform's permissions
instead (`access: fromRoles(RESERVATION_PERMISSIONS, { byLocation: RESERVATION_LOCATION_PERMISSIONS })`), and the platform
registers the capabilities, roles and paths for it.

The plugin installs its three collections and, with `stays: true`, the
stays plugin's four, adds to your app's locations its booking settings, registers its
processor events and its two allocation targets for the payments inbox,
adds an `event` field to content's posts and albums where content runs,
mounts the calendar and ticket
endpoints, queues the jobs that send the reminders, and merges
its panel strings under the `reservation` translation namespace, each
string overridable from `config.i18n.translations`. The plugin reads
nothing from the environment: a Pravaha site's `payload.config.ts`
reads the hours, the check-in window and the largest party from
`RESERVATION_SELF_SERVICE_DEADLINE_HOURS`, `RESERVATION_REMINDER_HOURS_BEFORE`,
`RESERVATION_CHECK_IN_OPENS_MINUTES_BEFORE` and `RESERVATION_LARGEST_PARTY` with
core's `envCount`, and builds the wallets in its
`src/adapters/wallets.ts`.

After installing, generate your app's types and a migration:

```sh
pnpm payload generate:types
pnpm payload migrate:create
```

No migration ships in the package.

## Jobs

| Task                            | Queue     | When                                                                                                                              |
| ------------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `reservationRemindRegistration` | `default` | Queued for each registration, to run its `deadlines.reminderHoursBefore` before the first session.                                |
| `reservationRemindPayment`      | `default` | Queued for a booking that still owes, to remind it.                                                                               |
| `reservationExpireCheckout`     | `default` | Queued as a booking with money due is cancelled, to close its payment page.                                                       |
| `reservationBookLinkedStay`     | `default` | Queued to book the bed of a registration confirmed other than by its own request.                                                 |
| `reservationCancelWithEvent`    | `default` | Queued as an event is called off, to cancel its registrations.                                                                    |
| `reservationSyncEventTimezones` | `default` | Queued as a location's time zone is corrected, to move its sessions.                                                              |
| `reservationCancelLapsedStay`   | `default` | With stays, queued for a stay request where `deadlines.pendingStayHours` is set, to cancel it if still pending then.              |
| `reservationClearGuestContact`  | `default` | Daily at 04:10: clears the email, phone and address of hosted guests whose bookings ended `retention.hostedGuestContactDays` ago. |

Payload runs a task only when your app runs its job queue: `GET
/api/payload-jobs/run` on a schedule, which also queues the scheduled
tasks, with `allQueues=true` where messaging's `mail` queue is in use.
Payload's run endpoint admits only the panel's users by default, so a cron
that calls it needs `jobs.access.run` (a secret it sends, checked there).

## Options

Every option but `access` and `notify` is optional; the default is what
an unconfigured app gets.
A slug that defaults to the content plugin's takes that plugin's default;
an app that renames content's collections names them here too.

| Option                                                                                                                                                                                   | Type                                                  | Default                                                     | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deadlines.selfServiceHours`, `deadlines.reminderHoursBefore`                                                                                                                            | `number`                                              | `48`, `48`                                                  | Until when before its start a guest may edit or cancel a booking themselves; when a registration's reminder with its ticket is mailed. Neither is checked: the plugin takes each number as given. A location, and an event, override the first for their own bookings; an event overrides the second with its own `reminderHoursBefore` (24 for a day before, 168 for a week before).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `deadlines.pendingStayHours`                                                                                                                                                             | `number \| null`                                      | `null`                                                      | With stays, the hours after which a stay request nobody has confirmed lapses: it is cancelled, which frees its room and tells its guest and the location's staff. A stay booked with a registration never lapses. `null` never.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `links.donate`                                                                                                                                                                           | `string`                                              | none                                                        | A site path or URL of the site's donate page, which every ticket and registration message links to; an app without one passes nothing and the line is not printed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `captcha.verify`                                                                                                                                                                         | `(token, action) => Promise<{ ok, reason? }>`         | none                                                        | Your app's captcha check on a visitor's registration or stay request, given the token and the action `register`; `ok: false` refuses. None: the challenge is not enforced. A Pravaha site passes `turnstileCaptcha(…).verify`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `checkInOpensMinutesBefore`                                                                                                                                                              | `number`                                              | `60`                                                        | How long before a session the desk may check people in, in minutes, where an event sets no time of its own.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `currency`                                                                                                                                                                               | `string`                                              | `usd`                                                       | The site's currency, a three-letter code: a new price's currency and every booking's payment default, and what money is shown in where a record names none.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `largestParty`                                                                                                                                                                           | `number \| null`                                      | none                                                        | The most people one event registration may bring, the registrant counted, wherever an event sets no limit of its own (`largestParty` on the event). A member past it is refused; the desk and whoever looks after bookings go past it with a reason, recorded on the registration. None: no limit.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `ageOfMajority`                                                                                                                                                                          | `number`                                              | `18`                                                        | The age below which a person in a guest party is a minor, as your app's member policy says it: an app whose profile plugin's `memberPolicy` names another passes it here too.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `genders`                                                                                                                                                                                | `GenderOption[]`                                      | `GENDER_OPTIONS`                                            | The genders a booking offers where it includes lodging, for the requester and each party row. Pass the profile plugin's list, so a booking offers what the profile does.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `gifts`                                                                                                                                                                                  | `boolean`                                             | whether `@pravahaone/payload-donation` is among the plugins | Whether a price paid now may invite a gift beside it, charged with the booking and recorded as a donation by the module that records gifts (the donation module reads the checkout's `giftAmount`). An app with no such module leaves it off.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `access.manageBookings`, `.confirmStays`, `.coordinateEventsAt`, `.coordinateStaysAt`, `.manageEvents`, `.manageLocations`, `.manageStaySetup`, `.stayWithoutCharge`, `.checkInGuestsAt` | `({ req }) => boolean` or `ScopedPermission`          | required                                                    | Your app's staff permissions: who changes any registration or stay, who confirms a stay anywhere, where someone coordinates events and stays, who manages events, who manages the locations (and so reads a location's guest contact), who manages stay types, rooms and schedules, who stays without charge, and where someone checks guests in at events. `.coordinateEventsAt`, `.coordinateStaysAt` and `.checkInGuestsAt` may answer with the ids of the locations where they hold (`ScopedPermission`). A guest keeps their own bookings whatever they say. A Pravaha site passes `fromRoles(RESERVATION_PERMISSIONS, { byLocation: RESERVATION_LOCATION_PERMISSIONS })`. Without `stays: true`, `.confirmStays`, `.coordinateStaysAt`, `.manageStaySetup` and `.stayWithoutCharge` may be left out, and `.manageLocations` too where your app has no locations; nobody holds what is left out. |
| `notify.bookings`, `notify.stays`                                                                                                                                                        | `({ location, payload, req }) => string[]`            | required                                                    | Who is told, by address: of a registration to vouch for or one cancelled, and whom the desk names as able to confirm (`bookings`); of a stay to confirm or one cancelled (`stays`); each is asked with the booking's location. `() => []` tells nobody. A Pravaha site passes `holdersOf(RESERVATION_PERMISSIONS.manageBookings, RESERVATION_PERMISSIONS.coordinateEventsAt)` and `holdersOf(RESERVATION_PERMISSIONS.confirmStays, RESERVATION_PERMISSIONS.coordinateStaysAt)`. Without `stays: true`, `stays` may be left out.                                                                                                                                                                                                                                                                                                                                                                       |
| `overrides.events`, `overrides.registrations`, `overrides.waiverSnapshots`, `overrides.reservations`, `overrides.schedules`, `overrides.stayRooms`, `overrides.stayTypes`                | `CollectionOverride`                                  | none                                                        | `({ defaultCollection }) => CollectionConfig`, as Payload's ecommerce plugin takes: the plugin's own collection in, as your app would have it out, its fields, hooks and the rest merged by your app. The slug stays. The four stays collections are handed over as the stays plugin built them, with this plugin's fields and hooks.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `retention.hostedGuestContactDays`                                                                                                                                                       | `number \| false`                                     | `365`                                                       | Days after a booking ends that a hosted guest's email, phone and address are cleared; the name stays. `false` keeps them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `slugs.users`, `slugs.media`                                                                                                                                                             | `string`                                              | `users`, `media`                                            | Your app's collections the plugin reaches for and never touches: the auth collection a guest, a coordinator and the desk are accounts of, and the upload collection an event's image comes from.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `slugs.legalDocuments`, `slugs.posts`, `slugs.albums`                                                                                                                                    | `string`                                              | `legal-documents`, `posts`, `albums`                        | The legal documents a waiver is (none, and no waiver is asked), and the posts and albums that may name an event.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `stays`                                                                                                                                                                                  | `boolean`                                             | `false`                                                     | Whether the plugin offers stays: `payload-reserve`'s rooms, stay types, schedules and stays, the house desk, and a bed booked with an event. Off, none of those collections or `/reserve/*` routes exists, an event offers no lodging and a registration asks for none.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `wallet.apple`, `wallet.google`, `wallet.logo`, `wallet.icon`                                                                                                                            | `AppleWalletOptions`, `GoogleWalletOptions`, `string` | none                                                        | The phone wallets a ticket is offered to: Apple's pass type (its identifiers, certificate and key; Apple's WWDR intermediate ships with the module) and Google's issuer and service account, each offered only with its settings; and the art a pass wears, an SVG or PNG file on disk, the icon defaulting to the logo. A Pravaha site builds them from `APPLE_WALLET_*` and `GOOGLE_WALLET_*`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

## What an app reads

`reservationOptions(payload)` is the resolved options; `RESERVATION_PERMISSIONS`
what a Pravaha site passes to `fromRoles`; `RESERVATION_PATHS`
the site paths the account pages, the events pages and the desk occupy by
default; and the slugs. `@pravahaone/payload-reservation/lib` has the routes (`eventPath`,
`ticketPath`, `checkInPath`, `calendarPath`, `eventCalendarPath`), and
`ticketLinkPath` with `TICKET_LINK_PARAM` for the link a guest is sent;
`@pravahaone/payload-reservation/server` the desk's pages' reads, `checkInEventsOf(req)`
for its front page and `checkInOf(req, { code, key, view })` for what a
segment under it opens (an event's desk list, a registration's desk
screen, its ticket), each a `NotFound` for whoever may not see it; the
link's key check (`verifyTicketLinkKey`), `walletLinks` for where a
ticket is added to each wallet, `checkInGuestsAnywhere(req)`
and `manageBookings(req)` for a page that asks who is looking, and
`checkInGuestsAt(req, event)` for whether they check guests in at that event
(the grant's locations, narrowed by the event's `checkInStaff`). The fields and
hooks the collections compose are the plugin's own.

## Subpaths

| Import                                                       | Runs in | Holds                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@pravahaone/payload-reservation`                            | server  | `reservationPlugin`, the options and the wallets' types, the paths, the slugs, the types                                                                                                                                                                                                                                                                                                                                                   |
| `@pravahaone/payload-reservation/types`                      | either  | `Reservation`, `StayRoom`, `StayType`, `Event`, `Registration`, `WaiverSnapshot`, `User`, `Location`: your app's generated types where it has them, the plugin's fallbacks where not                                                                                                                                                                                                                                                       |
| `@pravahaone/payload-reservation/mail`                       | server  | `eventMail`, an event written as a mail's content, and `registeredFor`, who holds a registration for it, without the rest of the plugin                                                                                                                                                                                                                                                                                                    |
| `@pravahaone/payload-reservation/options`                    | server  | The options as the plugin resolved them (`reservationOptions`) and their types, without the rest of the plugin                                                                                                                                                                                                                                                                                                                             |
| `@pravahaone/payload-reservation/roles`                      | either  | The capability each permission answers under Pravaha's roles (`RESERVATION_PERMISSIONS` is the root's too)                                                                                                                                                                                                                                                                                                                                 |
| `@pravahaone/payload-reservation/testing`                    | server  | `testWalletOptions()`: throwaway wallet settings for a test, made afresh on each call                                                                                                                                                                                                                                                                                                                                                      |
| `@pravahaone/payload-reservation/lib`                        | either  | The pure helpers: the pricing (`quote`, the modes, units and settlements), the stay purposes, the RSVP statuses, the routes, the self-service window, the party's fit, the calendar's `icsCalendar` and `icsEvent`, the desk's row types                                                                                                                                                                                                   |
| `@pravahaone/payload-reservation/messages`                   | either  | `reservationMessages(locale)`: the site tier's next-intl strings, also shipped as JSON in `messages/`                                                                                                                                                                                                                                                                                                                                      |
| `@pravahaone/payload-reservation/server`                     | server  | `eventServer`, `readCalendar`, the placement (`placeRegistration`, `placeStay`, `heldSeats`, `fits`), the lodging link, the desks (`checkInRegistration`, `checkInRows`, `checkInOf`, `houseDay`, `recordCheckInPayment`, `undoCheckIn`), who works them (`checkInGuestsAnywhere`, `checkInGuestsAt`, `manageBookings`), the ticket link's key, the wallet passes, the payment reminders and `notifyStayRequested`                         |
| `@pravahaone/payload-reservation/api`                        | browser | The requests a section makes, plain functions with no React: the stays (`stayLocations`, `stayPricing`, `staysOf`, `requestStay`, `changeStay`, `cancelStay`), the registrations (`openEvents`, `registrationsOf`, `requestRegistration`, `changeRegistration`, `cancelRegistration`, a visitor's `cancelVisitorRegistration`), the desk (`walkIn`, `checkIn`, …), the house desk (`houseCheckIn`, `houseCheckOut`, …) and `startCheckout` |
| `@pravahaone/payload-reservation/client/react`               | browser | The reads a section keeps on screen as TanStack Query hooks over `./api` (`useOpenEvents`, `useRegistrations`, `useStays`, `useVisitorStay`, `useStayLocations`, `useStayPricing`)                                                                                                                                                                                                                                                         |
| `@pravahaone/payload-reservation/client`                     | panel   | The two admin components the collections name by import path: the registration's actions panel and the event's "write the report"                                                                                                                                                                                                                                                                                                          |
| `@pravahaone/payload-reservation/translations/languages/all` | either  | The panel's strings by Payload's language code (`translations`), each a Payload `Language`, and their types for an app's `useTranslation`, `ReservationTranslations` and `ReservationTranslationKeys`                                                                                                                                                                                                                                      |
| `@pravahaone/payload-reservation/translations/languages/*`   | either  | One language's table (`enTranslations`, `esTranslations`, …) and its `Language` (`en`, `es`, …), to extend or reword as Payload's i18n documentation does its own                                                                                                                                                                                                                                                                          |

The sections in `@pravahaone/next/reservation` reach the plugin only through
the entries above, never by a relative path, so the registry can carry one
to a site as a file (`reservation-*` in the workspace's
`registry.json`). The ways to pay a form asks about are
`usePaymentInstructions` from `@pravahaone/payload-payment/client/react`.

## In any app

The plugin asks the platform for nothing: a Pravaha site passes
its permissions and who is told as any app does, and core registers the
rest for it: the capabilities, the roles, the paths and the account's
entries as far as stays are offered, deny-by-default access, the boot report on the
hours and the wallets, and the policy's values and features. Its processor
events and its inbox targets register with the payment plugin, which is
there in any app that installs it. `dev/app.ts` in the source tree is an
app of its own roles and uploads with the profile, payment, content and
location plugins, and `dev/standalone.config.ts` one without profile: a
shorter self-service window, a lower minimum age, one collection
overridden; their suites are what the shape is held to.

## Beside other access plugins

The plugin's rules are its collections' and fields' own `access`: a booking
is its guest's and staff's, and a draft event is staff's. A plugin that
replaces a collection's `access` wholesale, as `@shefing/authorization`
does, wipes them on an app that installs both, and silently: the site still
boots, and anyone reads what was private. One that composes with the access
already there by `and`, as `@shefing/abac` and
`@payloadcms/plugin-multi-tenant` do, leaves them standing.

## Documentation

The guide to this plugin is [apps/docs/content/docs/reservation.mdx](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/reservation.mdx).

## Tested on

The Payload beta the repository builds and tests against, the lowest
the range in `peerDependencies` accepts.

## Development

The package is built with `swc` for JavaScript and `tsc` for declarations
into `dist/`, which is what the tarball carries beside `messages/`; in the
workspace every subpath resolves to `src/`. The message files are imported
with `with { type: 'json' }` (the static ones and the dynamic ones alike),
which `swc` keeps (`jsc.experimental.keepImportAttributes`), so the built
server entries load under Node without a bundler; `./client` needs one,
as its admin components do. `pnpm build`, `pnpm check`
(the fallback against the dev config's generated file, then the types
against that file, then against no generated file at all:
`src/types.fallback.ts` is what stands in), `pnpm test:unit` (the pricing,
the purposes, the window, the calendar, the headless tier, the options),
`pnpm test:int` (needs Postgres; see `vitest.int.config.ts`).
`pnpm generate:types` writes `dev/payload-types.ts`, which is not
committed; `pnpm generate:fallback` derives `src/types.fallback.ts` from
it after the module's collections change. The `dev/` Payload apps, the
scripts and the suites are not published.

## License

MIT; see the repository's `LICENSE`.
