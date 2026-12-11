# @pravahaone/payload-messaging

Delivery for a Payload 4 site's messages. Email is Payload's own: your app
sets `config.email` with one of the two adapters Payload ships and the plugin
wraps it so the sender falls back to the site's own name and address, read at
send time. A mailing to many people goes through a bulk seam the
transactional adapter does not cover, with the same guards in front. Text
messages go through `@elghaied/payload-plugin-sms`'s `payload.sendSMS`,
which your app installs beside this plugin with its gateway (below). Both
channels have a development sink. The theme-aware mail kit every message is
rendered with (the shell, the primitives, a rich-text renderer and
`renderEmail`) is the `./email` entry. It is a Payload plugin in the shape
of the first-party ones: your app installs it and passes what it
holds; the plugin reads no environment variable.

## Install

```sh
pnpm add @pravahaone/payload-messaging
```

`@pravahaone/shared` comes with it; nothing of the Pravaha platform does,
and nothing of the SMS plugin. `payload`, Payload's own
`@payloadcms/richtext-lexical`, `react` and `react-dom` are peers, your
app's own copies, Payload's in the range `peerDependencies` names. The
email adapter is your app's: it installs the one it builds (Payload's
`@payloadcms/email-resend` or `@payloadcms/email-nodemailer`) and sets
`config.email`. An app that sends texts installs the SMS plugin too.

## Text messages

Messaging sends a text with `sendSms(payload, { to, body })`, which calls
`payload.sendSMS`, the method `@elghaied/payload-plugin-sms` adds. Your app
installs that plugin with its gateway (`twilioAdapter(…)` from
`@elghaied/payload-plugin-sms/twilio`, which needs `twilio`; the
development `sinkSmsAdapter(dir)`; or its own), and leaves it out where it
has no gateway. Without it, `smsConfigured(payload)` is false and `sendSms`
refuses, so a screen that offers texts says they are off rather than
promising a code. Its log collection and widget stay off: a log would hold
every one-time code sent. List it before `content`, whose legal check asks
`smsConfigured` once at boot: a plugin listed after has not yet set
`payload.sendSMS` then.

Version 0.6.0 or later of the SMS plugin is needed: it is the first
whose peer range names Payload 4.

## Use

```ts
import { smsPlugin } from '@elghaied/payload-plugin-sms'
import { twilioAdapter } from '@elghaied/payload-plugin-sms/twilio'

import { resendAdapter } from '@payloadcms/email-resend'
import { buildConfig } from 'payload'

import { messagingPlugin, resendBulk } from '@pravahaone/payload-messaging'

export default buildConfig({
  // ...
  email: resendAdapter({ apiKey, defaultFromAddress, defaultFromName }),
  plugins: [
    messagingPlugin({
      mail: {
        bulk: resendBulk({ apiKey }),
        sender: {
          address: 'hello@example.com',
          name: 'Example Organization',
        },
      },
      site: { name: 'Example Organization' },
    }),
    smsPlugin({
      adapter: twilioAdapter({ accountSid, authToken, defaultFrom }),
      collections: { logs: false },
      widgets: false,
    }),
    // ...every plugin that sends
  ],
})
```

The plugin reads nothing from the environment. A Pravaha site builds
the adapters from its own in `src/adapters/delivery.ts`, reads the sender
and the sink inline, and hands it the site as the platform keeps it,
`mailSite(config)` from `@pravahaone/core/plugin`: the `meta` global's name
and contact address, and the look the site's theme gives mail:

```ts
import { bulkMailer, emailAdapter, smsAdapter } from '@/adapters/adapters'

export default buildConfig({
  email: emailAdapter,
  plugins: [
    ...pravaha(config, …),
    messagingPlugin({
      mail: {
        bulk: bulkMailer,
        sender: {
          address: process.env.EMAIL_FROM_ADDRESS,
          name: process.env.EMAIL_FROM_NAME,
        },
        sink: process.env.MAIL_SINK_DIR,
      },
      site: mailSite(config),
    }),
    ...(smsAdapter
      ? [
          smsPlugin({
            adapter: smsAdapter,
            collections: { logs: false },
            widgets: false,
          }),
        ]
      : []),
    …
  ],
})
```

Then, in a module:

