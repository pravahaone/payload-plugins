import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

type SunkSms = {
  at: string
  body: string
  to: string
}

const DEFAULT_DIR = '.sms-sink'

/**
 * The SMS plugin's `SMSAdapter` as the sink fills it, with the directory it
 * writes to.
 */
type SinkSmsAdapter = {
  defaultFrom: string
  dir: string
  name: string
  send: (message: { body: string; from: string; to: string }) => Promise<{
    body: string
    from: string
    id: string
    provider: string
    raw: unknown
    sentAt: Date
    status: 'sent'
    to: string
  }>
}

/**
 * Returns a development SMS adapter that writes each message to `dir` as one
 * JSON file and sends nothing, so that tests can read verification codes
 * back with no bypass. The app gives it to `@elghaied/payload-plugin-sms` as
 * its `adapter`. Unlike the mail sink, which sits beside a real send, it
 * replaces the gateway. The files hold live one-time codes: for development
 * only.
 *
 * The files are named `<Date.now()>-<uuid>.json`, so that comparing names as
 * strings sorts them by time.
 */
export const sinkSmsAdapter = (dir = DEFAULT_DIR): SinkSmsAdapter => ({
  defaultFrom: 'sink',
  dir,
  name: 'sink',
  send: ({ body, from, to }) => {
    mkdirSync(dir, { recursive: true })

    const record: SunkSms = { at: new Date().toISOString(), body, to }
    const id = `${Date.now()}-${randomUUID().slice(0, 8)}`

    writeFileSync(
      join(dir, `${id}.json`),
      JSON.stringify(record, null, 2),
      'utf8',
    )

    return Promise.resolve({
      body,
      from,
      id,
      provider: 'sink',
      raw: record,
      sentAt: new Date(record.at),
      status: 'sent' as const,
      to,
    })
  },
})
