import { formBuilderPlugin } from '@payloadcms/plugin-form-builder'
import { HeadingFeature, lexicalEditor } from '@payloadcms/richtext-lexical'
import {
  APIError,
  type CollectionBeforeDeleteHook,
  type CollectionSlug,
  type Plugin,
} from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { anyone, canForms, formsFieldLevel } from '../access'
import { staffOnlyAuthorshipOf } from '../authorship'
import { sendFormEmailsAfterCommit } from '../forms/form-emails'
import {
  guardSubmission,
  refuseMalformedAnswers,
} from '../forms/guard-submission'
import {
  deleteExpiredSubmissionsTask,
  formRoutingFields,
  routeSubmission,
  stampSubmissionLocale,
  submissionLocaleField,
  submissionSenderField,
} from '../forms/routing'
import { selectWithAnswers, suggestPagesField } from '../forms/select-answers'
import { contentOptions } from '../options'
import type { ContentSlugs } from '../slugs'

/**
 * The plugin decides who is staff by `req.user.collection === admin.user`.
 * Where every account holder is a `users` user, as here, so that test is
 * true of every signed-in member: left alone, any account could read every
 * form submission and the addresses a form notifies, and (for the
 * operations the plugin does not name, which Payload answers with "any
 * signed-in user") create, change and delete forms and delete submissions.
 * Every operation is named here.
 */

/**
 * A form is not deleted from under its submissions, which cannot stand
 * without it: the refusal says how many there are, where the database would
 * refuse with an error of its own.
 */
const refuseWhileSubmitted =
  (submissions: string): CollectionBeforeDeleteHook =>
  async ({ id, req }) => {
    const { totalDocs } = await req.payload.count({
      collection: submissions as CollectionSlug,
      overrideAccess: true,
      req,
      where: { form: { equals: id } },
    })
    if (totalDocs > 0) {
      // server-string: staff deleting a form in the panel, worded there by req.t
      throw new APIError(
        req.t(
          'content:formRoutes.deleteRefused' as never,
          { count: totalDocs } as never,
        ),
        409,
      )
    }
  }

/**
 * The form builder as this plugin configures it, its collections under the
 * site's slugs. With `disabled`, the same collections send no mail: the
 * guard stays, since anyone may still create a submission.
 */
const formBuilderFor = (slugs: ContentSlugs, disabled: boolean): Plugin =>
  formBuilderPlugin({
    beforeEmail: disabled ? () => [] : sendFormEmailsAfterCommit,
    fields: {
      payment: false,
      select: selectWithAnswers(),
    },
    formOverrides: {
      slug: slugs.forms,
      access: {
        create: canForms,
        delete: canForms,
        // A form is rendered on a public page.
        read: anyone,
        update: canForms,
      },
      fields: ({ defaultFields }) => [
        ...defaultFields.map((field) => {
          // Who a form notifies is not the public's, nor a member's.
          if (fieldAffectsData(field) && field.name === 'emails') {
            return {
              ...field,
              access: {
                read: formsFieldLevel,
              },
            }
          }
          if (fieldAffectsData(field) && field.name === 'confirmationMessage') {
            return {
              ...field,
              editor: lexicalEditor({
                features: ({ rootFeatures }) => [
                  ...rootFeatures,
                  HeadingFeature({
                    enabledHeadingSizes: ['h1', 'h2', 'h3', 'h4'],
                  }),
                ],
              }),
            }
          }
          return field
        }),
        ...formRoutingFields,
        suggestPagesField,
      ],
      hooks: { beforeDelete: [refuseWhileSubmitted(slugs.formSubmissions)] },
      // Payload 4 versions every collection unless told otherwise.
      versions: false,
    },
    // Payload 4: same reasoning as `formOverrides` above, and more
    // pointed here - a form SUBMISSION is an immutable record of what a
    // member typed; versioning it would just duplicate the same row
    // forever, not track meaningful edits.
    formSubmissionOverrides: {
      slug: slugs.formSubmissions,
      access: {
        // Anyone submits a form; that is what it is for.
        create: anyone,
        // What visitors sent is read and removed by whoever keeps the forms.
        delete: canForms,
        read: canForms,
        // A submission is what a visitor sent, and stays so.
        update: () => false,
      },
      // Never updated, so `updatedBy` would only repeat the sender, whom a
      // form may say not to record.
      authorship: { updatedBy: false },
      fields: ({ defaultFields }) => [
        ...defaultFields,
        submissionLocaleField,
        submissionSenderField,
      ],
      // The one thing on the site a stranger writes: guarded on the
      // collection, for every form, with no switch to forget; its language
      // recorded; and written to the staff the form routes it to, after the
      // plugin has queued the form's own emails.
      hooks: {
        afterChange: disabled ? [] : [routeSubmission],
        beforeChange: [stampSubmissionLocale],
        beforeOperation: [refuseMalformedAnswers],
        beforeValidate: [guardSubmission],
      },
      versions: false,
    },
  })

/**
 * The form builder as this plugin configures it, with the job that
 * deletes the submissions their forms keep no longer.
 */
export const formBuilder: Plugin = async (config) => {
  const { disabled, slugs } = contentOptions(config)
  const installed = await formBuilderFor(
    slugs,
    disabled,
  )({
    ...config,
    jobs: {
      ...config.jobs,
      tasks: [...(config.jobs?.tasks ?? []), deleteExpiredSubmissionsTask],
    },
  })
  return {
    ...installed,
    collections: staffOnlyAuthorshipOf(installed.collections, [slugs.forms]),
  }
}
