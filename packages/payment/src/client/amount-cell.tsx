import type { DefaultCellComponentProps } from 'payload'

import { formatAmount } from '../lib/format-amount'

/**
 * An amount in the inbox's list as money, in the row's currency: the
 * stored value is in the currency's smallest unit, which reads as a
 * hundred times too much.
 */
export function AmountCell({ cellData, rowData }: DefaultCellComponentProps) {
  if (typeof cellData !== 'number') return null
  const currency =
    typeof rowData?.currency === 'string' && rowData.currency
      ? rowData.currency
      : 'usd'
  return <span>{formatAmount(cellData, currency)}</span>
}
