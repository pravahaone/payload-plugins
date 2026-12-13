# @pravahaone/shared

The helpers the `@pravahaone` Payload plugins have in common. It is not a
plugin and adds nothing to a Payload config. Each plugin installs it as a
dependency, so most apps never import it.

- A small request client for the browser, and the refusals it reads
- Helpers for endpoints and plugins: refusals, transactions, row locks,
  options kept on the config, collection overrides
- Dates and amounts in a time zone and a country
- The `order` values the plugins run in (`PLUGIN_ORDER`)

## Install

```sh
pnpm add @pravahaone/shared
```

`payload` and `@date-fns/tz` are optional peer dependencies. Only the entry
that loads one needs it:

| Import                       | Needs          | Holds                                                                                                                                                                                                                                                                                           |
| ---------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@pravahaone/shared`         | nothing        | The request client (`send`, `read`, `configureRequests`), refusals for pages, `idOf`, date and time formatting, time zones, `formattingLocale`, web storage that never throws (`readStored`, `writeStored`), a package's words for a locale or its language (`shippedFor`). Safe in the browser |
| `@pravahaone/shared/payload` | `payload`      | Helpers for endpoints and plugins: `refuse`, `requireUser`, `withTransaction`, `lockRow`, `defineOptionsStore`, `withOverride`, `mergeTranslations`, `PLUGIN_ORDER`, `refuseStaleSaves`, tokens, and more                                                                                       |
| `@pravahaone/shared/zones`   | `@date-fns/tz` | A day and a clock time in a time zone (`dayInZone`, `instantInZone`, `onZoneClock`, `sameClockIn`)                                                                                                                                                                                              |

## Use

```ts
import { refusalMessage, send } from '@pravahaone/shared'
import { refuse } from '@pravahaone/shared/payload'

// In a page: send a request, and show a refusal in the page's language.
const outcome = await send<{ id: string }>('/subscriptions', 'POST', body)
if (!outcome.ok) {
  setMessage(refusalMessage({ body: outcome.refused, fallback, t }))
}

// In an endpoint: refuse with a message key the page translates.
throw refuse(
  404,
  'profile.refusals.notYourNumber',
  'That number is not on your account.',
)
```

To write a document with no side effects, as a seed or an import does,
pass `context: { disableSideEffects: true }` to the
[Local API](https://payloadcms.com/docs/local-api/overview). Every plugin's
hooks then skip cache purges, machine translation, newsletter issues and
ePub builds. A hook that must still send an email, such as a registration's
confirmation, still sends it.

## Limits

- `configureRequests` sets one API route and one language for the whole
  page, not one per request.

## Documentation

- [Guide](https://pravahaone.github.io/payload-plugins/docs/shared)
- [Guide source](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/shared.mdx)

## License

MIT. See the repository's `LICENSE.md`.
