import IntlMessageFormat from 'intl-messageformat'

// The attribute is what Node's own loader asks of a JSON module, so the
// built package loads without a bundler.
import en from '../../messages/en.json' with { type: 'json' }
import es from '../../messages/es.json' with { type: 'json' }

type EmailMessages = typeof en

const MESSAGES: Record<string, EmailMessages> = { en, es }

/**
 * The shell's own strings for a locale, falling back to English. Templates
 * that modules ship carry their own strings the same way; this covers only
 * what the shell prints.
 */
export const emailMessages = (locale: string): EmailMessages =>
  MESSAGES[locale] ?? en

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
