import type { BankProfile } from '../src'

/**
 * The dev app's bank profile, for an invented bank's checking account
 * export.
 *
 * The header has seven cells and every row eight fields (each row ends in a
 * comma), so the columns are read by position; the balance, blank on a
 * same-day row, is not read. A Zelle credit is `P2P_CREDIT` from a sender at
 * the same bank (an 11-digit reference) or `P2P_FROM_OTHER_BANK` (the other
 * bank's three letters and nine more, title-cased whatever that bank printed,
 * so matched without regard to case), described as "Zelle payment from", the
 * name and the reference, in varying case and spacing.
 */
export const EXAMPLE_BANK: BankProfile = {
  columns: {
    amount: 3,
    description: 2,
    direction: 0,
    postingDate: 1,
    type: 4,
  },
  creditValue: 'CREDIT',
  currency: 'usd',
  dateFormat: 'MM/DD/YYYY',
  headerRows: 1,
  key: 'example-bank',
  label: 'Example Bank checking',
  methods: [
    {
      method: 'zelle',
      pattern: /^zelle payment from\s+(.+?)\s+([A-Za-z0-9]{10,14})$/i,
      types: ['P2P_CREDIT', 'P2P_FROM_OTHER_BANK'],
    },
    // A row with no reference is still a payment: the name alone.
    {
      method: 'zelle',
      pattern: /^zelle payment from\s+(.+)$/i,
      types: ['P2P_CREDIT', 'P2P_FROM_OTHER_BANK'],
    },
  ],
}
