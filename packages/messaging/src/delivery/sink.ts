import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import type { BasePayload } from 'payload'

import { getMessagingOptions } from '../options'

/** One message, as written to disk. */
export type SunkMail = {
  at: string
  /** The sender, when the message names one. */
  from?: string
  /**
   * The HTML part, when the message has one; the text part is always
   * present.
   */
  html?: string
  /** Where replies go, when the message says. */
  replyTo?: string
  subject: string
  text: string
  to: string
}

/**
 * Writes an outbound message to the mail sink, when the `mail.sink` option
 * names one. Silent on failure: the caller is mid-send and can do nothing
 * useful with a sink error.
 */
export const writeToMailSink = (
  payload: BasePayload,
  message: Omit<SunkMail, 'at'>,
): void => {
  const dir = getMessagingOptions(payload).mail.sink

  if (!dir) return

  try {
    mkdirSync(dir, { recursive: true })

    const record: SunkMail = { ...message, at: new Date().toISOString() }

    writeFileSync(
      join(dir, `${Date.now()}-${randomUUID().slice(0, 8)}.json`),
      JSON.stringify(record, null, 2),
      'utf8',
    )
  } catch {
    // See above.
  }
}
