'use client'

import {
  FieldLabel,
  SelectInput,
  useField,
  useFormFields,
  useTranslation,
} from '@payloadcms/ui'
import type { TextFieldClientProps } from 'payload'

import type { RegistrySelectProps, SelectLabel } from '../blocks/listing/select'

/**
 * A select over a text field, fed by a registry rather than an enum: the
 * listing block's collection, view and variant. The options come as client
 * props, one list per value of the sibling fields it follows, so the views
 * offered change with the collection and the variants with the view. A
 * stored value the list no longer offers is shown as it is and refused on
 * save by the field's validation.
 */
export function RegistrySelect({
  dependsOn = [],
  field,
  options,
  path,
  readOnly,
}: RegistrySelectProps & TextFieldClientProps) {
  const { errorMessage, setValue, showError, value } = useField<string>({
    path,
  })
  const { t } = useTranslation()
  const parent = path.split('.').slice(0, -1)
  const key = useFormFields(([fields]) =>
    dependsOn
      .map((name) => {
        const sibling = fields[[...parent, name].join('.')]?.value
        return typeof sibling === 'string' ? sibling : ''
      })
      .join(':'),
  )
  const label = (text: SelectLabel) =>
    typeof text === 'string' ? text : t(text.key as never)
  const offered = (options[key] ?? options[''] ?? []).map((option) => ({
    label: label(option.label),
    value: option.value,
  }))
  const current =
    value && !offered.some((option) => option.value === value)
      ? [...offered, { label: value, value }]
      : offered

  return (
    <div className="field-type">
      <FieldLabel label={field.label} path={path} required={field.required} />
      <SelectInput
        Error={
          showError ? (
            <span className="field-error">{errorMessage}</span>
          ) : undefined
        }
        isClearable={!field.required}
        name={field.name}
        onChange={(selected) => {
          const option = Array.isArray(selected) ? selected[0] : selected
          setValue(
            option && typeof option === 'object' && 'value' in option
              ? option.value
              : null,
          )
        }}
        options={current}
        path={path}
        // What the field's access or its config says may not be changed.
        readOnly={readOnly || field.admin?.readOnly}
        showError={showError}
        value={value ?? undefined}
      />
    </div>
  )
}
