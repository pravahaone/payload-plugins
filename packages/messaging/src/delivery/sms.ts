import type { BasePayload } from 'payload'

import { countSmsSegments } from '../sms/segments'

/** A text message as `payload.sendSMS` takes one, `to` in E.164. */
type TextMessage = { body: string; from?: string; to: string }

type SendSms = (message: TextMessage) => Promise<unknown>

// `payload.sendSMS` is `@elghaied/payload-plugin-sms`'s, which an app
// installs with its gateway; this plugin names none of its types.
const getSmsSender = (payload: BasePayload): SendSms | undefined => {
  const send = 'sendSMS' in payload ? payload.sendSMS : undefined
  return typeof send === 'function' ? (send as SendSms) : undefined
}

/**
 * Returns whether the app installed the SMS plugin, which it does only with
 * a gateway, so that a text message has somewhere to go. Ask before offering
 * text messages.
 */
export const isSmsConfigured = (payload: BasePayload): boolean =>
  getSmsSender(payload) !== undefined

/** The wordings, digits as zeros, already warned of as several segments. */
const warnedWordings = new Set<string>()

/**
 * Sends a text message through `payload.sendSMS`, throwing where the app
 * installed no SMS plugin; a wording of several segments is warned of once.
 */
export const sendSms = async (
  payload: BasePayload,
  message: TextMessage,
): Promise<void> => {
  const send = getSmsSender(payload)
  if (!send) {
    throw new Error(
      'messaging: no SMS gateway; the app installs @elghaied/payload-plugin-sms with one.',
    )
  }
  const { encoding, length, segments } = countSmsSegments(message.body)
  const wording = message.body.replace(/\d/g, '0')
  if (segments > 1 && !warnedWordings.has(wording)) {
    warnedWordings.add(wording)
    payload.logger.warn({
      encoding,
      length,
      msg: `messaging: a text message is billed as ${segments} segments; shorten its wording or keep to the GSM-7 alphabet to send it as one`,
      segments,
    })
  }
  await send(message)
}
