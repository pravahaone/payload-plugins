import type { BasePayload } from 'payload'

import { smsSegments } from '../sms/segments'

/** A text message as `payload.sendSMS` takes one: `to` in E.164, the gateway's sender where `from` names none. */
type TextMessage = { body: string; from?: string; to: string }

type SendSms = (message: TextMessage) => Promise<unknown>

// `payload.sendSMS` is `@elghaied/payload-plugin-sms`'s, which a site
// installs with its gateway; messaging names none of its types.
const sendSmsOf = (payload: BasePayload): SendSms | undefined => {
  const send = 'sendSMS' in payload ? payload.sendSMS : undefined
  return typeof send === 'function' ? (send as SendSms) : undefined
}

/**
 * Whether a text message has anywhere to go: the site installed the
 * SMS plugin, which it does only with a gateway (installed without one,
 * every send throws). A screen that offers the channel asks here first and
 * says the channel is not set up instead.
 */
export const smsConfigured = (payload: BasePayload): boolean =>
  sendSmsOf(payload) !== undefined

/** The wordings, digits zeroed, already warned of as more than one segment: each is said once. */
const warnedWordings = new Set<string>()

/** A text message through `payload.sendSMS`, refused where the site installed no SMS plugin; a wording billed as more than one segment is warned of once. */
export const sendSms = async (
  payload: BasePayload,
  message: TextMessage,
): Promise<void> => {
  const send = sendSmsOf(payload)
  if (!send) {
    throw new Error(
      'messaging: no SMS gateway; the app installs @elghaied/payload-plugin-sms with one.',
    )
  }
  const { encoding, length, segments } = smsSegments(message.body)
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
