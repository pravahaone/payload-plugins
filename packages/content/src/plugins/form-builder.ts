import { formBuilderPlugin } from '@payloadcms/plugin-form-builder'
import { HeadingFeature, lexicalEditor } from '@payloadcms/richtext-lexical'
import {
  APIError,
  type CollectionBeforeDeleteHook,
  type CollectionSlug,
  type Plugin,
} from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { anyone, canManageForms, canManageFormsField } from '../access'
import { restrictPluginAuthorshipToStaff } from '../authorship'
import { lowerTopHeading } from '../fields/lower-top-heading'
import {
  assertCanSubmitForm,
  assertAnswerList,
} from '../forms/assert-can-submit-form'
import { sendFormEmailsAfterCommit } from '../forms/form-emails'
import {
  deleteExpiredSubmissionsTask,
  formRoutingFields,
  sendRoutedSubmissionEmails,
  setSubmissionLocale,
  submissionLocaleField,
  submissionSenderField,
} from '../forms/routing'
import { selectWithAnswers, suggestPagesField } from '../forms/select-answers'
import { getContentOptions } from '../options'
import type { ContentSlugMap } from '../slugs'

// The form builder takes `req.user.collection === admin.user` as staff,
// which is every signed-in user where members and staff share a collection,
// and Payload lets any signed-in user do what it does not name. So every
// operation's access is set here.

/**
 * Refuses to delete a form that has submissions, saying how many, where
 * the database would refuse with an error of its own.
 */
const assertNoSubmissions =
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
 * Returns the form builder as the plugin configures it, its collections
 * under `slugs`. With `disabled`, the same collections send no email; the
 * submission checks stay, since anyone may still create a submission.
 */
const formBuilderFor = (slugs: ContentSlugMap, disabled: boolean): Plugin =>
  formBuilderPlugin({
    beforeEmail: disabled ? () => [] : sendFormEmailsAfterCommit,
    fields: {
      payment: false,
      select: selectWithAnswers(),
    },
    formOverrides: {
      slug: slugs.forms,
      access: {
        create: canManageForms,
        delete: canManageForms,
        // A form is rendered on a public page.
        read: anyone,
        update: canManageForms,
      },
      fields: ({ defaultFields }) => [
        ...defaultFields.map((field) => {
          // Who a form notifies is not the public's, nor a member's.
          if (fieldAffectsData(field) && field.name === 'emails') {
            return {
              ...field,
              access: {
                read: canManageFormsField,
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
                    enabledHeadingSizes: ['h2', 'h3', 'h4'],
                  }),
                ],
              }),
              hooks: { afterRead: [lowerTopHeading] },
            }
          }
          return field
        }),
        ...formRoutingFields,
        suggestPagesField,
      ],
      hooks: { beforeDelete: [assertNoSubmissions(slugs.formSubmissions)] },
      // Payload 4 versions every collection unless told otherwise.
      versions: false,
    },
    // Not versioned: a submission is never changed, so a version would only
    // repeat it.
    formSubmissionOverrides: {
      slug: slugs.formSubmissions,
      access: {
        // Anyone submits a form; that is what it is for.
        create: anyone,
        // What visitors sent is read and removed by whoever keeps the forms.
        delete: canManageForms,
        read: canManageForms,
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
      // Checked for every form (`assertCanSubmitForm`), its locale recorded,
      // and sent to the staff the form routes it to.
      hooks: {
        afterChange: disabled ? [] : [sendRoutedSubmissionEmails],
        beforeChange: [setSubmissionLocale],
        beforeOperation: [assertAnswerList],
        beforeValidate: [assertCanSubmitForm],
      },
      versions: false,
    },
  })

/**
 * The form builder as this plugin configures it, with the job that
 * deletes the submissions their forms keep no longer.
 */
export const formBuilder: Plugin = async (config) => {
  const { disabled, slugMap: slugs } = getContentOptions(config)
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
    collections: restrictPluginAuthorshipToStaff(installed.collections, [
      slugs.forms,
    ]),
  }
}
