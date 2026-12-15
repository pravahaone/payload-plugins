'use client'

import { useRowLabel, useTranslation, type RowLabelProps } from '@payloadcms/ui'

import type { PostalAddressRow } from '../../address-maps'
import type {
  FieldsTranslationKeys,
  FieldsTranslations,
} from '../../translations'

type AddressRow = PostalAddressRow

/**
 * The label of a collapsed address row in the admin panel: the row's number,
 * then its label, else its street, second line and locality, with its
 * country only where it is not `defaultCountry`, the field's, passed as a
 * prop.
 */
export function AddressRowLabel({
  defaultCountry,
}: RowLabelProps & { defaultCountry?: string }) {
  const { t } = useTranslation<FieldsTranslations, FieldsTranslationKeys>()
  const data = useRowLabel<AddressRow>()
  const number =
    data.rowNumber !== undefined
      ? String(data.rowNumber + 1).padStart(2, '0')
      : ''
  const detail =
    data?.data?.label ||
    [
      data?.data?.streetAddress,
      data?.data?.extendedAddress,
      data?.data?.locality,
      data?.data?.country && data.data.country !== defaultCountry
        ? data.data.country
        : null,
    ]
      .filter(Boolean)
      .join(', ')
  const label = detail
    ? t('payload-fields:addressRowWith', { detail, number })
    : t('payload-fields:addressRow', { number })

  return <div>{label}</div>
}
