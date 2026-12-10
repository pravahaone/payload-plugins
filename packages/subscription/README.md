# @pravahaone/payload-subscription

Subscriptions for a Payload 4 site: consent and delivery for the content
it publishes. People subscribe to tags, with double opt-in, as
subscribers of their own that need no account and link to one where there
is; a document under a subscribable tag mails its subscribers once,
when it first publishes, or in a daily or weekly digest; every send is
an issue that records what went out and to whom; a do-not-mail list
outlives an account; the provider's delivery events land on a webhook
the plugin mounts. Beside the plugin, a site tier for a Next.js app: the
signup form, the confirmation and unsubscribe pages, and the preference
center, built on a headless tier of the six requests they make. It is a
Payload plugin in the shape of the first-party ones: your app
installs it, passes what it holds, and generates its own types and
migrations.

## Install

```sh
pnpm add @pravahaone/payload-subscription
```

The plugin depends on `@pravahaone/shared` for its helpers and on
`@pravahaone/payload-messaging` for the mail kit the issues are rendered
with; both come with it, and neither is a platform: the plugin requires
nothing of Pravaha. It reads the account lifecycle stamps
`@pravahaone/payload-profile` adds to your app's users where they are there,
and needs none of them. `payload` is a peer, and so are Payload's own
`@payloadcms/richtext-lexical`, `@payloadcms/translations` and
`@payloadcms/ui`: your app's copies, in the range `peerDependencies` names, at the one version Payload releases them at and checks at boot.

The module's sections are in `@pravahaone/next/subscription`, the binding to
Next.js, so an app that installs the plugin alone
takes none of their libraries.

## Use

```ts
import { buildConfig } from 'payload'

import { subscriptionPlugin } from '@pravahaone/payload-subscription'

// Your app's own rules, written as Payload's ecommerce template writes one.
const hasRole =
  (...roles: string[]) =>
  ({ req }: { req: { user: { roles?: string[] } | null } }) =>
    Boolean(req.user?.roles?.some((role) => roles.includes(role)))
const isAdmin = hasRole('admin')
const isEditor = hasRole('admin', 'editor')

export default buildConfig({
  // ...
  plugins: [
    subscriptionPlugin({
      access: {
        manageIssueRecords: isAdmin,
        manageSubscribers: isEditor,
        removeSuppressions: isAdmin,
        readIssues: isEditor,
        resendIssues: isEditor,
      },
      collections: ['posts'],
      replyTo: process.env.EMAIL_REPLY_TO,
      webhook: { secret: process.env.RESEND_WEBHOOK_SECRET },
    }),
  ],
})
```

The plugin installs `issues`, `subscribers` and `suppressions`, the
webhook endpoint `POST /api/subscription/webhooks/resend`, the `subscriptionSendIssue`
and `subscriptionCollectDigests` jobs, and merges its panel strings under the
`subscription` translation namespace, each string overridable from
`config.i18n.translations`. `subscribers` holds one row per address (the
per-tag consent record, the tokens, an optional `account`), and the
subscriber endpoints (`/api/subscribers/subscribe`, `confirm-subscription`,
`unsubscribe`, `preferences`). It extends three collections your app
brings, whose plugins run before it (`PLUGIN_ORDER.onModules`): the auth
collection (`slugs.users`) gains the hook that stops an erased or
memorialized account's mail and moves an account's row to its new address;
the tags collection gains the `newsletter` group that
makes a tag subscribable and sets its cadence; each listed collection
gains the `newsletter` group that says whether publishing mails. Nothing
is read from the environment: an app passes `replyTo` and
`webhook: { secret }` from wherever it keeps them, a Pravaha site
from `EMAIL_REPLY_TO` and `RESEND_WEBHOOK_SECRET`.

After installing, generate your app's types and a migration:

```sh
pnpm payload generate:types
pnpm payload migrate:create
```

No migration ships in the package.

## Jobs

| Task                         | Queue     | When                                                                       |
| ---------------------------- | --------- | -------------------------------------------------------------------------- |
| `subscriptionSendIssue`      | `default` | Queued as an issue is made or resumed, and again by itself for each batch. |
| `subscriptionCollectDigests` | `default` | Hourly, on the hour.                                                       |

Payload runs a task only when your app runs its job queue: `GET
/api/payload-jobs/run` on a schedule, which also queues the scheduled
tasks, with `allQueues=true` where messaging's `mail` queue is in use.
Payload's run endpoint admits only the panel's users by default, so a cron
that calls it needs `jobs.access.run` (a secret it sends, checked there).

## Options

Every option but `access` is optional; the default is what an
unconfigured app gets.

