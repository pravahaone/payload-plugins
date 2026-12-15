import IntlMessageFormat from 'intl-messageformat'

import { deepMergeWithSourceArrays } from 'payload/shared'

import { getForLocale } from '@pravahaone/shared'

// The attribute is what Node's own loader asks of a JSON module, so the
// built package loads without a bundler.
import en from '../../messages/en.json' with { type: 'json' }
import es from '../../messages/es.json' with { type: 'json' }
import type { AppMessages } from '../options'

type EmailMessages = typeof en

const MESSAGES: Record<string, EmailMessages> = { en, es }

/** Returns a plugin's strings for a locale, with the app's `own` over them. */
export const mergeAppMessages = <T extends object>(
  shipped: Readonly<Record<string, T>>,
  locale: string,
  own: object | undefined,
): T => {
  const base = getForLocale(shipped, locale)
  return own ? deepMergeWithSourceArrays<T>(base, own) : base
}

/** Returns the layout's strings for a locale, the app's merged over them. */
export const getEmailMessages = (
  locale: string,
  app?: AppMessages,
): EmailMessages =>
  mergeAppMessages(MESSAGES, locale, app?.email?.[locale]?.messaging)

/** The values a message may name; dates and numbers format for the locale. */
type MessageValues = Record<string, Date | number | string>

/**
 * Returns an ICU MessageFormat message with its values filled in, formatted
 * for the locale. It is the syntax next-intl formats pages with, so a string
 * that carries a name, a count or a date reads the same way wherever it
 * prints.
 */
export const formatMessage = (
  locale: string,
  message: string,
  values: MessageValues = {},
): string => String(new IntlMessageFormat(message, locale).format(values))
