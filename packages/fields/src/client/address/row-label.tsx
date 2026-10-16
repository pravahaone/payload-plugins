'use client'

import { useRowLabel, useTranslation, type RowLabelProps } from '@payloadcms/ui'

import type { PostalAddressRow } from '../../address-maps'
import type {
  FieldsTranslationKeys,
  FieldsTranslations,
} from '../../translations'

type AddressRow = PostalAddressRow

/**
 * A collapsed address row in the panel: its label, else its street and
 * city, with its country only where it is not the site's, else its
 * number alone. `defaultCountry` is the field's, passed as a prop.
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
      data?.data?.city,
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