| Option                                                                                                   | Type                                                           | Default                  | What it is                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `access.readIssues`, `.resendIssues`, `.manageIssueRecords`, `.manageSubscribers`, `.removeSuppressions` | `({ req }) => boolean`                                         | required                 | Your app's staff permissions: who reads what was sent and withdraws a scheduled issue, who sends a document again, who writes an issue's record by hand and reads a subscriber's tokens, who manages the subscriber and do-not-mail lists, and who removes an address from the latter. A member keeps their own subscriptions whatever they say. A Pravaha site passes `fromRoles(SUBSCRIPTION_PERMISSIONS)`. |
| `accountPath`                                                                                            | `string`                                                       | `/account/notifications` | The site path of the page that holds the preference center, which the account navigation points at.                                                                                                                                                                                                                                                                                                           |
| `blocks`                                                                                                 | `Record<string, BlockRenderer>`                                | `{}`                     | Mail renderers by block slug, for the blocks a listed collection's body may carry. A body holding a block with no renderer is refused rather than sent with a gap.                                                                                                                                                                                                                                            |
| `cancelWindowMinutes`                                                                                    | `number`                                                       | `15`                     | How long a scheduled issue waits before the job may start, during which staff can cancel it. Zero sends at the next job run.                                                                                                                                                                                                                                                                                  |
| `captcha.verify`                                                                                         | `(token, action) => Promise<{ ok, reason? }>`                  | none                     | Your app's captcha check on a visitor's subscribe request, given the token and the action `subscribe`; `ok: false` refuses. None: the challenge is not enforced. A Pravaha site passes `turnstileCaptcha(…).verify`.                                                                                                                                                                                          |
| `collections`                                                                                            | `SubscriptionCollection[]`                                     | `[]`                     | The collections whose documents mail on first publish: a slug reads the conventional fields (`title`, `content`, `heroImage`, `meta.description`, the byline's linked and printed names, `slug`) and the document's `tags`; `{ slug, toIssue, tagsField, readersOnly }` replaces that reading, names the relationship field and, with `readersOnly`, mails only the subscribers who may read the document.    |
| `currentNoticeVersion`                                                                                   | `(payload) => Promise<string \| null>`                         | none                     | The version of the privacy notice a person is shown, stored with each subscription they ask for, with the page's language. `@pravahaone/payload-content` gives `publishedPrivacyVersion`.                                                                                                                                                                                                                     |
| `digest`                                                                                                 | `{ hour?, weekday? }`                                          | 06:00 UTC, Monday        | When digests go out: the hour (UTC) and, for weekly tags, the day.                                                                                                                                                                                                                                                                                                                                            |
| `postalAddress`                                                                                          | `(payload, req?) => Promise<{ name?, addressLines? } \| null>` | none                     | The organization's name and postal address, printed in every issue's footer, which anti-spam laws ask for. None: issues carry none, and start-up and each issue's screen warn. A Pravaha site passes the location plugin's `organizationIdentity`.                                                                                                                                                            |
| `replyTo`                                                                                                | `string`                                                       | none                     | Where replies to an issue, and the mailto unsubscribe, go. None: the sender's own address.                                                                                                                                                                                                                                                                                                                    |
| `tags`                                                                                                   | `string`                                                       | `tags`                   | The collection subscriptions point at.                                                                                                                                                                                                                                                                                                                                                                        |
| `slugs.users`                                                                                            | `string`                                                       | `users`                  | Your app's auth collection: what a subscriber's `account` points at, and where the lifecycle hook goes.                                                                                                                                                                                                                                                                                                       |
| `webhook.secret`                                                                                         | `string`                                                       | none                     | The signing secret of the provider's delivery-event webhook. None: the webhook answers that it is not configured, and the provider's retries become the grace period to set it.                                                                                                                                                                                                                               |

## What an app reads

`subscriptionOptions(payload)` is the resolved options; `SUBSCRIPTION_PATHS`
the site paths the module's pages occupy (`/newsletter/confirm`,
`/newsletter/unsubscribe`), `RESEND_WEBHOOK_PATH` where the provider posts;
`SUBSCRIPTION_PERMISSIONS` what a Pravaha site passes to `fromRoles`.
`ISSUE_KINDS`, `ISSUE_STATUSES`,
`SUPPRESSION_REASONS`, `TAG_FREQUENCIES` and `VISIBILITIES` are the
vocabularies of the fields the plugin adds.

## Subpaths