```ts
import { renderEmail } from '@pravahaone/payload-messaging/email'
import {
  deliverEmail,
  sendSms,
  siteEmailContext,
} from '@pravahaone/payload-messaging/server'

const context = await siteEmailContext(payload, locale)
const { html, text } = await renderEmail(<Message context={context} />)
await deliverEmail(payload, { to, subject, html, text })
await sendSms(payload, { to, body })
```

A message that tells of a write, sent from a hook, passes the hook's `req`:

```ts
await deliverEmail(payload, { to, subject, html, text }, { req })
```

The plugin adds no collection. It registers two job tasks,
`messagingDeliverEmail` and `messagingDeleteFailedMail` (daily at 03:50, see
`mail.failedJobDays`), which an app's `payload-jobs` schema lists, so an app
that keeps migrations makes one when it adds the plugin.

## Mail written inside a write

A hook runs inside its write's transaction, before the commit. A message
sent from one would go out for a write that may still roll back, and the
response would wait on the provider. Given a `req` with a transaction,
`deliverEmail` instead queues the rendered message on the `mail` queue in
that transaction: it commits or rolls back with the write. It is sent by
the `mail.afterResponse` option once the response is out, and by your
app's scheduled run of the job queue otherwise, with retries either way.
A `req` without a transaction (an endpoint after its commit, a job) and no
`req` at all send at once, as do the sign-in mails. The message is rendered
when it is queued, so it says what the write did.

A Next app passes Next's `after`; the scheduled run calls Payload's
`GET /api/payload-jobs/run?allQueues=true` with the cron secret. Outside a
request (a script, a seed, a test) `after` throws, and the message waits
for the scheduled run; `deliverQueuedMail(payload)` sends the queue at
once, which is what a test does before reading the sink.

## Options

Every option is optional; the default is what an unconfigured app gets.

