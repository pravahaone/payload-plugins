import { createElement, Fragment, type ReactNode } from 'react'

import { formatMessage } from '@pravahaone/payload-messaging/email'
import {
  mergeAppMessages,
  type AppMessages,
} from '@pravahaone/payload-messaging/server'

import en from '../../messages/email/en.json' with { type: 'json' }
import es from '../../messages/email/es.json' with { type: 'json' }

export type DonationEmailMessages = typeof en

const MESSAGES: Record<string, DonationEmailMessages> = {
  en,
  es,
}

/**
 * Returns the strings the plugin's mail to a donor is written in, for a
 * locale, under the app's own (the messaging plugin's `messages` option),
 * else English. Kept apart from the UI strings in `../messages.ts`, which
 * the browser bundle carries.
 */
export const getDonationEmailMessages = (
  locale: string,
  app?: AppMessages,
): DonationEmailMessages =>
  mergeAppMessages(MESSAGES, locale, app?.email?.[locale]?.donation)

/**
 * Returns a message with some of its values set as elements (a link, an
 * amount in bold): each of `parts` stands where its `{name}` is, so the
 * sentence is translated whole and reads whole in the text part.
 */
export const formatRichMessage = (
  locale: string,
  message: string,
  values: Record<string, string>,
  parts: Record<string, ReactNode>,
): ReactNode => {
  const names = Object.keys(parts)
  const marked = Object.fromEntries(
    names.map((name, index) => [name, `\u0000${index}\u0000`]),
  )
  return formatMessage(locale, message, { ...values, ...marked })
    .split(/\u0000(\d+)\u0000/)
    .map((piece, index) =>
      createElement(
        Fragment,
        { key: index },
        index % 2 === 1 ? parts[names[Number(piece)]!] : piece,
      ),
    )
}
