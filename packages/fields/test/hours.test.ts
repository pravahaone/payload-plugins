import { describe, expect, it } from 'vitest'

import type { Config, TextField } from 'payload'

import { payloadFields } from '../src'
import { hoursField } from '../src/hours'

const t = (key: string) => key

describe('a row of hours', () => {
  const [, row] = hoursField().fields
  const opens = (row as { fields: TextField[] }).fields[0]!
  const check = (value: string) =>
    (opens.validate as (value: string, options: unknown) => unknown)(value, {
      req: { t },
    })

  it('takes a 24-hour HH:MM or nothing, and names the rule otherwise', () => {
    expect(check('09:30')).toBe(true)
    expect(check('')).toBe(true)
    expect(check('9:30')).toBe('payload-fields:hoursTime')
    expect(check('24:00')).toBe('payload-fields:hoursTime')
  })
})

describe('payloadFields', () => {
  it('fills every enabled language, its own table or English, under the app’s own values', () => {
    const config = payloadFields()({
      i18n: {
        supportedLanguages: { 'bn-IN': {}, de: {}, en: {}, fr: {} },
        translations: { fr: { 'payload-fields': { hours: 'Heures' } } },
      },
    } as unknown as Config)
    const merged = config.i18n?.translations as Record<
      string,
      { 'payload-fields': Record<string, string> }
    >
    expect(merged.en?.['payload-fields'].hours).toBe('Hours')
    expect(merged.fr?.['payload-fields'].hours).toBe('Heures')
    expect(merged.fr?.['payload-fields'].hoursNote).toBe('Note')
    expect(merged['bn-IN']?.['payload-fields'].hours).toBe('সময়সূচি')
    expect(merged.de?.['payload-fields'].hoursDays).toBe('Days')
  })

  it('takes English alone where the app names no languages', () => {
    const config = payloadFields()({} as Config)
    expect(Object.keys(config.i18n?.translations ?? {})).toEqual(['en'])
  })
})
