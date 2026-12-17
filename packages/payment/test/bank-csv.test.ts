import { describe, expect, it } from 'vitest'

import type { Payload, PayloadRequest } from 'payload'

import { EXAMPLE_BANK } from '../dev/bank'
import { importBankCsv } from '../src'
import { buildFeedTransaction } from '../src/feed/stripe-feed'
import {
  matchBankDescription,
  parseCsv,
  buildPayerIdentity,
  readBankCsv,
} from '../src/lib/bank-csv'

// The three shapes a Zelle credit takes in the example bank's export: a
// seven-cell header over eight-field rows, a blank balance on the same-day
// row, the reference in either alphabet after one space or two.
const HEADER = 'Direction,Posted,Description,Amount,Type,Balance,Slip'
const OTHER_BANK_UPPER =
  'CREDIT,09/18/2026,"ZELLE PAYMENT FROM JANE Q PUBLIC 2ZK0K9HFGHWB",150.00,P2P_FROM_OTHER_BANK, ,,'
const OTHER_BANK_MIXED =
  'CREDIT,09/15/2026,"Zelle payment from RAVI EXAMPLE  CTIabLZmZM1O",75.00,P2P_FROM_OTHER_BANK,64544.77,,'
const SAME_BANK =
  'CREDIT,09/10/2026,"Zelle payment from Maria Sample 30761847296",108.00,P2P_CREDIT,58843.92,,'

// A description that opens a quote and never closes it, and a row after it
// with no quote that could close it: the parser reaches the end of the text
// still inside that one field.
const OPEN_QUOTE =
  'CREDIT,09/12/2026,"Zelle payment from LEE EXAMPLE 30761847299,40.00,P2P_CREDIT,100.00,,'
const UNQUOTED =
  'CREDIT,09/13/2026,Zelle payment from Maria Sample 30761847300,20.00,P2P_CREDIT,120.00,,'

const csv = (...rows: string[]) => [HEADER, ...rows].join('\n')

describe('parseCsv', () => {
  it('reads quoted fields with commas, doubled quotes and line breaks', () => {
    expect(parseCsv('a,"b, ""c""",d\r\n"two\nlines",,\n\n')).toEqual([
      ['a', 'b, "c"', 'd'],
      ['two\nlines', '', ''],
    ])
  })
})

describe('a stray quote', () => {
  it('in a payer’s name keeps the lines after it', () => {
    expect(
      parseCsv(
        [
          '01/05/2026,Zelle from JOHN 5" DOE ref ABC,50.00',
          '01/06/2026,Zelle from ANA ref DEF,20.00',
          '01/07/2026,Zelle from LEE ref GHI,30.00',
        ].join('\n'),
      ),
    ).toEqual([
      ['01/05/2026', 'Zelle from JOHN 5" DOE ref ABC', '50.00'],
      ['01/06/2026', 'Zelle from ANA ref DEF', '20.00'],
      ['01/07/2026', 'Zelle from LEE ref GHI', '30.00'],
    ])
  })
})

