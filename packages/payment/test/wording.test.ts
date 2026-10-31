import { describe, expect, it } from 'vitest'

import { offeredFor, wordPaymentInstruction } from '../src'

describe('a way to pay, worded by the platform', () => {
  it('builds a check’s sentences from the row, and from who the organization is where the row is silent', () => {
    const identity = {
      addressLines: ['1 Main Street', 'Eastfield, OH 43004'],
      name: 'Example Organization',
    }
    expect(wordPaymentInstruction({ method: 'check' }, 'en', identity)).toEqual(
      {
        instructions:
          'Make your check payable to Example Organization.\nMail it to:\n1 Main Street\nEastfield, OH 43004',
        label: 'Check',
        lines: [
          'Make your check payable to Example Organization.',
          'Mail it to:',
          '1 Main Street',
          'Eastfield, OH 43004',
        ],
        method: 'check',
      },
    )
    // What the row says wins, and nothing is invented where nobody says.
    expect(
      wordPaymentInstruction(
        {
          mailTo: 'PO Box 9\nEastfield',
          method: 'check',
          payee: 'The Organization',
        },
        'en',
        identity,
      )!.lines,
    ).toEqual([
      'Make your check payable to The Organization.',
      'Mail it to:',
      'PO Box 9',
      'Eastfield',
    ])
    expect(wordPaymentInstruction({ method: 'check' }, 'en')!.lines).toEqual([
      'Ask us whom to make a check out to.',
    ])
  })

  it('never translates an address: it is an argument of a sentence that is', () => {
    const row = {
      handle: 'give@example.test',
      method: 'zelle',
      note: 'Aucun frais.',
      recipientName: 'Example Organization',
    } as const
    const french = wordPaymentInstruction(row, 'fr')!
    expect(french.lines).toEqual([
      'Envoyez par Zelle à give@example.test.',
      'Votre banque affichera le destinataire sous le nom Example Organization.',
    ])
    expect(french.note).toBe('Aucun frais.')
    expect(french.instructions.endsWith('Aucun frais.')).toBe(true)
    // A locale the platform does not ship reads English.
    expect(wordPaymentInstruction(row, 'de')!.lines[0]).toBe(
      'Send by Zelle to give@example.test.',
    )
  })

  it('says few things are compulsory, and nothing for a row that means nothing', () => {
    // A code alone is a Zelle row; neither address nor code is none.
    expect(
      wordPaymentInstruction(
        { method: 'zelle', qr: { url: '/media/zelle.png' } },
        'en',
      ),
    ).toMatchObject({
      lines: ['Scan the code with your bank’s app.'],
      qr: '/media/zelle.png',
    })
    expect(wordPaymentInstruction({ method: 'zelle' }, 'en')).toBeNull()
    expect(wordPaymentInstruction({ method: 'paypal' }, 'en')).toBeNull()
    expect(wordPaymentInstruction({ method: 'other' }, 'en')).toBeNull()
    expect(
      wordPaymentInstruction(
        { link: 'https://paypal.example/donate', method: 'paypal' },
        'en',
      ),
    ).toMatchObject({
      instructions:
        'Pay with PayPal from the link below.\nhttps://paypal.example/donate',
      link: 'https://paypal.example/donate',
    })
    expect(
      wordPaymentInstruction(
        { method: 'other', name: 'Bill pay', note: 'From your bank’s portal.' },
        'en',
      ),
    ).toMatchObject({
      label: 'Bill pay',
      lines: [],
      note: 'From your bank’s portal.',
    })
  })

  it('gives bank details on request unless the organization published them', () => {
    expect(
      wordPaymentInstruction(
        {
          accountNumber: '000123',
          contact: 'treasurer@example.test',
          method: 'bank-transfer',
        },
        'en',
      )!.lines,
    ).toEqual(['Ask us for the bank details: treasurer@example.test.'])
    expect(
      wordPaymentInstruction(
        {
          accountNumber: '000123',
          bankDetails: 'published',
          method: 'bank-transfer',
          routingNumber: '071000013',
        },
        'en',
      )!.lines,
    ).toEqual(['Routing number: 071000013', 'Account number: 000123'])
  })

  it('offers a row for the purposes it names, and for all when it names none', () => {
    expect(offeredFor({}, 'bookings')).toBe(true)
    expect(offeredFor({ offeredFor: [] }, 'donations')).toBe(true)
    expect(offeredFor({ offeredFor: ['donations'] }, 'bookings')).toBe(false)
    expect(offeredFor({ offeredFor: ['donations'] }, 'donations')).toBe(true)
    expect(offeredFor({ offeredFor: ['donations'] })).toBe(true)
  })
})
