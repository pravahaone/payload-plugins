'use client'

import { useId, useState } from 'react'

import {
  Button,
  FieldDescription,
  FieldError,
  FieldLabel,
  useField,
  useTranslation,
} from '@payloadcms/ui'
import type { TextFieldClientProps } from 'payload'

import { detectImageType, formatTypeNames } from '../../data-url-bytes'
import type {
  FieldsTranslationKeys,
  FieldsTranslations,
} from '../../translations'

type DataURLInputProps = TextFieldClientProps & {
  maxBytes: number
  mimeTypes: readonly string[]
}

/**
 * A data-URL field in the admin panel: a file picker, a preview of the file and
 * a remove button. The size, and the type read from the file's own bytes rather
 * than its name, are checked here for the editor's sake; the server's checks
 * are the ones that count.
 */
export function DataURLInput({
  field,
  maxBytes,
  mimeTypes,
  path,
  readOnly,
}: DataURLInputProps) {
  const { t } = useTranslation<FieldsTranslations, FieldsTranslationKeys>()
  const {
    disabled: formDisabled,
    errorMessage,
    setValue,
    showError,
    value,
  } = useField<null | string>({ potentiallyStalePath: path })
  const [refusal, setRefusal] = useState<null | string>(null)
  const inputID = useId()
  const disabled = readOnly || field.admin?.readOnly || formDisabled

  const choose = async (file: File | undefined) => {
    if (!file) return
    if (file.size > maxBytes) {
      setRefusal(
        t('payload-fields:dataURLTooLarge', {
          size: Math.floor(maxBytes / 1024),
        }),
      )
      return
    }
    const invalid = () => setRefusal(t('payload-fields:dataURLInvalid'))
    const type = await file
      .slice(0, 12)
      .arrayBuffer()
      .then(
        (head) => detectImageType(new Uint8Array(head)),
        () => undefined,
      )
    if (!type || !mimeTypes.includes(type)) {
      setRefusal(
        t('payload-fields:dataURLTypeRefused', {
          types: formatTypeNames(mimeTypes),
        }),
      )
      return
    }
    setRefusal(null)
    const reader = new FileReader()
    // The type the bytes say, not the one the browser guessed from the name.
    reader.onload = () =>
      typeof reader.result === 'string'
        ? setValue(
            reader.result.replace(/^data:[^,]*,/, `data:${type};base64,`),
          )
        : invalid()
    reader.onerror = invalid
    reader.readAsDataURL(file)
  }

  const failed = Boolean(refusal) || showError
  // As Payload's own fields: the error inside the wrap, its id on the input.
  const errorID = failed
    ? `field-error-${path.replace(/\./g, '__')}`
    : undefined

  return (
    <div
      className={['field-type', failed && 'error'].filter(Boolean).join(' ')}
    >
      <FieldLabel
        htmlFor={inputID}
        label={field.label}
        path={path}
        required={field.required}
      />
      <div className="field-type__wrap">
        <FieldError
          id={errorID}
          message={refusal ?? errorMessage}
          path={path}
          showError={failed}
        />
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element -- a data URL in the panel; nothing for next/image to resize
          <img
            alt={t('payload-fields:dataURLPreview')}
            src={value}
            style={{ display: 'block', marginBottom: '0.5rem', maxHeight: 160 }}
          />
        ) : null}
        <input
          accept={mimeTypes.join(',')}
          aria-describedby={errorID}
          aria-invalid={failed || undefined}
          aria-required={field.required || undefined}
          disabled={disabled}
          id={inputID}
          onChange={(event) => {
            void choose(event.target.files?.[0])
            event.target.value = ''
          }}
          title={t('payload-fields:dataURLChoose')}
          type="file"
        />
        {value && !disabled ? (
          <Button
            buttonStyle="secondary"
            onClick={() => {
              setRefusal(null)
              setValue(null)
            }}
            size="medium"
          >
            {t('general:remove')}
          </Button>
        ) : null}
      </div>
      <FieldDescription description={field.admin?.description} path={path} />
    </div>
  )
}
