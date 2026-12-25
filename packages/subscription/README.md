# @pravahaone/payload-subscription

A Payload plugin for email newsletters. People subscribe to your tags, and
a document published under a tag is emailed to its subscribers.

It is for Payload 4, which is in beta; the peer range starts at
`4.0.0-beta.15`.

- A `subscribers` collection with one document per address, with or without an account
- Double opt-in per tag, with the consent recorded
- A document emailed once when it is first published, after a window in which staff can cancel it
- Daily or weekly digests per tag
- An `issues` collection that records each send, and resumes one that failed
- A `suppressions` collection: a do-not-mail list kept by address
- A webhook for Resend's bounces and complaints

## Install

```sh
pnpm add @pravahaone/payload-subscription @pravahaone/payload-messaging
```

`payload`, `@payloadcms/richtext-lexical`, `@payloadcms/translations`,
`@payloadcms/ui` and `react` are peer dependencies, so the plugin uses your
app's copies. Keep Payload's packages at the same version.
`@tanstack/react-query` is needed only for the `client/react` hooks.
`@pravahaone/payload-messaging` is a peer dependency too, and the line
above adds it to your app.

## Use

The plugin needs a tags collection and the collections whose documents it
emails. The messaging plugin sends the emails, through a bulk mailer.

```ts
import { buildConfig } from 'payload'

import { messagingPlugin, resendBulk } from '@pravahaone/payload-messaging'
import { subscriptionPlugin } from '@pravahaone/payload-subscription'

// Your app's own rules: here, by the `roles` on each user.
const hasRole =
  (...roles: string[]) =>
  ({ req }: { req: { user: { roles?: string[] } | null } }) =>
    Boolean(req.user?.roles?.some((role) => roles.includes(role)))
const isAdmin = hasRole('admin')
const isEditor = hasRole('admin', 'editor')

export default buildConfig({
  // ...collections including `users`, `tags` and `posts`
  plugins: [
    messagingPlugin({
      mail: {
        bulk: resendBulk({ apiKey: process.env.BULK_EMAIL_RESEND_API_KEY! }),
        sender: {
          address: 'news@example.com',
          name: 'Example Organization',
        },
      },
    }),
    subscriptionPlugin({
      access: {
        manageIssueRecords: isAdmin,
        manageSubscribers: isEditor,
        removeSuppressions: isAdmin,
        readIssues: isEditor,
        resendIssues: isEditor,
      },
      collections: ['posts'],
      replyTo: 'office@example.com',
      webhook: { secret: process.env.RESEND_WEBHOOK_SECRET },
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

Issues are sent by Payload jobs, so your app must run its job queue. See
[Run the job queue](https://pravahaone.github.io/payload-plugins/docs/subscription#run-the-job-queue).
Your app also builds the confirm, unsubscribe and preferences pages, listed
in [Add the pages](https://pravahaone.github.io/payload-plugins/docs/subscription#add-the-pages).

## Options

`access` is required. Every other option is optional. The plugin reads
nothing from the environment.

| Option                                                                                                   | Type                                                           | Default                  | Description                                                                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `access.readIssues`, `.resendIssues`, `.manageIssueRecords`, `.manageSubscribers`, `.removeSuppressions` | `({ req }) => boolean`                                         | required                 | Who does the staff work. Each one is described in [Basic usage](https://pravahaone.github.io/payload-plugins/docs/subscription#basic-usage). A member can always manage their own subscriptions.                                                                 |
| `collections`                                                                                            | `SubscriptionCollection[]`                                     | `[]`                     | The collections whose documents are emailed when first published: a slug, or `{ slug, toIssue, tagsField, readersOnly }` for another shape. See [Choose what is emailed](https://pravahaone.github.io/payload-plugins/docs/subscription#choose-what-is-emailed). |
| `slugMap.tags`                                                                                           | `string`                                                       | `tags`                   | The tags collection people subscribe to.                                                                                                                                                                                                                         |
| `slugMap.users`                                                                                          | `string`                                                       | `users`                  | Your auth collection, which a subscriber can be linked to.                                                                                                                                                                                                       |
| `webhook.secret`                                                                                         | `string`                                                       | none                     | The signing secret of the Resend webhook. Without it, the webhook answers 500, so Resend keeps retrying until you set it.                                                                                                                                        |
| `replyTo`                                                                                                | `string`                                                       | none                     | Where replies to an issue go. Without it, the sender's address.                                                                                                                                                                                                  |
| `postalAddress`                                                                                          | `(payload, req?) => Promise<{ name?, addressLines? } \| null>` | none                     | Your organization's name and postal address, printed in every issue's footer, as anti-spam laws require. Without it, issues carry none and the plugin warns. The location plugin's `getOrganizationIdentity` has this shape.                                     |
| `currentNoticeVersion`                                                                                   | `(payload) => Promise<string \| null>`                         | none                     | The version of the privacy notice a person was shown, stored with each subscription they ask for. The content plugin's `getPrivacyVersion` returns it.                                                                                                           |
| `cancelWindowMinutes`                                                                                    | `number`                                                       | `15`                     | Minutes an issue waits before it is sent, during which staff can cancel it. `0` sends at the next job run.                                                                                                                                                       |
| `digest`                                                                                                 | `{ hour?, weekday? }`                                          | 07:00, Monday            | When digests are sent: the hour on your site's clock (`admin.timezones.defaultTimezone`, else UTC) and, for weekly tags, the day.                                                                                                                                |
| `blocks`                                                                                                 | `Record<string, BlockRenderer>`                                | `{}`                     | Email renderers by block slug, for the blocks a document's body can hold. A block with no renderer links to the page; with no page, the body is refused.                                                                                                         |
| `captcha.verify`                                                                                         | `(token, action) => Promise<{ ok, reason? }>`                  | none                     | Checks a captcha on a visitor's subscribe request. It gets the `x-captcha-response` header and the action `subscribe`, and refuses with `ok: false`. Without it, there is no captcha check.                                                                      |
| `requireAccount`                                                                                         | `boolean`                                                      | `false`                  | Lets only a signed-in account subscribe through the form's endpoint. A visitor's request is refused with a 401, and nothing is stored or emailed. Confirmation and unsubscribe links work without an account either way.                                         |
| `accountPath`                                                                                            | `string`                                                       | `/account/notifications` | The path of the page where a signed-in member manages their subscriptions.                                                                                                                                                                                       |
| `disabled`                                                                                               | `boolean`                                                      | `false`                  | Turns the plugin off but keeps its collections, fields and job tasks, so the schema stays the same. It mails nothing; a queued send fails, for staff to resume. Unsubscribes, bounces and erasures still take, and unconfirmed addresses are still deleted.      |

## Example

Payload's website template keeps its taxonomy in `categories`, which its
posts relate to through a field of the same name. Name both:

```ts
subscriptionPlugin({
  access,
  collections: [{ slug: 'posts', tagsField: 'categories' }],
  slugMap: { tags: 'categories' },
})
```

The plugin reads the template's post fields: `title`, `content`,
`heroImage`, `meta.description`, `slug` and `populatedAuthors`.

## With other plugins

- **Messaging** (`@pravahaone/payload-messaging`) renders and sends the
  emails. Give it a bulk mailer and a sender. Without either, no issue is
  sent.
- **Content** (`@pravahaone/payload-content`) has tags and posts. Any
  collections of the same shape work. It also gives `getPrivacyVersion`
  for `currentNoticeVersion`.
- **Profile** (`@pravahaone/payload-profile`): when an account is erased or
  memorialized, the plugin stops its mail and adds the address to the
  do-not-mail list. An erased account is also removed from every issue's
  `except` list. Without the profile plugin, this does nothing.
- **Reservation** (`@pravahaone/payload-reservation`) gives `buildEventMail` to
  email events. See
  [Email an event to subscribers](https://pravahaone.github.io/payload-plugins/docs/reservation/events#email-an-event-to-subscribers).
- Each plugin sets its own place in the order, so the order of the
  `plugins` list does not matter.
- **Access plugins.** The plugin's access rules are its collections' and
  fields' own `access`. A plugin that replaces a collection's `access`, as
  `@shefing/authorization` does, removes them without an error, and the
  subscriber list becomes readable. A plugin that adds its rules with
  `and`, as `@shefing/abac` and `@payloadcms/plugin-multi-tenant` do, keeps
  them.

## Tested on

Payload `4.0.0-beta.15`. The peer range is
`>=4.0.0-beta.15 <4.0.0-canary || >=4.0.0-rc.0 <5`.

## Limits

- Bounces and complaints are read from Resend only. The plugin tracks no
  opens or clicks.
- A document is emailed once, when first published. Later edits are not
  sent. Sending it again is a staff action with a reason.
- A failed send is not retried automatically. Staff resume it.
- A send goes only to subscribers whom the collection's read access lets
  read the document (`readersOnly`, on by default), so a restricted post
  never reaches someone who may not read it. `readersOnly: false` skips
  the check, for a collection every visitor may read.

## Documentation

- [Guide](https://pravahaone.github.io/payload-plugins/docs/subscription)
- [Guide source](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/subscription.mdx)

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

`dev/payload.config.ts` is a test app. `dev/standalone.config.ts` uses the
website template's `categories`. The `dev/` apps, the scripts and the tests
are not published.

## License

MIT. See the repository's `LICENSE.md`.
