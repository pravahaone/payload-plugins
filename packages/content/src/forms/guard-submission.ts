import type {
  CollectionBeforeOperationHook,
  CollectionBeforeValidateHook,
  PayloadRequest,
  Where,
} from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { idOf } from '@pravahaone/shared'
import { lockRow, refuse } from '@pravahaone/shared/payload'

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

/** The longest answer kept, in characters: a long message, and no more. */
const LONGEST_ANSWER = 10_000

/** A field of a form as the form builder stores it. */
type FormField = {
  blockType?: string
  name?: string
  required?: boolean | null
}

/** Returns an answer as text: a string as given, anything else as JSON. */
const textOf = (value: unknown): string =>
  typeof value === 'string' ? value : (JSON.stringify(value) ?? '')

/** Returns whether an answer fills its field: a ticked box, or any words. */
const fills = (field: FormField, value: unknown): boolean =>
  field.blockType === 'checkbox'
    ? value === true || value === 'true' || value === 'on'
    : value !== undefined && value !== null && textOf(value).trim() !== ''

/**
 * Returns whether answers are as the form builder stores them: absent, or
 * a list of `{ field, value }` with each field a name.
 */
const isAnswerList = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (Array.isArray(value) &&
    value.every(
      (answer: unknown) =>
        typeof answer === 'object' &&
        answer !== null &&
        typeof (answer as { field?: unknown }).field === 'string',
    ))

/**
 * Refuses a submission over the web whose answers are not a list of
 * `{ field, value }`, with the sentence any failure gets. It runs before
 * Payload's own pass over the fields, which drops a row that is not an
 * object and lets anything that is not a list reach `guardSubmission`.
 */
export const refuseMalformedAnswers: CollectionBeforeOperationHook = (
  asked,
) => {
  // Payload's type marks one operation of its union deprecated.
  const { args, operation, req } = asked as unknown as {
    args: { data?: { submissionData?: unknown } }
    operation: string
    req: PayloadRequest
  }
  if (operation !== 'create' || req.payloadAPI === 'local') return
  if (!isAnswerList(args.data?.submissionData)) {
    throw refuse(
      400,
      'content.form.refusals.notSent',
      'The form could not be sent.',
    )
  }
}

/**
 * The window, in minutes, in which one form takes at most `MOST_IN_WINDOW`
 * submissions from one account, or from every visitor who is not signed in
 * together.
 */
const WINDOW_MINUTES = 10
const MOST_IN_WINDOW = 30

/**
 * Returns how many submissions to the form inside the window the account
 * sent, or, given none, how many no account sent.
 */
const recentSends = async (
  req: PayloadRequest,
  form: number | string,
  account: null | PayloadRequest['user'],
): Promise<number> => {
  const submissions = slugOf(contentSlugsOf(req.payload), 'formSubmissions')
  const since = new Date(Date.now() - WINDOW_MINUTES * 60_000).toISOString()
  const countWhere = async (where: Where[] = []) =>
    (
      await req.payload.count({
        collection: submissions,
        overrideAccess: true,
        req,
        where: {
          and: [
            { form: { equals: form } },
            { createdAt: { greater_than: since } },
            ...where,
          ],
        },
      })
    ).totalDocs
  if (account) {
    return countWhere([
      {
        createdBy: {
          equals: { relationTo: account.collection, value: account.id },
        },
      },
    ])
  }
  // Payload cannot ask for an empty polymorphic relationship, so the rows
  // without an account are all of them less those with one.
  const createdBy = req.payload.collections[submissions]?.config.fields.find(
    (field) => fieldAffectsData(field) && field.name === 'createdBy',
  )
  const accounts =
    createdBy?.type === 'relationship' ? [createdBy.relationTo].flat() : []
  const all = await countWhere()
  return accounts.length === 0
    ? all
    : all -
        (await countWhere([
          {
            or: accounts.map((slug) => ({
              'createdBy.relationTo': { equals: slug },
            })),
          },
        ]))
}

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
 * - The answers are checked against the form, which Payload's form
 *   builder does not do: an answer to no field of the form is dropped, a
 *   required field (a consent box included) must be filled, and an answer
 *   past `LONGEST_ANSWER` characters is refused. Answers that are not a
 *   list are refused before this, by `refuseMalformedAnswers`.
 * - A ceiling on how often one form is sent in a short while, counted from
 *   the submissions themselves: no address is stored to count by. A
 *   signed-in sender is counted by the account the submission records, so
 *   one account cannot close the form for others; visitors who are not
 *   signed in, and accounts on a form that records no sender, share one
 *   count. The form's row is locked first, so parallel posts are counted
 *   one after another. A challenge does not stop a patient person, and a
 *   flood of mail gets a sending domain blocklisted, which outlasts the
 *   flood.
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
  if (form !== undefined && data) {
    const forms = slugOf(contentSlugsOf(req.payload), 'forms')
    const { doNotRecordSender, fields } = (await req.payload.findByID({
      collection: forms,
      depth: 0,
      id: form,
      overrideAccess: true,
      req,
      select: { doNotRecordSender: true, fields: true },
    })) as { doNotRecordSender?: boolean | null; fields?: FormField[] | null }
    const byName = new Map(
      (fields ?? []).flatMap((field) =>
        field.name ? [[field.name, field] as const] : [],
      ),
    )
    const answers = (data.submissionData ?? []).filter(
      (answer, index, all) =>
        byName.has(answer.field) &&
        all.findIndex((other) => other.field === answer.field) === index,
    )
    const unfilled = [...byName.values()].some(
      (field) =>
        field.required &&
        !fills(
          field,
          answers.find((answer) => answer.field === field.name)?.value,
        ),
    )
    const tooLong = answers.some(
      (answer) => textOf(answer.value ?? '').length > LONGEST_ANSWER,
    )
    if (unfilled || tooLong) {
      throw refuse(
        400,
        'content.form.refusals.notSent',
        'The form could not be sent.',
      )
    }
    data.submissionData = answers

    // Locked only inside a transaction; without one (SQLite unless enabled,
    // MongoDB without a replica set) a burst may pass the limit slightly.
    if (await req.transactionID) {
      await lockRow(req, { collection: forms, id: form })
    }
    // The submission records the account unless the form says not to.
    const recent = await recentSends(
      req,
      form,
      doNotRecordSender ? null : req.user,
    )
    if (recent >= MOST_IN_WINDOW) {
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
