import {
  createCreatedByField,
  type CollectionAfterChangeHook,
  type CollectionBeforeChangeHook,
  type CollectionSlug,
  type Field,
  type FieldHook,
  type PayloadRequest,
  type TaskConfig,
} from 'payload'

import { getId } from '@pravahaone/shared'
import { throwOnBulkErrors, isSiteLocale } from '@pravahaone/shared/payload'

import { canManageFormsField } from '../access'
import { sendSubmissionNotice } from '../email/submission-notice'
import { getContentSlugMap } from '../options'
import { getSlug } from '../slugs'
import { tr } from '../translations/labels'
import type { Submission } from '../types'

/** A form's field as the form builder stores it, as far as routing reads it. */
type FormField = { blockType?: string; label?: null | string; name?: string }

/** One route as stored: a condition on an answer, and where it goes. */
type Route = {
  equals?: null | string
  field?: null | string
  to?: {
    email?: null | string
    /** Added by a plugin whose places have an email address of their own. */
    location?: { email?: null | string } | null | number | string
  }[]
}

type StoredForm = {
  fields?: FormField[] | null
  id: number | string
  routes?: null | Route[]
  title?: string
}

type Answer = { field: string; value: unknown }

/**
 * What a form carries for its submissions beyond the form builder's fields:
 * the routes that write to staff by what the visitor chose, and how long a
 * submission is kept. Both are staff's to read, like `emails`. Whether the
 * sender is recorded is anyone's to read, since the page tells a signed-in
 * member.
 */
export const formRoutingFields: Field[] = [
  {
    name: 'routes',
    type: 'array',
    access: { read: canManageFormsField },
    admin: {
      description: tr('content:formRoutes.routesDescription'),
    },
    fields: [
      {
        type: 'row',
        fields: [
          {
            name: 'field',
            type: 'text',
            admin: {
              description: tr('content:formRoutes.fieldDescription'),
            },
          },
          {
            name: 'equals',
            type: 'text',
            admin: {
              description: tr('content:formRoutes.equalsDescription'),
            },
          },
        ],
      },
      {
        name: 'to',
        type: 'array',
        minRows: 1,
        admin: { description: tr('content:formRoutes.toDescription') },
        fields: [{ name: 'email', type: 'email' }],
      },
    ],
  },
  {
    name: 'doNotRecordSender',
    type: 'checkbox',
    defaultValue: false,
    label: tr('content:formRoutes.doNotRecordSender'),
    admin: {
      description: tr('content:formRoutes.doNotRecordSenderDescription'),
      position: 'sidebar',
    },
  },
  {
    name: 'keepFor',
    type: 'select',
    // Not `required`: a form written without it (a seed, another plugin's)
    // keeps its submissions the default 180 days, as the job reads it.
    defaultValue: '180',
    access: { read: canManageFormsField },
    admin: {
      description: tr('content:formRoutes.keepForDescription'),
      position: 'sidebar',
    },
    options: [
      { label: tr('content:formRoutes.keepFor30'), value: '30' },
      { label: tr('content:formRoutes.keepFor90'), value: '90' },
      { label: tr('content:formRoutes.keepFor180'), value: '180' },
      { label: tr('content:formRoutes.keepFor365'), value: '365' },
      { label: tr('content:formRoutes.keepFor730'), value: '730' },
      { label: tr('content:formRoutes.keepForForever'), value: 'forever' },
    ],
  },
]

/**
 * Clears the sender's account where the submission's form says not to
 * record who sent it.
 */
const setSender: FieldHook = async ({ data, operation, req, value }) => {
  if (operation !== 'create' || !value || !data?.form) return value
  const form = (await req.payload.findByID({
    collection: getSlug(getContentSlugMap(req.payload), 'forms'),
    depth: 0,
    id: getId(data.form),
    overrideAccess: true,
    req,
    select: { doNotRecordSender: true },
  })) as { doNotRecordSender?: boolean | null }
  return form.doNotRecordSender ? null : value
}

/**
 * Who sent a submission: Payload's authorship stamp, the signed-in member's
 * account, shown to staff, kept out where the form says so, and counted
 * among the person's records for their data export, a merge and erasure.
 */
export const submissionSenderField: Field = createCreatedByField({
  overrides: {
    custom: { includeInRecordsRegistry: true },
    hooks: { beforeChange: [setSender] },
    label: tr('content:formRoutes.signedInAs'),
    admin: {
      description: tr('content:formRoutes.signedInAsDescription'),
      hidden: false,
      position: 'sidebar',
      readOnly: true,
    },
  },
})

/** The language a submission was sent in, stamped from the request. */
export const submissionLocaleField: Field = {
  name: 'locale',
  type: 'text',
  access: { create: () => false, update: () => false },
  admin: {
    description: tr('content:formRoutes.localeDescription'),
    readOnly: true,
  },
}

/**
 * Sets a submission's locale to the request's (the form block posts with
 * `?locale=`), which is also the locale the form's acknowledgment is read
 * in. Field access keeps a request from writing it; this hook runs after.
 */
export const setSubmissionLocale: CollectionBeforeChangeHook<Submission> = ({
  data,
  operation,
  req,
}) => {
  if (operation !== 'create' || !data) return data
  return {
    ...data,
    locale: isSiteLocale(req.payload, req.locale) ? req.locale : null,
  }
}

/** Returns an answer as text: a string as given, anything else as JSON. */
const getAnswerText = (value: unknown): string | undefined =>
  value === undefined || value === null
    ? undefined
    : typeof value === 'string'
      ? value
      : JSON.stringify(value)