| Import                                                        | Runs in | Holds                                                                                                                                                                                                   |
| ------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@pravahaone/payload-subscription`                            | server  | `subscriptionPlugin`, the options, the paths, the vocabularies                                                                                                                                          |
| `@pravahaone/payload-subscription/options`                    | server  | The options as the plugin resolved them (`subscriptionOptions`), its collections' slugs, `SUBSCRIPTION_PATHS` and `SCHEDULE_ISSUE_TASK`, without the rest of the plugin                                 |
| `@pravahaone/payload-subscription/roles`                      | server  | The capabilities each permission answers under Pravaha's roles (`SUBSCRIPTION_PERMISSIONS` is the root's too)                                                                                           |
| `@pravahaone/payload-subscription/rsc`                        | admin   | `NewsletterStatusField`, the panel's sidebar on a listed document, and `ResumeIssueField`, on an issue's own page, by import-map path; Resume and Send again only where `access.resendIssues` says yes  |
| `@pravahaone/payload-subscription/types`                      | either  | `Issue`, `Subscriber`, `Suppression`, `Tag`, `User`, `Subscription`: your app's generated types where it has them, the plugin's fallbacks where not                                                     |
| `@pravahaone/payload-subscription/lib`                        | server  | The tokens: `createToken` and `confirmationExpiry`                                                                                                                                                      |
| `@pravahaone/payload-subscription/messages`                   | either  | `subscriptionMessages(locale)`: the site tier's next-intl strings, also shipped as JSON in `messages/`                                                                                                  |
| `@pravahaone/payload-subscription/api`                        | browser | The requests: `subscribe`, `confirmSubscription`, `unsubscribe`, `subscribableTags`, `heldSubscriptions`, `savePreferences`, plain functions with no React                                              |
| `@pravahaone/payload-subscription/client/react`               | browser | The tags and the member's consent record as query hooks over `./api` (`useSubscribableTags`, `useHeldSubscriptions`), no markup                                                                         |
| `@pravahaone/payload-subscription/server`                     | server  | `subscribableTags(payload)`: the read the signup section makes before it mounts                                                                                                                         |
| `@pravahaone/payload-subscription/translations/languages/all` | either  | The panel's strings by Payload's language code (`translations`), each a Payload `Language`, and their types for an app's `useTranslation`, `SubscriptionTranslations` and `SubscriptionTranslationKeys` |
| `@pravahaone/payload-subscription/translations/languages/*`   | either  | One language's table (`enTranslations`, `esTranslations`, …) and its `Language` (`en`, `es`, …), to extend or reword as Payload's i18n documentation does its own                                       |

The sections in `@pravahaone/next/subscription` reach the plugin only through
the entries above, never by a relative path, so the registry can carry one
to a site as a file.

## On Payload's website template

The conventional reading is the template's post shape: `title`,
`content`, `heroImage`, `meta.description` from the SEO plugin, `slug`,
and the authors it credits (`populatedAuthors`). Its taxonomy is
`categories`, which its posts relate to through a field of the same name,
so a site built on it names both:

```ts
subscriptionPlugin({
  access,
  collections: [{ slug: 'posts', tagsField: 'categories' }],
  tags: 'categories',
})
```

## In an app that is not Pravaha

The plugin registers nothing with a platform: your app's `access`
decides, and your app links its own pages to the account page and the
paths the plugin names. The
lifecycle hook that suppresses an erased or memorialized address reads
the fields `@pravahaone/payload-profile` adds, and does nothing where they are
absent. `dev/standalone.config.ts` in the source tree is that app, and
its suite is what the shape is held to.

## Beside other access plugins

The plugin's rules are its collections' and fields' own `access`: the
subscribers, the issues and the suppression list are staff's. A plugin that
replaces a collection's `access` wholesale, as `@shefing/authorization`
does, wipes them on an app that installs both, and silently: the site still
boots, and anyone reads what was private. One that composes with the access
already there by `and`, as `@shefing/abac` and
`@payloadcms/plugin-multi-tenant` do, leaves them standing.

## Documentation

The guide to this plugin is [apps/docs/content/docs/subscription.mdx](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/subscription.mdx).

## Tested on

The Payload beta the repository builds and tests against, the lowest
the range in `peerDependencies` accepts.

## Development

The package is built with `swc` for JavaScript and `tsc` for
declarations into `dist/`, which is what the tarball carries beside
`messages/`; in the workspace every subpath resolves to `src/`. `pnpm
build`, `pnpm check` (that the fallback still matches the dev config's
generated file, then the types against that file, then against no
generated file at all: `src/types.fallback.ts` is what stands in),
`pnpm test:unit`, `pnpm test:int` (needs Postgres; see
`vitest.int.config.ts`). `pnpm generate:types` writes
`dev/payload-types.ts`, which is not committed; `pnpm generate:fallback`
derives `src/types.fallback.ts` from it after the module's collections
change. The `dev/` Payload apps, the scripts and the suites are not
published.

## License

MIT; see the repository's `LICENSE`.
