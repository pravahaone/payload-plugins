import { describe, expect, it } from 'vitest'

import type { Config } from 'payload'

import { mergeTranslations } from '../src/payload'

const ours = {
  en: { translations: { give: { title: 'Give', note: 'Thanks' } } },
  fr: { translations: { give: { title: 'Donner' } } },
}

describe('a plugin’s strings on the app’s config', () => {
  it('covers each enabled language, English where one has none, the app winning', () => {
    const config = {
      i18n: {
        supportedLanguages: { en: {}, fr: {}, es: {} },
        translations: { en: { give: { title: 'Support us' } } },
      },
    } as unknown as Config
    mergeTranslations(config, ours)
    const merged = config.i18n?.translations as Record<
      string,
      { give: Record<string, string> }
    >
    expect(merged.en?.give).toEqual({ title: 'Support us', note: 'Thanks' })
    expect(merged.fr?.give).toEqual({ title: 'Donner' })
    expect(merged.es?.give).toEqual({ title: 'Give', note: 'Thanks' })
  })

  it('means English before the app names its languages', () => {
    const config = {} as Config
    mergeTranslations(config, ours)
    expect(Object.keys(config.i18n?.translations ?? {})).toEqual(['en'])
  })
})
