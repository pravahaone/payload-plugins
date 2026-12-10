import en from '../../messages/email/en.json' with { type: 'json' }
import es from '../../messages/email/es.json' with { type: 'json' }

export type NewsletterEmailMessages = typeof en

const MESSAGES: Record<string, NewsletterEmailMessages> = {
  en,
  es,
}

/**
 * The strings the module's transactional messages are written in, by
 * locale, falling back to English. Kept apart from the UI strings in
 * `../messages.ts`, which are merged into the browser's next-intl bundle.
 */
export const newsletterEmailMessages = (
  locale: string,
): NewsletterEmailMessages => MESSAGES[locale] ?? en
