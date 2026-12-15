import { describe, expect, it } from 'vitest'

import emailEn from '../messages/email/en.json' with { type: 'json' }
import emailEs from '../messages/email/es.json' with { type: 'json' }
import en from '../messages/en.json' with { type: 'json' }
import es from '../messages/es.json' with { type: 'json' }
import { enTranslations } from '../src/translations/languages/en'
import { esTranslations } from '../src/translations/languages/es'

const getStayDescription = (translations: object): unknown =>
  (translations as Record<string, Record<string, unknown>>).reservation?.[
    'stays.stayTypePricingDescription'
  ]

describe('the words for what a stay asks of a guest', () => {
  it('say "To help cover costs" where a guest or the desk reads the price', () => {
    expect(en.reservation.money.price).toBe(
      '{subject, select, stay {To help cover costs} other {Price}}',
    )
    expect(en.reservation.stayCheckIn).toMatchObject({
      price: 'To help cover costs',
    })
    expect(en.reservation.stayCheckIn).not.toHaveProperty('contribution')
    expect(emailEn.stays.labels.payment).toBe('To help cover costs')

    expect(es.reservation.money.price).toBe(
      '{subject, select, stay {Para ayudar a cubrir los gastos} other {Precio}}',
    )
    expect(es.reservation.stayCheckIn).toMatchObject({
      price: 'Para ayudar a cubrir los gastos',
    })
    expect(es.reservation.stayCheckIn).not.toHaveProperty('contribution')
    expect(emailEs.stays.labels.payment).toBe('Para ayudar a cubrir los gastos')
  })

  it('tell staff in the panel that it is not a donation, and list nothing it covers', () => {
    expect(getStayDescription(enTranslations)).toBe(
      'The amount asked to help cover the costs of a stay of this type. It is not a donation; anything a guest pays beyond it is a donation, with its own receipt. Amounts are whole numbers in the smallest unit of the currency. Per night multiplies by the nights booked; per person counts the requester and the party.',
    )
    expect(getStayDescription(esTranslations)).toMatch(
      /^El importe que se pide para ayudar a cubrir los gastos de una estancia de este tipo\. No es una donación;/,
    )
  })

  it('never say "contribution" in any message or panel label', () => {
    const everything = JSON.stringify([
      en,
      es,
      emailEn,
      emailEs,
      enTranslations,
      esTranslations,
    ])
    expect(everything).not.toMatch(/contribu/i)
  })

  it('list nothing the amount covers', () => {
    const stayLines = JSON.stringify([
      en.reservation.money.price,
      es.reservation.money.price,
      emailEn.stays.labels.payment,
      emailEs.stays.labels.payment,
      getStayDescription(enTranslations),
      getStayDescription(esTranslations),
    ])
    expect(stayLines).not.toMatch(
      /supplies|upkeep|cleaning|suministros|mantenimiento|limpieza/i,
    )
  })
})
