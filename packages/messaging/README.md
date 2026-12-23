# @pravahaone/payload-messaging

A Payload plugin that sends your app's email and text messages. It wraps
the email adapter you already set in `config.email`, and gives other
plugins one way to send.

It is for Payload 4, which is in beta; the peer range starts at
`4.0.0-beta.15`.

- Messages with no sender get your site's name and address
- Mail sent from a hook waits until the write commits, then goes out with
  retries
- Mailings to many people go through a bulk sender (`resendBulk`, or your
  own)
- Addresses on reserved domains such as `example.com` are never sent to
- Text messages through `@elghaied/payload-plugin-sms`
- A development folder that every message is also written to
- React components for writing messages that look like your site

## Install

```sh
pnpm add @pravahaone/payload-messaging @payloadcms/email-resend@beta
```

`payload`, `@payloadcms/richtext-lexical`, `react` and `react-dom` are peer
dependencies. The line above adds Payload's `@payloadcms/email-resend`,
which the example below uses; `@payloadcms/email-nodemailer` works too.
Set `config.email` as usual. To send text
messages, also install `@elghaied/payload-plugin-sms` 0.6.0 or later, the
first version that supports Payload 4.

## Use

```ts
import { after } from 'next/server'

import { resendAdapter } from '@payloadcms/email-resend'
import { buildConfig } from 'payload'

import { messagingPlugin, resendBulk } from '@pravahaone/payload-messaging'

export default buildConfig({
  serverURL: 'https://example.com',
  email: resendAdapter({ apiKey, defaultFromAddress, defaultFromName }),
  plugins: [
    messagingPlugin({
      mail: {
        afterResponse: after,
        bulk: resendBulk({ apiKey }),
        sender: {
          address: 'hello@example.com',
          name: 'Example Organization',
        },
      },
      site: { name: 'Example Organization' },
    }),
  ],
})
```

The plugin adds no collection. It adds two job tasks,
`messagingDeliverEmail` and `messagingDeleteFailedMail`, so generate your
app's types and create a migration:

```sh
pnpm payload generate:types
pnpm payload migrate:create
```

Every link in mail is built on `serverURL`. The plugin warns at start-up
when it is not set.

### Turn it off

`messagingPlugin({ disabled: true })` keeps the two job tasks, so your
schema and migrations do not change, and adds none of the plugin's
behavior but one: a failed job's input is still kept out of the log,
since jobs queued before it was turned off can still run. Mail that other plugins send through `deliverEmail` still goes
out, as it would without the plugin: at once through your `config.email`,
even from inside a write that is later rolled back, and without your
site's sender. A recipient on a reserved domain is still not sent to,
but copies (`cc`, `bcc`) on one are no longer removed. `mail.sink` and
`mail.bulk` still apply. Mail sent with `payload.sendEmail` directly, such
as the form builder's, is no longer written to `mail.sink` or screened.
Failed mail jobs are no longer deleted. Mail already queued is sent by your
scheduled run of the job queue. Text messages go through the SMS plugin as
before.

## Options

Every option is optional. The plugin reads nothing from the environment.

| Option               | Type                                                      | Default                               | Description                                                                                                                                                                                                                                                                                               |
| -------------------- | --------------------------------------------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mail.afterResponse` | `(task: () => Promise<void>) => void`                     | none                                  | Runs a task after the response is sent. In Next.js, pass `after` from `next/server`. Without it, mail queued inside a write waits for your scheduled run of the job queue.                                                                                                                                |
| `mail.sink`          | `string`                                                  | none                                  | A folder every outgoing message is also written to, one JSON file each, so a test can read the link or code in it. The files hold live sign-in links: development only.                                                                                                                                   |
| `mail.sender`        | `{ name?, address? }`                                     | `site.identity`'s, else the adapter's | Who a message is from when it names no sender. It comes before `site.identity`, because only you know which domains your provider has verified.                                                                                                                                                           |
| `mail.bulk`          | `BulkMailer`: `{ name, batchMax, sendBatch }`             | none                                  | What sends a mailing to many people: `resendBulk({ apiKey })`, or your own. Without it, a mailing has nowhere to go and its job says so, unless `mail.sink` is set.                                                                                                                                       |
| `mail.failedJobDays` | `number \| false`                                         | `30`                                  | Days a mail job that failed for good is kept, then deleted by the daily `messagingDeleteFailedMail` task. A failed job keeps only the recipient and the subject. `false` keeps it.                                                                                                                        |
| `messages`           | `AppMessages`: `{ email?, sms? }`                         | none                                  | Your own wording for mail and text messages, by locale and then by plugin, such as `{ email: { de: { profile: { … } } } }`. Each follows that plugin's English file. A key you leave out uses the plugin's own, else English.                                                                             |
| `site.identity`      | `(payload, locale, req?) => Promise<{ name?, address? }>` | none                                  | Your site's name and contact address, read when a message is sent, so a rename reaches the next message. Used for the name when `site.name` is not set, and for the sender when `mail.sender` is not set. Read with `req`, where the message is sent within a request, so the read joins its transaction. |
| `site.name`          | `string`                                                  | the domain of `serverURL`             | The site's name in messages. It comes before `site.identity`'s name.                                                                                                                                                                                                                                      |
| `site.theme`         | `MailTheme`, or `(now: Date) => MailTheme`                | `NEUTRAL_THEME`                       | The colors, heading font, corner radius and rule width of mail. A function is called at each send, so a seasonal look reaches the mail sent while it lasts.                                                                                                                                               |
| `disabled`           | `boolean`                                                 | `false`                               | Turns the plugin off but keeps its two job tasks, so the database schema stays the same. It then wraps no adapter, queues no mail, schedules no cleanup and gives no warning at start-up. See [Turn it off](#turn-it-off).                                                                                |

## Example

Send a message from your own code. Inside a hook, pass the hook's `req`, so
the message waits for the write to commit:

```tsx
import { renderEmail } from '@pravahaone/payload-messaging/email'
import {
  deliverEmail,
  buildSiteEmailContext,
} from '@pravahaone/payload-messaging/server'

