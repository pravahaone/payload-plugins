import { describe, expect, it } from 'vitest'

import { parseTypedDate } from '../src/lib'

/**
 * The birthdate page fills its typed field with Intl's long date
 * (`dateStyle: 'long'`) and saves only what `parseTypedDate` reads back. In
 * every language a site may add, that text reads back.
 */
const date = new Date(1985, 2, 15)

describe("a typed date reads back Intl's own long date", () => {
  for (const locale of ['ja', 'zh', 'ko', 'he', 'ar-EG', 'fa', 'ur', 'th']) {
    it(`reads back the long date the page writes in ${locale}`, () => {
      const text = new Intl.DateTimeFormat(locale, {
        dateStyle: 'long',
      }).format(date)
      expect(
        parseTypedDate(text, locale)?.getTime(),
        `${locale}: ${text}`,
      ).toBe(date.getTime())
    })
  }
})
