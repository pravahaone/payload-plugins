import type { Field } from 'payload'
import { fieldHasSubFields } from 'payload/shared'

/**
 * Returns the fields with every `ui` field hidden, at any depth, as a
 * disabled plugin adds them. Copies what it changes, since the plugin's
 * field configs are shared and Payload's sanitizing writes to them.
 */
export const disableUiFields = (fields: Field[]): Field[] =>
  fields.map((field): Field => {
    if (field.type === 'ui') {
      return { ...field, admin: { ...field.admin, disabled: true } }
    }
    return fieldHasSubFields(field)
      ? ({ ...field, fields: disableUiFields(field.fields) } as Field)
      : field
  })