| Option               | Type                                                | Default                               | What it is                                                                                                                                                                                                                                                                                                                                         |
| -------------------- | --------------------------------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mail.afterResponse` | `(task: () => Promise<void>) => void`               | none                                  | Runs a task once the response to the current request is out: Next's `after`. Mail queued inside a write is sent by it; without it, the scheduled run of the job queue sends it.                                                                                                                                                                    |
| `mail.sink`          | `string`                                            | none                                  | A directory every outbound message is also written to, one JSON file each, so a test can read the link or the code it carries. The files are live credentials: development only. A Pravaha site refuses it in a production build unless `serverURL` is on localhost.                                                                               |
| `mail.sender`        | `{ name?, address? }`                               | `site.identity`'s, else the adapter's | Who a message comes from when it names nobody. Deliverability is infrastructure (an editor cannot know which domains are verified), so this wins over the site's own contact address.                                                                                                                                                              |
| `mail.bulk`          | `BulkMailer`: `{ name, batchMax, sendBatch }`       | none                                  | What sends a mailing to many people at once, where the transactional adapter sends one message per call: `resendBulk({ apiKey })`, or an app's own. None: a mailing has nowhere to go and the job that sends it says so, unless the sink is on, which then stands in.                                                                              |
| `mail.failedJobDays` | `number \| false`                                   | `30`                                  | Days a mail job that failed for good is kept, then deleted by the daily `messagingDeleteFailedMail` task. Once it has failed for good it keeps only the recipient and the subject. `false` keeps it.                                                                                                                                               |
| `messages`           | `AppMessages`: `{ email?, sms? }`                   | none                                  | Your app's own strings for mail and text messages, by locale and then by plugin: `{ email: { de: { profile: { … } } } }`. Each is in the shape of that plugin's English file (`messages/email/en.json`, `messages/sms/en.json`, and this plugin's `messages/en.json` under `messaging`). A key you leave out reads the plugin's own, else English. |
| `site.identity`      | `(payload, locale) => Promise<{ name?, address? }>` | none                                  | The site's name and contact address as your app keeps them, read at send time so an editor's rename reaches the next message: the name where `site.name` gives none, and the sender where `mail.sender` gives none.                                                                                                                                |
| `site.name`          | `string`                                            | the origin's host                     | What a message says about the site it comes from, over `site.identity`'s name. Every link is built on Payload's `serverURL`, which the plugin says is missing once at init.                                                                                                                                                                        |
| `site.theme`         | `MailTheme`, or `(now: Date) => MailTheme`          | `NEUTRAL_THEME`                       | The look mail wears: the colors as hex, serif or sans headings, the corner radius and rule width. A function is asked at each send, so a seasonal palette reaches the mail sent while it is open.                                                                                                                                                  |

The site's variables are `EMAIL_ADAPTER` (`resend` or `nodemailer`;
unset, `resend` when `RESEND_API_KEY` is set), `RESEND_API_KEY`, the
`SMTP_*` variables (`HOST`, `PORT`, `USER`, `PASS`, `SECURE`),
`EMAIL_FROM_ADDRESS`, `EMAIL_FROM_NAME`, `MAIL_SINK_DIR`, `SMS_PROVIDER`
(`none`, `sink`, `twilio`), `SMS_SINK_DIR` and the `TWILIO_*` variables
(`ACCOUNT_SID`, `AUTH_TOKEN`, `FROM` or `MESSAGING_SERVICE_SID`), read in
its `src/adapters/delivery.ts` and by the platform's boot report; the
plugin reads none. An adapter or gateway
named without what it needs is refused at boot, naming the variable;
Nodemailer in particular is never built without a host, since given none it
would open a test account on a stranger's server.

## What an app reads

From `@pravahaone/payload-messaging/server`: `deliverEmail`, `deliverQueuedMail`,
`deliverBatch`, `hasBulkTransport`, `batchMaxOf`, `siteEmailContext`,
`emailSender`, `sendSms`, `smsConfigured`, `smsSegments`,
`messagingOptions`, `formatMessage` and `withAppMessages`. From the root:
`messagingOptions(payload)` (the resolved options), `MESSAGING_PLUGIN_SLUG`
(the slug other plugins find it by), what an app passes as an option:
`resendBulk` and the `BulkMailer` it makes, the `SiteIdentity` and
`MailTheme` and `AppMessages` types and `NEUTRAL_THEME`, and `sinkSmsAdapter`, the SMS
plugin's development gateway.

## Subpaths

| Import                                 | Runs in | Holds                                                                                                                                                    |
| -------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@pravahaone/payload-messaging`        | server  | `messagingPlugin`, the options, `resendBulk`, `sinkSmsAdapter`, the `BulkMailer`, `SiteIdentity` and `MailTheme` types, `NEUTRAL_THEME`                  |
| `@pravahaone/payload-messaging/server` | server  | The send paths with their guards, the mail queue, the site context, the sender, `sendSms`, `smsConfigured`, `formatMessage`                              |
| `@pravahaone/payload-messaging/email`  | server  | The mail kit: `emailTheme`, `emailKit` (the layout, the footers and the primitives, themed), `RichText`, `renderEmail`, `emailMessages`, `formatMessage` |

## In an app that is not Pravaha

The plugin imports nothing of the platform and tells it nothing: Pravaha's
boot report and legal documents read its resolved options from core. The
sender is the
`mail.sender` option, else `site.identity`'s, else the adapter's
defaults; the site's name the `site` option's, else the origin's host;
the look `NEUTRAL_THEME`. `dev/standalone.config.ts` in the source tree is
that app, with its own adapter, sender and site and no SMS plugin; its
suite is what the shape is held to, and the packed tarball, installed into
a bare project, sends one mail through an app's adapter
(`pnpm check:install`).

The other plugins that mail (content, donation, location, payment,
profile, reservation, store, subscription) send through this one. Listed
without it, they still send, at once rather than after the write commits
and without the site's sender, and the first send says so in the log.

## Documentation

The guide to this plugin is [apps/docs/content/docs/messaging.mdx](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/messaging.mdx).

## Tested on

The Payload beta the repository builds and tests against, the lowest
the range in `peerDependencies` accepts.

## Development

The package is built with `swc` for JavaScript and `tsc` for declarations
into `dist/`, which is what the tarball carries with `messages/`; in the
workspace every subpath resolves to `src/`. `pnpm build`, `pnpm check`,
`pnpm test:unit` (the kit's rendering, the bulk seam, the options, the
Nodemailer adapter against an SMTP server the suite runs),
`pnpm test:int` (needs Postgres; see `vitest.int.config.ts`). `pnpm dev`
starts the `react-email` preview server over `emails/`. The `dev/` Payload
apps and the suites are not published.

## License

MIT; see the repository's `LICENSE`.