describe('a quote that never closes', () => {
  // The import fails before it reaches the database, so no instance is needed.
  const importText = (text: string) =>
    importBankCsv({
      csv: text,
      payload: {} as Payload,
      profile: EXAMPLE_BANK,
      req: {} as PayloadRequest,
    })

  it('is refused as the sender’s fault, naming the line its row starts on', async () => {
    await expect(
      importText(csv(SAME_BANK, OPEN_QUOTE, UNQUOTED)),
    ).rejects.toMatchObject({
      message:
        'Line 3 of the export opens a quote that never closes, so nothing was imported. Close or remove that quote and import the file again.',
      status: 400,
    })
    // As `csv-parse`'s own error, for whoever reads a CSV with this package.
    expect(() => parseCsv(csv(SAME_BANK, OPEN_QUOTE, UNQUOTED))).toThrow(
      expect.objectContaining({ code: 'CSV_QUOTE_NOT_CLOSED', lines: 3 }),
    )
  })

  it('names the line as an editor counts it, whatever the line endings', async () => {
    const text = [
      `\uFEFF${HEADER}`,
      '',
      ',,,',
      `"two\nlines",x`,
      OPEN_QUOTE,
      UNQUOTED,
    ].join('\r\n')
    await expect(importText(text)).rejects.toMatchObject({
      message: expect.stringMatching(/^Line 6 of the export /),
      status: 400,
    })
    await expect(
      importText([HEADER, SAME_BANK, OPEN_QUOTE, UNQUOTED].join('\r')),
    ).rejects.toMatchObject({ message: expect.stringMatching(/^Line 3 /) })
    // Blank lines before the row are lines too.
    await expect(
      importText([HEADER, SAME_BANK, '', '', OPEN_QUOTE, UNQUOTED].join('\n')),
    ).rejects.toMatchObject({ message: expect.stringMatching(/^Line 5 /) })
    await expect(
      importText(`${OPEN_QUOTE}\r\n${UNQUOTED}`),
    ).rejects.toMatchObject({ message: expect.stringMatching(/^Line 1 /) })
  })
})