const findAnswer = (answers: Answer[], field: string): string | undefined =>
  getAnswerText(answers.find((answer) => answer.field === field)?.value)

/** Returns the address of the account a submission records as its sender. */
const getSenderAddress = async (
  req: PayloadRequest,
  sender: unknown,
): Promise<string | undefined> => {
  const { relationTo, value } = (sender ?? {}) as Record<string, unknown>
  const id = getId(value)
  if (typeof relationTo !== 'string' || id === undefined) return undefined
  const account = (await req.payload.findByID({
    collection: relationTo as CollectionSlug,
    depth: 0,
    disableErrors: true,
    id,
    overrideAccess: true,
    req,
    select: { email: true } as never,
  })) as { email?: unknown } | null
  return typeof account?.email === 'string' ? account.email : undefined
}

/**
 * Returns the addresses a route writes to: its own, and its place's where
 * a plugin added one.
 */
const getAddresses = (route: Route): string[] =>
  (route.to ?? []).flatMap((row) => {
    const place =
      row.location && typeof row.location === 'object'
        ? row.location.email
        : null
    return [row.email, place].filter(
      (address): address is string => typeof address === 'string' && !!address,
    )
  })

/**
 * Sends a submission to staff by what the visitor chose (a form's
 * `routes`): every route whose field's answer equals its value, or that
 * names no field, adds its addresses, each written to once, with every
 * answer and replies going to the visitor's address where the form asks for
 * one, else to a signed-in sender's account where the form records it. Runs after the form builder has handled the form's `emails`. The
 * notices are queued with the submission and sent once it is committed; a
 * failed send is logged and never fails the submission.
 */
export const sendRoutedSubmissionEmails: CollectionAfterChangeHook<
  Submission
> = async ({ doc, operation, req }) => {
  if (operation !== 'create') return doc
  try {
    const formId = getId(doc.form)
    const form = (await req.payload.findByID({
      collection: getSlug(getContentSlugMap(req.payload), 'forms'),
      id: formId,
      depth: 2,
      overrideAccess: true,
      req,
    })) as unknown as StoredForm
    const answers = (doc.submissionData ?? []) as Answer[]
    const recipients = new Set<string>()
    for (const route of form.routes ?? []) {
      const field = route.field?.trim()
      if (field && findAnswer(answers, field) !== (route.equals ?? '').trim())
        continue
      for (const address of getAddresses(route)) recipients.add(address)
    }
    if (recipients.size === 0) return doc

    const fields = form.fields ?? []
    const emailField = fields.find((field) => field.blockType === 'email')
    await sendSubmissionNotice({
      answers: answers.map((answer) => ({
        label:
          fields.find((field) => field.name === answer.field)?.label ||
          answer.field,
        value: getAnswerText(answer.value) ?? '',
      })),
      formTitle: form.title ?? '',
      locale: doc.locale ?? null,
      payload: req.payload,
      recipients: [...recipients],
      // The address the form asks for, which a sender may leave empty; where
      // it asks for none, the account it records as sending.
      replyTo: emailField?.name
        ? findAnswer(answers, emailField.name) || undefined
        : await getSenderAddress(
            req,
            (doc as { createdBy?: unknown }).createdBy,
          ),
      req,
      submissionId: doc.id,
    })
  } catch (error) {
    req.payload.logger.error({
      err: error,
      msg: 'forms: failed to write to staff about a submission',
      submissionId: String(doc.id),
    })
  }
  return doc
}

/** The job that deletes the submissions their forms keep no longer. */
const DELETE_EXPIRED_SUBMISSIONS_TASK = 'contentDeleteExpiredSubmissions'

/**
 * The daily job that deletes every submission older than its form keeps
 * them (`keepFor`, 180 days unless the form says otherwise; `forever`
 * keeps them), in one query per form.
 */
export const deleteExpiredSubmissionsTask: TaskConfig<{
  input: Record<string, never>
  output: { deleted: number }
}> = {
  slug: DELETE_EXPIRED_SUBMISSIONS_TASK,
  inputSchema: [],
  outputSchema: [{ name: 'deleted', type: 'number' }],
  retries: 0,
  schedule: [{ cron: '0 30 3 * * *', queue: 'default' }],
  // Runs while the plugin is disabled too: the submissions stay stored, and
  // what a form keeps is still due to go.
  handler: async ({ req }) => ({
    output: { deleted: await deleteExpiredSubmissions(req) },
  }),
}

/**
 * Deletes the submissions their forms keep no longer, as of `now`, and
 * returns how many it deleted. The job's body; an app may call it too.
 */
export const deleteExpiredSubmissions = async (
  req: PayloadRequest,
  now: Date = new Date(),
): Promise<number> => {
  const slugs = getContentSlugMap(req.payload)
  const forms = await req.payload.find({
    collection: getSlug(slugs, 'forms'),
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: { keepFor: true },
  })
  let deleted = 0
  for (const form of forms.docs as {
    id: number | string
    keepFor?: string
  }[]) {
    const keepFor = form.keepFor ?? '180'
    if (keepFor === 'forever') continue
    const before = new Date(now.getTime() - Number(keepFor) * 86_400_000)
    const result = throwOnBulkErrors(
      await req.payload.delete({
        collection: getSlug(slugs, 'formSubmissions'),
        overrideAccess: true,
        req,
        where: {
          and: [
            { form: { equals: form.id } },
            { createdAt: { less_than: before.toISOString() } },
          ],
        },
      }),
    )
    deleted += result.docs.length
  }
  return deleted
}