const context = await buildSiteEmailContext(payload, locale)
const { html, text } = await renderEmail(<Message context={context} />)
await deliverEmail(payload, { to, subject, html, text }, { req })
```

`Message` is your own component, built with the components of the `./email`
entry. The [guide](https://pravahaone.github.io/payload-plugins/docs/messaging#write-a-message-with-the-kit)
shows one.

A mailing renders once for all its recipients with `renderEmailTemplate`:
your template gets a placeholder for each value that differs by recipient,
such as the address and the unsubscribe link, and the function it returns
fills in each recipient's values.

## With other plugins

- **SMS** (`@elghaied/payload-plugin-sms`) sends text messages. Add
  `smsPlugin` with its gateway, and turn its log collection and widget off:
  a log would hold every one-time code sent. Without it, `sendSms` throws.
  See [Send text messages](https://pravahaone.github.io/payload-plugins/docs/messaging#send-text-messages).
- **The other `@pravahaone` plugins** send their mail through this one.
  Without it, or with it disabled, they still send, but at once rather
  than after the write commits, and without your site's sender. The first
  send says so in the log.
- **Form builder** (`@payloadcms/plugin-form-builder`) sends with
  `payload.sendEmail`. Its messages are also written to `mail.sink`, and
  reserved addresses are left out.

## Tested on

Payload `4.0.0-beta.15`. The peer range is
`>=4.0.0-beta.15 <4.0.0-canary || >=4.0.0-rc.0 <5`.

## Limits

- The plugin sends through your adapter. It does not choose or set up a
  provider.
- `resendBulk` is the only bulk sender included. A Nodemailer app needs
  its own `BulkMailer` to send mailings.
- Mail queued inside a write goes out only through `mail.afterResponse` or
  your scheduled run of the job queue.
- Payload logs a job on each failed try. The plugin adds pino `redact`
  paths for a job's input to your `logger` options; if you pass your own
  logger instance, redact `job.input`, `job.log`, `job.taskStatus` and
  `err.args` in it yourself.
- Queued mail is sent at least once: a run stopped between the provider's
  answer and the end of its job sends the message again.
- A send waits 15 seconds for the provider's answer, then fails. A queued
  message is tried again later, so one the provider took late is sent twice.

## Documentation

- [Guide](https://pravahaone.github.io/payload-plugins/docs/messaging)
- [Guide source](https://github.com/pravahaone/payload-plugins/blob/main/apps/docs/content/docs/messaging.mdx)

## Development

`pnpm build` builds `dist/` with `swc`, and the type declarations with
`tsc`. In the workspace, every subpath resolves to `src/`.

| Command          | What it does                                                                     |
| ---------------- | -------------------------------------------------------------------------------- |
| `pnpm check`     | Checks the types                                                                 |
| `pnpm test:unit` | Runs the unit tests, including the Nodemailer adapter against a test SMTP server |
| `pnpm test:int`  | Runs the integration tests; needs PostgreSQL (see `vitest.int.config.ts`)        |
| `pnpm dev`       | Starts the `react-email` preview server over `emails/`                           |

`dev/payload.config.ts` is a test app. `dev/standalone.config.ts` runs the
plugin with its own adapter, sender and site and no SMS plugin. The `dev/`
apps and the tests are not published.

## License

MIT. See the repository's `LICENSE.md`.
