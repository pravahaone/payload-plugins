import type { Field, TaskConfig } from 'payload'
import { fieldHasSubFields } from 'payload/shared'

/**
 * Returns the fields with every `ui` field turned off, through rows,
 * groups, arrays and tabs: a disabled plugin's panels would call endpoints
 * it no longer adds.
 */
export const withoutPanels = (fields: readonly Field[]): Field[] =>
  fields.map((field): Field => {
    if (field.type === 'ui') {
      return { ...field, admin: { ...field.admin, disabled: true } }
    }
    if (field.type === 'tabs') {
      return {
        ...field,
        tabs: field.tabs.map((tab) => ({
          ...tab,
          fields: withoutPanels(tab.fields),
        })),
      }
    }
    return fieldHasSubFields(field)
      ? ({ ...field, fields: withoutPanels(field.fields) } as Field)
      : field
  })

/**
 * Returns the task unscheduled and doing nothing when run. A disabled
 * plugin keeps its tasks, since their slugs are the values of the
 * `payload-jobs` collection's `taskSlug` column.
 */
export const idleTask = <Task extends Pick<TaskConfig, 'schedule'>>(
  task: Task,
): Task => ({
  ...task,
  handler: () => ({ output: {} }),
  schedule: undefined,
})
