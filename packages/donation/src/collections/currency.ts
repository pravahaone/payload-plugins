import type { Option } from 'payload'

import { tr } from '../translations/labels'

/** The currencies a donation is kept in, for a donation and a recurring one alike. */
export const currencyOptions = (): Option[] => [
  { label: tr('donation:currencies.usd'), value: 'usd' },
  { label: tr('donation:currencies.eur'), value: 'eur' },
  { label: tr('donation:currencies.gbp'), value: 'gbp' },
  { label: tr('donation:currencies.cad'), value: 'cad' },
]
