import { describe, expect, it } from 'vitest'

import { isOfferedFor } from '../src'
import { formatPaymentInstruction } from '../src/instructions/wording'

describe('a way to pay, worded by the platform', () => {
  it('builds a check’s sentences from the row, and from who the organization is where the row is silent', () => {
    const identity = {
      addressLines: ['1 Main Street', 'Eastfield, OH 43004'],
      name: 'Example Organization',
    }
    expect(
      formatPaymentInstruction({ method: 'check' }, 'en', identity),
    ).toEqual({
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
    })
    // What the row says wins, and nothing is invented where nobody says.
    expect(
      formatPaymentInstruction(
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
    expect(formatPaymentInstruction({ method: 'check' }, 'en')!.lines).toEqual([
      'Ask us whom to make a check out to.',
    ])
  })

  it('never translates an address: it is an argument of a sentence that is', () => {
    const row = {
      handle: 'give@example.test',
      method: 'zelle',
      note: 'Sin comisiones.',
      recipientName: 'Example Organization',
    } as const
    const spanish = formatPaymentInstruction(row, 'es')!
    expect(spanish.lines).toEqual([
      'Envíe por Zelle a give@example.test.',
      'Su banco mostrará al destinatario como Example Organization.',
    ])
    expect(spanish.note).toBe('Sin comisiones.')
    expect(spanish.instructions.endsWith('Sin comisiones.')).toBe(true)
    // A locale the platform does not ship reads English.
    expect(formatPaymentInstruction(row, 'de')!.lines[0]).toBe(
      'Send by Zelle to give@example.test.',
    )
  })

  it('says few things are compulsory, and nothing for a row that means nothing', () => {
    // A code alone is a Zelle row; neither address nor code is none.
    expect(
      formatPaymentInstruction({ method: 'zelle', qr: '/zelle.png' }, 'en'),
    ).toMatchObject({
      lines: ['Scan the code with your bank’s app.'],
      qr: '/zelle.png',
    })
    expect(formatPaymentInstruction({ method: 'zelle' }, 'en')).toBeNull()
    expect(formatPaymentInstruction({ method: 'paypal' }, 'en')).toBeNull()
    expect(formatPaymentInstruction({ method: 'other' }, 'en')).toBeNull()
    expect(
      formatPaymentInstruction(
        { link: 'https://paypal.example/donate', method: 'paypal' },
        'en',
      ),
    ).toMatchObject({
      instructions:
        'Pay with PayPal from the link below.\nhttps://paypal.example/donate',
      link: 'https://paypal.example/donate',
    })
    expect(
      formatPaymentInstruction(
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
      formatPaymentInstruction(
        {
          accountNumber: '000123',
          contact: 'treasurer@example.test',
          method: 'bank-transfer',
        },
        'en',
      )!.lines,
    ).toEqual(['Ask us for the bank details: treasurer@example.test.'])
    expect(
      formatPaymentInstruction(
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
    expect(isOfferedFor({}, 'bookings')).toBe(true)
    expect(isOfferedFor({ offeredFor: [] }, 'donations')).toBe(true)
    expect(isOfferedFor({ offeredFor: ['donations'] }, 'bookings')).toBe(false)
    expect(isOfferedFor({ offeredFor: ['donations'] }, 'donations')).toBe(true)
    expect(isOfferedFor({ offeredFor: ['donations'] })).toBe(true)
  })
})