describe('a bank profile', () => {
  it('reads the three shapes of a Zelle credit by position', () => {
    const { rows, unrecognized } = readBankCsv(
      csv(OTHER_BANK_UPPER, OTHER_BANK_MIXED, SAME_BANK),
      EXAMPLE_BANK,
    )
    expect(unrecognized).toBe(0)
    expect(
      rows.map(({ amount, method, payerName, postedAt, reference }) => ({
        amount,
        method,
        payerName,
        postedAt: postedAt.slice(0, 10),
        reference,
      })),
    ).toEqual([
      {
        amount: 15000,
        method: 'zelle',
        payerName: 'JANE Q PUBLIC',
        postedAt: '2026-09-18',
        reference: '2ZK0K9HFGHWB',
      },
      {
        amount: 7500,
        method: 'zelle',
        payerName: 'RAVI EXAMPLE',
        postedAt: '2026-09-15',
        // Kept as the bank wrote it; the inbox matches it case folded.
        reference: 'CTIabLZmZM1O',
      },
      {
        amount: 10800,
        method: 'zelle',
        payerName: 'Maria Sample',
        postedAt: '2026-09-10',
        reference: '30761847296',
      },
    ])
  })

  it('reads an amount in the smallest unit of the profile’s currency', () => {
    const amounts = (currency: string, amount: string) =>
      readBankCsv(
        csv(
          `CREDIT,09/18/2026,"ZELLE PAYMENT FROM JANE Q PUBLIC 2ZK0K9HFGHWB",${amount},P2P_FROM_OTHER_BANK, ,,`,
        ),
        { ...EXAMPLE_BANK, currency },
      ).rows.map((row) => row.amount)
    expect(amounts('JPY', '2500')).toEqual([2500])
    expect(amounts('JPY', '2500.50')).toEqual([])
    expect(amounts('KWD', '1.250')).toEqual([1250])
    expect(amounts('USD', '1.250')).toEqual([])
  })

  it('keys a row by date, amount and description, never by the balance', () => {
    const sameDay = readBankCsv(csv(OTHER_BANK_UPPER), EXAMPLE_BANK).rows[0]!
    // The same row downloaded later: the balance is filled in.
    const later = readBankCsv(
      csv(OTHER_BANK_UPPER.replace(', ,,', ',61200.10,,')),
      EXAMPLE_BANK,
    ).rows[0]!
    expect(later.key).toBe(sameDay.key)
    expect(sameDay.key).toBe(
      '2026-09-18|15000|ZELLE PAYMENT FROM JANE Q PUBLIC 2ZK0K9HFGHWB',
    )
    // Spacing is collapsed in the key; case is kept.
    expect(readBankCsv(csv(OTHER_BANK_MIXED), EXAMPLE_BANK).rows[0]!.key).toBe(
      '2026-09-15|7500|Zelle payment from RAVI EXAMPLE CTIabLZmZM1O',
    )
  })

  it('never lets a parsed reference decide what is a duplicate', () => {
    // No reference: a twelve-letter surname fits the reference's pattern.
    const first =
      'CREDIT,09/01/2026,"Zelle payment from ANNA BARTHOLOMEWS",50.00,P2P_CREDIT,100.00,,'
    const second =
      'CREDIT,10/01/2026,"Zelle payment from ANNA BARTHOLOMEWS",50.00,P2P_CREDIT,150.00,,'
    const { rows } = readBankCsv(csv(first, second), EXAMPLE_BANK)
    expect(rows).toHaveLength(2)
    expect(rows[0]!.reference).toBe('BARTHOLOMEWS')
    expect(rows[0]!.key).not.toBe(rows[1]!.key)
  })

  it('reads a row with no reference for its name alone', () => {
    const { rows } = readBankCsv(
      csv(
        'CREDIT,09/02/2026,"Zelle payment from LI WEI",20.00,P2P_CREDIT,1.00,,',
      ),
      EXAMPLE_BANK,
    )
    expect(rows[0]).toMatchObject({ payerName: 'LI WEI', reference: null })
  })

  it('tells two identical rows of one file apart, the same way every time', () => {
    const twice = csv(SAME_BANK, SAME_BANK)
    const keys = readBankCsv(twice, EXAMPLE_BANK).rows.map((row) => row.key)
    expect(new Set(keys).size).toBe(2)
    expect(readBankCsv(twice, EXAMPLE_BANK).rows.map((row) => row.key)).toEqual(
      keys,
    )
  })

  it('reads a posting date with one-digit parts or dashes, and passes over one that is not a date', () => {
    const zelle = (date: string) =>
      `CREDIT,${date},"Zelle payment from ANNA BARTHOLOMEWS",50.00,P2P_CREDIT,100.00,,`
    const { rows } = readBankCsv(
      csv(zelle('9/4/2026'), zelle('09-05-2026'), zelle('02/30/2026')),
      EXAMPLE_BANK,
    )
    expect(rows.map((row) => row.postedAt)).toEqual([
      '2026-09-04T12:00:00.000Z',
      '2026-09-05T12:00:00.000Z',
    ])
  })

  it('counts the rows it cannot read, and takes no two-digit year for a date', () => {
    const zelle = (date: string, amount = '50.00') =>
      `CREDIT,${date},"Zelle payment from ANNA BARTHOLOMEWS",${amount},P2P_CREDIT,100.00,,`
    const { rows, unreadable } = readBankCsv(
      csv(
        zelle('1/5/26'),
        zelle('1/5/2026 10:00'),
        zelle('01/05/2026', '"1.250,50"'),
        zelle('01/05/2026'),
      ),
      EXAMPLE_BANK,
    )
    expect(rows.map((row) => row.postedAt)).toEqual([
      '2026-01-05T12:00:00.000Z',
    ])
    expect(unreadable).toBe(3)
  })

  it('passes over debits and counts the credits it does not recognize', () => {
    const { rows, unrecognized } = readBankCsv(
      csv(
        'DEBIT,09/03/2026,"ELECTRIC COMPANY AUTOPAY",-210.44,ACH_DEBIT,900.00,,',
        'CREDIT,09/04/2026,"DEPOSIT  ID NUMBER 123456",500.00,DEPOSIT,1400.00,,',
        // A Zelle-looking description on another type is not a Zelle credit.
        'CREDIT,09/05/2026,"Zelle payment from SOMEONE ELSE 12345678901",10.00,ACH_CREDIT,1410.00,,',
        SAME_BANK,
      ),
      EXAMPLE_BANK,
    )
    expect(rows).toHaveLength(1)
    expect(unrecognized).toBe(2)
  })
})

