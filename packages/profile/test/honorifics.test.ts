import { describe, expect, it } from 'vitest'

import {
  HONORIFIC_PREFIX_OPTIONS,
  HONORIFIC_SUFFIX_OPTIONS,
} from '@pravahaone/payload-fields/name'
import { refusalOf } from '@pravahaone/shared'

import {
  honorificPrefixOptionsOf,
  honorificSuffixOptionsOf,
  resolveProfileOptions,
} from '../src/options'
import { guardStaffHonorific } from '../src/users/hooks/guard-staff-honorific'
import { configWith, payloadWith, testPermissions } from './options'

describe('the titles and suffixes an app offers', () => {
  it('are the built-in ones where it gives none', () => {
    expect(honorificPrefixOptionsOf(configWith())).toEqual(
      HONORIFIC_PREFIX_OPTIONS,
    )
    expect(honorificSuffixOptionsOf(configWith())).toEqual(
      HONORIFIC_SUFFIX_OPTIONS,
    )
  })

  it('are its own in place of the built-in ones, in the order given', () => {
    const config = configWith({
      honorifics: [
        { label: 'Hon', value: 'hon' },
        { label: 'Sir', value: 'sir' },
      ],
      honorificSuffixes: [{ label: 'MD', value: 'md' }],
    })
    expect(honorificPrefixOptionsOf(config).map(({ value }) => value)).toEqual([
      'hon',
      'sir',
    ])
    expect(honorificSuffixOptionsOf(config).map(({ value }) => value)).toEqual([
      'md',
    ])
  })

  it('keep the built-in ones the app spreads into its own', () => {
    const config = configWith({
      honorifics: [...HONORIFIC_PREFIX_OPTIONS, { label: 'Hon', value: 'hon' }],
    })
    expect(honorificPrefixOptionsOf(config).map(({ value }) => value)).toEqual([
      'mr',
      'mrs',
      'ms',
      'dr',
      'rev',
      'prof',
      'hon',
    ])
  })

  it('take a built-in code the app relabels, and refuse one given twice', () => {
    expect(
      resolveProfileOptions({ honorifics: [{ label: 'Doctor', value: 'dr' }] })
        .honorifics,
    ).toEqual([{ label: 'Doctor', value: 'dr' }])
    expect(() =>
      resolveProfileOptions({
        honorifics: [
          { label: 'Hon', value: 'hon' },
          { label: 'Honorable', value: 'hon' },
        ],
      }),
    ).toThrow(/"hon" is given twice/)
    expect(() =>
      resolveProfileOptions({
        honorificSuffixes: [
          ...HONORIFIC_SUFFIX_OPTIONS,
          { label: 'Jr.', value: 'jr' },
        ],
      }),
    ).toThrow(/honorificSuffixes: "jr" is given twice/)
  })

  it('refuse an empty list', () => {
    expect(() => resolveProfileOptions({ honorifics: [] })).toThrow(
      'honorifics: give at least one, or leave the option out',
    )
    expect(() => resolveProfileOptions({ honorificSuffixes: [] })).toThrow(
      'honorificSuffixes: give at least one, or leave the option out',
    )
  })

  it('refuse a code that is not a lowercase code, and an empty label', () => {
    expect(() =>
      resolveProfileOptions({ honorifics: [{ label: 'Hon', value: 'Hon' }] }),
    ).toThrow(/honorifics/)
    expect(() =>
      resolveProfileOptions({ honorifics: [{ label: '', value: 'hon' }] }),
    ).toThrow(/honorifics/)
    expect(() =>
      resolveProfileOptions({
        honorificSuffixes: [{ label: 'MD', value: 'M.D.' }],
      }),
    ).toThrow(/honorificSuffixes/)
  })
})

describe('the member policy', () => {
  it('is the platform’s defaults where the app says nothing', () => {
    expect(resolveProfileOptions().memberPolicy).toEqual({
      ageOfMajority: 18,
      collectBirthdate: false,
      minimumAge: 16,
      restrictMinorAccounts: true,
    })
  })

  it('refuses a negative or fractional age threshold', () => {
    expect(() =>
      resolveProfileOptions({ memberPolicy: { ageOfMajority: -1 } }),
    ).toThrow(/memberPolicy.ageOfMajority/)
    expect(() =>
      resolveProfileOptions({ memberPolicy: { ageOfMajority: 17.5 } }),
    ).toThrow(/memberPolicy.ageOfMajority/)
    expect(() =>
      resolveProfileOptions({ memberPolicy: { minimumAge: -1 } }),
    ).toThrow(/memberPolicy.minimumAge/)
  })
})

describe('a title the app gives by staff alone', () => {
  const honorifics = [
    { label: 'Hon', value: 'hon' },
    { label: 'Chair', staffOnly: true, value: 'chair' },
  ]
  const write = (
    honorificPrefix: string,
    { held, staff = false }: { held?: string; staff?: boolean } = {},
  ) =>
    (async () =>
      guardStaffHonorific({
        collection: {} as never,
        context: {},
        data: { honorificPrefix } as never,
        operation: 'update',
        originalDoc: { honorificPrefix: held } as never,
        req: {
          context: {},
          payload: payloadWith({ access: testPermissions, honorifics }),
          user: staff ? { may: ['updateUsers'] } : { id: 'm', may: [] },
        } as never,
      }))()

  it('is refused to a member, by a key the page words', async () => {
    await expect(write('chair')).rejects.toMatchObject({ status: 403 })
    const refused = await write('chair').catch((error: unknown) => error)
    expect(refusalOf({ errors: [refused] })).toEqual({
      key: 'profile.refusals.titleStaffOnly',
    })
  })

  it('is the member’s to keep, any other title theirs to choose, and any staff’s to give', async () => {
    await expect(write('chair', { held: 'chair' })).resolves.toBeTruthy()
    await expect(write('hon')).resolves.toBeTruthy()
    await expect(write('chair', { staff: true })).resolves.toBeTruthy()
  })
})
