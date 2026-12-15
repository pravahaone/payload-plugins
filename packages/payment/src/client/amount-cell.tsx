import type { DefaultServerCellComponentProps } from 'payload'

import { getFormattingLocale, getSiteCountry } from '@pravahaone/shared'

import { formatAmount } from '../lib/format-amount'

/**
 * The list view cell that shows an amount as money in the document's
 * currency, written in the panel's language and the app's country. The
 * stored value is in the currency's smallest unit, which would read as a
 * hundred times too much.
 */
export function AmountCell({
  cellData,
  i18n,
  payload,
  rowData,
}: DefaultServerCellComponentProps) {
  if (typeof cellData !== 'number') return null
  const currency =
    typeof rowData?.currency === 'string' && rowData.currency
      ? rowData.currency
      : 'usd'
  return (
    <span>
      {formatAmount(
        cellData,
        currency,
        getFormattingLocale(i18n.language, getSiteCountry(payload)),
      )}
    </span>
  )
}
