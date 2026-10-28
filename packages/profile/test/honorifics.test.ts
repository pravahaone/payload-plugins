import { describe, expect, it } from 'vitest'

import {
  HONORIFIC_PREFIX_OPTIONS,
  honorificPrefixOptions,
} from '@pravahaone/payload-fields/name'

import { honorificPrefixOptionsOf, resolveProfileOptions } from '../src/options'
import { configWith } from './options'

describe('the titles an app offers', () => {
  it('are the platform’s alone where it declares none', () => {
    expect(honorificPrefixOptions()).toEqual(HONORIFIC_PREFIX_OPTIONS)
    expect(honorificPrefixOptionsOf(configWith())).toEqual(
      HONORIFIC_PREFIX_OPTIONS,
    )
  })

  it('follow the platform’s with its own, in the order declared', () => {
    const honorifics = [
      { label: 'Hon', value: 'hon' },
      { label: 'Sir', value: 'sir' },
    ]
    expect(
      honorificPrefixOptionsOf(configWith({ honorifics })).map(
        (option) => option.value,
      ),
    ).toEqual(['mr', 'mrs', 'ms', 'dr', 'rev', 'prof', 'hon', 'sir'])
  })

  it('refuse a code the platform has, or one declared twice', () => {
    expect(() =>
      resolveProfileOptions({ honorifics: [{ label: 'Doctor', value: 'dr' }] }),
    ).toThrow(/"dr"/)
    expect(() =>
      resolveProfileOptions({
        honorifics: [
          { label: 'Hon', value: 'hon' },
          { label: 'Honorable', value: 'hon' },
        ],
      }),
    ).toThrow(/"hon"/)
  })

  it('refuse a code that is not a lowercase code, and an empty label', () => {
    expect(() =>
      resolveProfileOptions({ honorifics: [{ label: 'Hon', value: 'Hon' }] }),
    ).toThrow(/honorifics/)
    expect(() =>
      resolveProfileOptions({ honorifics: [{ label: '', value: 'hon' }] }),
    ).toThrow(/honorifics/)
  })
})

describe('the member policy', () => {
  it('is the platform’s defaults where the app says nothing', () => {
    expect(resolveProfileOptions().memberPolicy).toEqual({
      collectBirthdate: false,
      minimumAgeYears: 18,
      restrictMinorAccounts: true,
    })
  })

  it('refuses a negative or fractional age threshold', () => {
    expect(() =>
      resolveProfileOptions({ memberPolicy: { minimumAgeYears: -1 } }),
    ).toThrow(/memberPolicy.minimumAgeYears/)
    expect(() =>
      resolveProfileOptions({ memberPolicy: { minimumAgeYears: 17.5 } }),
    ).toThrow(/memberPolicy.minimumAgeYears/)
  })
})
