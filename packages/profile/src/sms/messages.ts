import { formatMessage } from '@pravahaone/payload-messaging/server'

// The attribute is what Node's own loader asks of a JSON module, so the
// built package loads without a bundler.
import en from '../../messages/sms/en.json' with { type: 'json' }
import es from '../../messages/sms/es.json' with { type: 'json' }

type ProfileSmsMessages = typeof en
export type SmsKind = keyof ProfileSmsMessages

const MESSAGES: Record<string, ProfileSmsMessages> = {
  en,
  es,
}

/** A text message's body in the recipient's locale, English when unknown. */
export const smsBody = (
  locale: string,
  kind: SmsKind,
  values: { code: string },
): string => formatMessage(locale, (MESSAGES[locale] ?? en)[kind], values)
