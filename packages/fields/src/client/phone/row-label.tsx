'use client'

import { useRowLabel, useTranslation, type RowLabelProps } from '@payloadcms/ui'

import type {
  FieldsTranslationKeys,
  FieldsTranslations,
} from '../../translations'

// Only what the component reads; every collection generates its own row type.
type PhoneRow = {
  label?: string | null
  number?: string | null
}

/**
 * The label of a collapsed phone row in the admin panel: the row's number,
 * then its label, else its phone number.
 */
export function PhoneRowLabel(_props: RowLabelProps) {
  const { t } = useTranslation<FieldsTranslations, FieldsTranslationKeys>()
  const data = useRowLabel<PhoneRow>()

  const number =
    data.rowNumber !== undefined
      ? String(data.rowNumber + 1).padStart(2, '0')
      : ''
  const detail = data?.data?.label || data?.data?.number
  const label = detail
    ? t('payload-fields:phoneRowWith', { detail, number })
    : t('payload-fields:phoneRow', { number })

  return <div>{label}</div>
}
