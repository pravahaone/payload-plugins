import {
  formatMessage,
  mergeAppMessages,
  type AppMessages,
} from '@pravahaone/payload-messaging/server'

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

/**
 * Returns a text message's body in the recipient's locale, under the app's own
 * wording, English when unknown. `minutes` is how long the code of
 * `verifyPhone` stays valid.
 */
export const buildSmsBody = (
  locale: string,
  kind: SmsKind,
  values: { code: string; minutes?: number },
  app?: AppMessages,
): string =>
  formatMessage(
    locale,
    mergeAppMessages(MESSAGES, locale, app?.sms?.[locale]?.profile)[kind],
    values,
  )
