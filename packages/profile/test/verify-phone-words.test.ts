import { describe, expect, it } from 'vitest'

import en from '../messages/en.json' with { type: 'json' }
import es from '../messages/es.json' with { type: 'json' }

// The server answers a request for a code the same whether a text left or
// not, so the page never knows that one did.

describe('the dialog that verifies a phone number', () => {
  it('does not say, before any answer, that a code was texted', () => {
    expect(en.profile.phones.verifyDialog.description).not.toMatch(
      /texted|sent/i,
    )
    expect(es.profile.phones.verifyDialog.description).not.toMatch(
      /enviamos|enviado|mandamos/i,
    )
  })

  it('does not say as a fact, after the answer, that a code was sent', () => {
    expect(en.profile.phones.verifyDialog.sent).not.toMatch(/^We sent/)
    expect(es.profile.phones.verifyDialog.sent).not.toMatch(/^Enviamos/)
    expect(en.profile.phones.verifyDialog.sent).toContain('{number}')
    expect(es.profile.phones.verifyDialog.sent).toContain('{number}')
  })

  // The wait is counted for the account, whichever number is asked for: so
  // no code may have been asked for the number in hand.
  it('says only that a code was asked for a moment ago, in the dialog and as the refusal', () => {
    for (const [messages, sentence, ifArrived] of [
      [en, 'You asked for a code a moment ago.', /If it has arrived/],
      [es, 'Pediste un código hace un momento.', /Si ya te llegó/],
    ] as const) {
      const { recent } = messages.profile.phones.verifyDialog
      expect(recent.startsWith(sentence)).toBe(true)
      expect(recent).toMatch(ifArrived)
      expect(
        messages.profile.refusals.codeSentRecently.startsWith(sentence),
      ).toBe(true)
    }
  })

  it('names the number in the line it shows before any answer', () => {
    expect(en.profile.phones.verifyDialog.description).toContain('{number}')
    expect(es.profile.phones.verifyDialog.description).toContain('{number}')
  })
})
