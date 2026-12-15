import { describe, expect, it } from 'vitest'

import { createLabelHelpers } from '../src/payload/create-label-helpers'

const translations = {
  en: { translations: { things: { group: 'Things' } } },
  es: { translations: { things: { group: 'Cosas' } } },
}

describe("a plugin's label helpers", () => {
  const { everyLanguage, tr } = createLabelHelpers<
    'things:group',
    (typeof translations)['en']['translations']
  >(translations)

  it('read a label at render time through Payload’s t', () => {
    expect(
      tr('things:group')({ t: (key: string) => `<${key}>` } as never),
    ).toBe('<things:group>')
  })

  it('give one string in every language', () => {
    expect(everyLanguage((file) => file.things.group)).toEqual({
      en: 'Things',
      es: 'Cosas',
    })
  })
})