describe('buildPayerIdentity', () => {
  it('spells a payer one way whatever the source’s case and spacing', () => {
    expect(buildPayerIdentity('zelle', 'JANE  Q PUBLIC')).toBe(
      'zelle:jane q public',
    )
    expect(buildPayerIdentity('zelle', ' jane q public ')).toBe(
      'zelle:jane q public',
    )
    expect(buildPayerIdentity('paypal', 'jane q public')).toBe(
      'paypal:jane q public',
    )
    expect(buildPayerIdentity('zelle', '  ')).toBeNull()
  })
})

describe('a bank feed row', () => {
  it('is matched on its description alone, having no type', () => {
    expect(
      matchBankDescription(
        EXAMPLE_BANK,
        'Zelle payment from RAVI EXAMPLE  CTIabLZmZM1O',
      ),
    ).toEqual({
      method: 'zelle',
      payerName: 'RAVI EXAMPLE',
      reference: 'CTIabLZmZM1O',
    })
    expect(
      matchBankDescription(EXAMPLE_BANK, 'REMOTE ONLINE DEPOSIT # 1'),
    ).toBeNull()
    // A statement row of another type is not a Zelle payment, whatever it says.
    expect(
      matchBankDescription(
        EXAMPLE_BANK,
        'Zelle payment from RAVI EXAMPLE CTIabLZmZM1O',
        'ACH_CREDIT',
      ),
    ).toBeNull()
  })

  it('is read from a Financial Connections transaction as it was transacted', () => {
    expect(
      buildFeedTransaction({
        amount: 5000,
        currency: 'usd',
        description: 'Zelle payment from Maria Sample 30761847296',
        id: 'fctxn_1',
        status: 'pending',
        transacted_at: 1791201600,
      }),
    ).toEqual({
      amount: 5000,
      currency: 'usd',
      description: 'Zelle payment from Maria Sample 30761847296',
      id: 'fctxn_1',
      status: 'pending',
      transactedAt: '2026-10-05T12:00:00.000Z',
    })
  })
})

describe('an amount cell', () => {
  /** Reads one credit row whose amount cell is `amount`. */
  const readAmount = (amount: string) =>
    readBankCsv(
      csv(
        `CREDIT,09/18/2026,"Zelle payment from JANE Q PUBLIC 2ZK0K9HFGHWB",${amount},P2P_CREDIT,,,`,
      ),
      EXAMPLE_BANK,
    )

  it('is read when it is a plain number, with thousands commas, a sign or a symbol', () => {
    expect(readAmount('150.00').rows[0]?.amount).toBe(15000)
    expect(readAmount('"1,250.50"').rows[0]?.amount).toBe(125050)
    expect(readAmount('"$1,250"').rows[0]?.amount).toBe(125000)
    expect(readAmount('+20.5').rows[0]?.amount).toBe(2050)
    expect(readAmount(' 75 ').rows[0]?.amount).toBe(7500)
  })

  it('is unreadable where its comma could be a decimal one', () => {
    expect(readAmount('"12,50"')).toMatchObject({ rows: [], unreadable: 1 })
    expect(readAmount('"1.250,00"')).toMatchObject({ rows: [], unreadable: 1 })
    expect(readAmount('"1,25"')).toMatchObject({ rows: [], unreadable: 1 })
  })

  it('is unreadable where it is a debit in brackets, an exponent or a hex number', () => {
    expect(readAmount('(12.50)')).toMatchObject({ rows: [], unreadable: 1 })
    expect(readAmount('1e3')).toMatchObject({ rows: [], unreadable: 1 })
    expect(readAmount('0x10')).toMatchObject({ rows: [], unreadable: 1 })
    expect(readAmount('12.505')).toMatchObject({ rows: [], unreadable: 1 })
  })

  it('is a debit, and skipped, where it has a minus sign', () => {
    expect(readAmount('-12.50')).toMatchObject({ rows: [], unreadable: 0 })
  })
})
