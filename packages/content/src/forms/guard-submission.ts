import type { CollectionBeforeValidateHook } from 'payload'

import { idOf } from '@pravahaone/shared'
import { refuse } from '@pravahaone/shared/payload'

import { contentOptions, contentSlugsOf } from '../options'
import { slugOf } from '../slugs'
import type { Submission } from '../types'

/** The `action` the form block's challenge is rendered with. */
const FORM_CAPTCHA_ACTION = 'form'

/**
 * A field no person sees or fills. A program that fills every input fills
 * this one, and says so.
 */
export const FORM_HONEYPOT = 'website'

/** How many times one form may be sent inside the window, by anyone. */
const WINDOW_MINUTES = 10
const MOST_IN_WINDOW = 30

/**
 * A form submission is the one thing on the site a stranger writes: it
 * stores a row and sends mail, to the visitor and to staff, for anyone who
 * can post to `/api/form-submissions`. So every submission over the web is
 * guarded here, on the collection and not in the page, where a program
 * posting to the API would walk past it; and with no switch on a form,
 * because a switch is a thing to forget and every public form is a target.
 *
 * - The honeypot: a filled one is refused with the sentence any failure
 *   gets.
 * - The challenge, for a visitor who is not signed in. An account holder
 *   has a verified address and is not asked. Without the site's check
 *   (`captcha.verify`) nothing is enforced, as in every plugin.
 * - A ceiling on how often one form is sent in a short while, counted from
 *   the submissions themselves: no address is stored to count by. A
 *   challenge does not stop a patient person, and a flood of mail gets a
 *   sending domain blocklisted, which outlasts the flood.
 *
 * The Local API (a seed, a test, a module's own code) is not guarded.
 */
export const guardSubmission: CollectionBeforeValidateHook<
  Submission
> = async ({ data, operation, req }) => {
  if (operation !== 'create' || req.payloadAPI === 'local') return data

  const body = (req.data ?? {}) as Record<string, unknown>
  const honeypot = body[FORM_HONEYPOT]
  if (typeof honeypot === 'string' && honeypot.trim() !== '') {
    req.payload.logger.warn({ msg: 'Form submission refused: honeypot filled' })
    throw refuse(
      400,
      'content.form.refusals.notSent',
      'The form could not be sent.',
    )
  }

  if (!req.user) {
    const captcha: { ok: boolean; reason?: string } = (await contentOptions(
      req.payload,
    ).captcha.verify?.(
      req.headers.get('x-captcha-response'),
      FORM_CAPTCHA_ACTION,
    )) ?? { ok: true }
    if (!captcha.ok) {
      req.payload.logger.warn({
        msg: 'Form submission refused by captcha',
        reason: captcha.reason,
      })
      throw refuse(
        403,
        'content.form.refusals.captcha',
        'Verification failed. Please complete the challenge and try again.',
      )
    }
  }

  const form = idOf(data?.form)
  if (form !== undefined) {
    const since = new Date(Date.now() - WINDOW_MINUTES * 60_000).toISOString()
    const recent = await req.payload.count({
      collection: slugOf(contentSlugsOf(req.payload), 'formSubmissions'),
      overrideAccess: true,
      req,
      where: {
        and: [
          { form: { equals: form } },
          { createdAt: { greater_than: since } },
        ],
      },
    })
    if (recent.totalDocs >= MOST_IN_WINDOW) {
      req.payload.logger.warn({
        form,
        msg: 'Form submission refused: too many in a short while',
      })
      throw refuse(
        429,
        'content.form.refusals.tooMany',
        'This form has been sent many times in the last few minutes. Please try again shortly.',
      )
    }
  }

  return data
}
