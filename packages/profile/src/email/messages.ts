import bn from '../../messages/email/bn.json' with { type: 'json' }
import en from '../../messages/email/en.json' with { type: 'json' }
import es from '../../messages/email/es.json' with { type: 'json' }
import fr from '../../messages/email/fr.json' with { type: 'json' }
import hi from '../../messages/email/hi.json' with { type: 'json' }
import ta from '../../messages/email/ta.json' with { type: 'json' }
import te from '../../messages/email/te.json' with { type: 'json' }

export type ProfileEmailMessages = typeof en

const MESSAGES: Record<string, ProfileEmailMessages> = {
  bn,
  en,
  es,
  fr,
  hi,
  ta,
  te,
}

/**
 * The strings the module's messages are written in, by locale, falling back
 * to English. Kept apart from the UI strings in `../messages.ts`: those are
 * merged into the browser's next-intl bundle on every request, and mail copy
 * has no business there.
 */
export const profileEmailMessages = (locale: string): ProfileEmailMessages =>
  MESSAGES[locale] ?? en
