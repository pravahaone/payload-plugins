import type { PayloadRequest } from 'payload'
import { email as checkEmail } from 'payload/shared'

import { createRefusalError } from '@pravahaone/shared/payload'

import { getReservationOptions } from '../options'
import type { HostedGuestInput } from './registration-placement'

/**
 * The captcha action a visitor's registration answers, as the page's widget
 * names it.
 */
const REGISTER_CAPTCHA_ACTION = 'register'

/**
 * Returns the `guest` of a visitor booking for themselves with no account: the
 * name and address they give, in the page's language. A signed-out request
 * writes documents and sends email, so it must pass the captcha first; without
 * the app's check (`captcha.verify`) nothing is enforced. The address is stored
 * lowercase, as a hosted guest's is, so an account that verifies it later finds
 * it.
 */
export const resolveVisitorGuest = async (
  req: PayloadRequest,
  input: unknown,
  locale: string,
): Promise<HostedGuestInput> => {
  const captcha: { ok: boolean; reason?: string } =
    (await getReservationOptions(req.payload).captcha.verify?.(
      req.headers.get('x-captcha-response'),
      REGISTER_CAPTCHA_ACTION,
    )) ?? { ok: true }
  if (!captcha.ok) {
    req.payload.logger.warn({
      msg: 'Registration refused by captcha',
      reason: captcha.reason,
    })
    throw createRefusalError(
      403,
      'reservation.refusals.captcha',
      'Verification failed. Please complete the challenge and try again.',
    )
  }
  const given = (input ?? {}) as Record<string, unknown>
  const text = (value: unknown, longest: number) =>
    typeof value === 'string' ? value.trim().slice(0, longest) : ''
  const name = text(given.name, 200)
  const address = text(given.email, 320).toLowerCase()
  const phone = text(given.phone, 50)
  if (!name || checkEmail(address, { req, required: true } as never) !== true) {
    throw createRefusalError(
      400,
      'reservation.refusals.visitorDetailsNeeded',
      'Your name and email address are needed to book.',
    )
  }
  return { email: address, locale, name, ...(phone ? { phone } : {}) }
}
