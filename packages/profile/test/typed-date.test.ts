import { describe, expect, it } from 'vitest'

import { parseTypedDate } from '../src/lib'

const LOCALES = ['en', 'es', 'fr', 'hi', 'bn', 'ta', 'te']

describe('a typed date', () => {
  it('reads back what Intl writes for a long date, in every platform locale and month', () => {
    for (const locale of LOCALES) {
      const write = new Intl.DateTimeFormat(locale, { dateStyle: 'long' })
      for (let month = 0; month < 12; month += 1) {
        const date = new Date(1985, month, 15)
        const text = write.format(date)
        expect(
          parseTypedDate(text, locale)?.getTime(),
          `${locale}: ${text}`,
        ).toBe(date.getTime())
      }
    }
  })

  it('reads the language’s own digits and ASCII ones alike', () => {
    const date = new Date(1985, 2, 15).getTime()
    expect(parseTypedDate('१५ मार्च १९८५', 'hi')?.getTime()).toBe(date)
    expect(parseTypedDate('15 मार्च 1985', 'hi')?.getTime()).toBe(date)
    expect(parseTypedDate('১৫ মার্চ, ১৯৮৫', 'bn')?.getTime()).toBe(date)
  })

  it('reads a short month and any order', () => {
    const date = new Date(1985, 2, 15).getTime()
    expect(parseTypedDate('15 Mar 1985', 'en')?.getTime()).toBe(date)
    expect(parseTypedDate('1985 mars 15', 'fr')?.getTime()).toBe(date)
  })

  it('keeps English as it was typed before', () => {
    expect(parseTypedDate('March 15, 1985', 'en')?.getTime()).toBe(
      new Date(1985, 2, 15).getTime(),
    )
  })

  it('refuses what is not a whole date', () => {
    expect(parseTypedDate('', 'en')).toBeNull()
    expect(parseTypedDate('March 1985', 'en')).toBeNull()
    expect(parseTypedDate('15/03/1985', 'en')).toBeNull()
    expect(parseTypedDate('March 15, 85', 'en')).toBeNull()
    expect(parseTypedDate('mars 15, 1985', 'en')).toBeNull()
    expect(parseTypedDate('February 31, 1985', 'en')).toBeNull()
  })
})
