import { describe, expect, it } from 'vitest'

import {
  formatFullName,
  HONORIFIC_PREFIX_OPTIONS,
  HONORIFIC_SUFFIX_OPTIONS,
  nameFields,
} from '../src/name'

/** The options of the two selects `nameFields` returns, in the panel. */
const getSelects = (options: Parameters<typeof nameFields>[0] = {}) => {
  const [, second] = nameFields(options)
  const [prefix, , suffix] = (
    second as {
      fields: { options: { label: unknown; value: string }[] }[]
    }
  ).fields
  const t = (key: string) => key
  const asRead = (list: { label: unknown; value: string }[] = []) =>
    list.map(({ label, value }) => ({
      label:
        typeof label === 'function'
          ? (label as (args: { t: typeof t }) => string)({ t })
          : label,
      value,
    }))
  return { prefix: asRead(prefix?.options), suffix: asRead(suffix?.options) }
}

describe('a full name', () => {
  it('is the parts in order, titles by their labels', () => {
    expect(
      formatFullName({
        additionalName: ' Mary ',
        familyName: 'Doe',
        givenName: 'Jane',
        honorificPrefix: 'dr',
        honorificSuffix: 'phd',
      }),
    ).toBe('Dr Jane Mary Doe PhD')
  })

  it('takes a site’s titles, and names nobody without a given or family name', () => {
    const titles = [{ label: 'Capt', value: 'capt' }]
    expect(
      formatFullName({ givenName: 'Jane', honorificPrefix: 'capt' }, titles),
    ).toBe('Capt Jane')
    expect(
      formatFullName({ additionalName: 'Mary', honorificPrefix: 'dr' }),
    ).toBe('')
  })

  it('takes a site’s suffixes in place of the built-in ones', () => {
    const suffixes = [{ label: 'MD', value: 'md' }]
    expect(
      formatFullName(
        { familyName: 'Doe', givenName: 'Jane', honorificSuffix: 'md' },
        undefined,
        suffixes,
      ),
    ).toBe('Jane Doe MD')
    expect(
      formatFullName(
        { familyName: 'Doe', givenName: 'Jane', honorificSuffix: 'phd' },
        undefined,
        suffixes,
      ),
    ).toBe('Jane Doe')
  })

  it('leaves out a stored title no longer on the site’s list', () => {
    expect(
      formatFullName({ givenName: 'Jane', honorificPrefix: 'rev' }, [
        { label: 'Capt', value: 'capt' },
      ]),
    ).toBe('Jane')
  })
})

describe('the name fields', () => {
  it('are the five parts', () => {
    const fields = nameFields().flatMap(
      (row) => (row as { fields: { name: string }[] }).fields,
    )
    expect(fields.map((field) => field.name)).toEqual([
      'givenName',
      'familyName',
      'honorificPrefix',
      'additionalName',
      'honorificSuffix',
    ])
  })

  it('offer the built-in titles and suffixes in the panel’s language where the site gives none', () => {
    const { prefix, suffix } = getSelects()
    expect(prefix.map(({ value }) => value)).toEqual(
      HONORIFIC_PREFIX_OPTIONS.map(({ value }) => value),
    )
    expect(prefix.slice(0, 2).map(({ label }) => label)).toEqual([
      'payload-fields:titleMr',
      'payload-fields:titleMrs',
    ])
    expect(suffix.map(({ label }) => label)).toEqual([
      'payload-fields:suffixJr',
      'payload-fields:suffixSr',
      'payload-fields:suffixPhd',
    ])
  })

  it('offer a site’s titles and suffixes in place of the built-in ones', () => {
    const { prefix, suffix } = getSelects({
      honorifics: [{ label: 'Capt', value: 'capt' }],
      honorificSuffixes: [{ label: 'MD', value: 'md' }],
    })
    expect(prefix).toEqual([{ label: 'Capt', value: 'capt' }])
    expect(suffix).toEqual([{ label: 'MD', value: 'md' }])
  })

  it('word a built-in entry the site keeps in the panel’s language, and one it relabels as written', () => {
    const { prefix, suffix } = getSelects({
      honorifics: [
        ...HONORIFIC_PREFIX_OPTIONS.filter(({ value }) => value !== 'dr'),
        { label: 'Doctor', value: 'dr' },
      ],
      honorificSuffixes: [...HONORIFIC_SUFFIX_OPTIONS],
    })
    expect(prefix[0]).toEqual({ label: 'payload-fields:titleMr', value: 'mr' })
    expect(prefix.at(-1)).toEqual({ label: 'Doctor', value: 'dr' })
    expect(suffix[0]).toEqual({ label: 'payload-fields:suffixJr', value: 'jr' })
  })
})
