# @pravahaone/shared

The plumbing Pravaha's plugins share without the platform: a plugin that asks nothing of `@pravahaone/core` reads these
here. Three entries, split by what each imports, so an app takes only the
library of the entry it loads.

- `.` imports nothing. The refusal a server names and the words a page
  gives it (`refusalOf`, `refusalMessage`, the `Refusal` and
  `RefusalTranslator` types), the request client that reads
  it (`send`, `read`, `docsOf`, `answered`, `Outcome`, and `api()` for the route it calls), on `/api` in the
  browser's language until the page calls `configureRequests({ apiRoute,
  language })` with Payload's `routes.api` and its own locale's Payload
  code (`requestLanguage()` reads it back, for a client of another
  library to send the same), a form's
  refusal (`FormRefusal`, `formError`, which the binding's forms and the
  plugins' panels both show), a relationship's id (`idOf`), a moment on a
  zone's clock (`formatDateTime`, `formatDateTimeRange`), and a reader's
  and the site's zone (`readerZone`, `readerZoneOf`, `siteZoneOf`,
  `isZoneName`, `browserZone`).
- `./payload` imports `payload`, its optional peer, and `node:crypto`. The
  server's half of a refusal (`refuse`, `refusalResponse`, `requireUser`,
  `signInRequired`, `readJsonBody`), a plugin's options on the config
  (`defineOptionsStore`, `configOf`, the `OptionsSource` type), its panel strings on your app's
  `i18n` (`mergeTranslations`), `withTransaction`, a row taken for the
  request's transaction (`lockRow`, with `warnWithoutTransactions` for an adapter that opens none), a bulk write that fails on any
  document turned into a throw (`throwOnBulkErrors`), what a reader in any language finds
  published (`publishedWhere`, `statusIsPerLanguage`), a record's external-safe id stamped after
  insert (`createStampPublicIdHook`, `derivePublicId`), link tokens
  (`createToken`, `confirmationExpiry`), the key a link carries
  (`createLinkKey`, `verifyLinkKey`), a constant-time compare for a
  presented secret (`safeEqual`), where each plugin runs (`PLUGIN_ORDER`),
  the cache an app refreshes when a page changes (`revalidateAddressed`,
  `revalidateEveryLocale`, the `Revalidate` type), whether a write asked
  for no side effects (`sideEffectsDisabled`, below),
  and the boot checks that an app answered each of a plugin's access
  permissions and named who it tells (`requirePermissions`, `requireRecipients`). A plugin's panel strings are its own,
  merged in the plugin as Payload's plugins merge theirs.
- `./zones` imports `@date-fns/tz`, its optional peer. A day and a clock
  time in a zone, and the same clock in another (`dayInZone`,
  `instantInZone`, `onZoneClock`, `sameClockIn`).

A write that should happen and nothing beside it, as a seed's or an
import's, passes `context: { disableSideEffects: true }` to the Local API.
Every plugin's hook that acts beyond the write honors it: no cache is
purged, no machine translation, newsletter issue or ePub is queued. The
hooks read it through `sideEffectsDisabled(req.context, own)`, where `own`
is the hook's older key, which still works on its own: `disableRevalidate`,
`disableAutoTranslate`, `newsletterSkip`, `publicationSkip`. The name
follows the `disableRevalidate` of Payload's `website` template. A write
that must still mail someone, such as a registration's confirmation, is not
silenced by it.

The main entry is what a browser, a headless client and a server import
alike: it imports nothing from `payload`, `node:*` or `@date-fns/tz`. An
app that loads `./payload`
has Payload already; one that loads `./zones` adds `@date-fns/tz`.

## Install

```sh
pnpm add @pravahaone/shared
```

Each release on GitHub also carries the package's tarball and the
checksums, the other way to install it, as the repository's README says
under
[Install](https://github.com/pravahaone/payload-plugins/blob/main/README.md#install).

`payload` (in the range `peerDependencies` names) and `@date-fns/tz`
are optional peers, installed by your app that loads the entry asking for
each. `pnpm check:install` packs the package and installs it into a bare
project outside the workspace: the main entry loads with neither peer,
and each other entry loads once its own is added.

## Use

```ts
import { formatDateTime, refusalMessage, send } from '@pravahaone/shared'
import { refuse, withTransaction } from '@pravahaone/shared/payload'

// A page: one request, and the words for a refusal.
const outcome = await send<{ id: string }>('/subscriptions', 'POST', body)
if (!outcome.ok) {
  setMessage(refusalMessage({ body: outcome.refused, fallback, t }))
}

// An endpoint: refuse with the message key the page words it by.
throw refuse(
  404,
  'profile.refusals.notYourNumber',
  'That number is not on your account.',
)
```

The platform's `@pravahaone/core` re-exports some of these from its own
entries (`./lib`, `./api`, `./react`, `./access`, `./db`, `./plugin`,
`./refusals`, `./tokens`); a plugin imports this package, never core.

## Documentation

The guide to this package is [apps/docs/content/docs/shared.mdx](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/shared.mdx).

## Tested on

The Payload beta the repository builds and tests against, the lowest
the range in `peerDependencies` accepts.

## License

MIT; see the repository's `LICENSE`.
