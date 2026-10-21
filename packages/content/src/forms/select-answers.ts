import { fields as formBuilderFields } from '@payloadcms/plugin-form-builder'
import type { Block, CheckboxField, Field } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { tr } from '../translations/labels'

/**
 * What an option may add beside its label and value: where the answer
 * already is.
 */
const answerFields: Field[] = [
  {
    name: 'answer',
    type: 'textarea',
    localized: true,
    admin: { description: tr('content:formAnswers.answerDescription') },
  },
  {
    type: 'row',
    fields: [
      {
        name: 'answerUrl',
        type: 'text',
        admin: {
          description: tr('content:formAnswers.answerUrlDescription'),
          width: '50%',
        },
      },
      {
        name: 'answerLinkLabel',
        type: 'text',
        localized: true,
        admin: {
          description: tr('content:formAnswers.answerLinkLabelDescription'),
          width: '50%',
        },
      },
    ],
  },
]

/**
 * Builds the form builder's select with answers: each option may carry a
 * short answer and a link to the page that has it, shown as soon as the
 * option is chosen ("Buying a book: the shop takes orders and ships"). The
 * visitor may still write.
 */
export const selectWithAnswers = (): Block => {
  const select = formBuilderFields.select as Block
  return {
    ...select,
    fields: select.fields.map((field) =>
      fieldAffectsData(field) &&
      field.name === 'options' &&
      field.type === 'array'
        ? { ...field, fields: [...field.fields, ...answerFields] }
        : field,
    ),
  }
}

/**
 * Whether a form offers, under its long answers, the pages that may answer
 * what the visitor is writing (`/api/form-suggestions`). Off unless an
 * editor turns it on: a contact form wants it, a request to volunteer
 * does not.
 */
export const suggestPagesField: CheckboxField = {
  name: 'suggestPages',
  type: 'checkbox',
  defaultValue: false,
  admin: {
    description: tr('content:formAnswers.suggestPagesDescription'),
    position: 'sidebar',
  },
}
