'use client'

import { useId } from 'react'

import {
  DatePicker,
  FieldDescription,
  FieldError,
  FieldLabel,
  mergeFieldStyles,
  useField,
  withCondition,
} from '@payloadcms/ui'
import type { DateFieldClientProps } from 'payload'

/**
 * Renders a calendar day, stored as noon in UTC, as that day in every time
 * zone. Payload's own field shows it on the browser's clock, on which that
 * noon is the next day from UTC+12 on, as in New Zealand.
 */
function DayFieldComponent({
  field,
  path: givenPath,
  readOnly,
}: DateFieldClientProps) {
  const { disabled, path, setValue, showError, value } = useField<
    null | string
  >({ potentiallyStalePath: givenPath })
  const id = useId()
  return (
    <div
      className={['field-type', showError && 'error'].filter(Boolean).join(' ')}
      style={mergeFieldStyles(field)}
    >
      <FieldLabel
        htmlFor={id}
        label={field.label}
        path={path}
        required={field.required}
      />
      <div
        className="field-type__wrap"
        id={`field-${path.replaceAll('.', '__')}`}
      >
        <FieldError path={path} showError={showError} />
        <DatePicker
          displayFormat="MMM d, yyyy"
          onChange={(date) => setValue(date?.toISOString() ?? null)}
          overrides={{ id }}
          pickerAppearance="dayOnly"
          readOnly={readOnly || field.admin?.readOnly || disabled}
          // With no zone written, a time is on the browser's clock.
          value={value ? `${value.slice(0, 10)}T12:00:00` : undefined}
        />
      </div>
      <FieldDescription description={field.admin?.description} path={path} />
    </div>
  )
}

export const DayField = withCondition(DayFieldComponent)
