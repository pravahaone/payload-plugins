import { describe, expect, it } from 'vitest'

import { composeName, honorificPrefixOptions, nameFields } from '../src/name'

describe('a full name', () => {
  it('is the parts in order, titles by their labels', () => {
    expect(
      composeName({
        additionalName: ' Mary ',
        familyName: 'Doe',
        givenName: 'Jane',
        honorificPrefix: 'dr',
        honorificSuffix: 'phd',
      }),
    ).toBe('Dr Jane Mary Doe PhD')
  })

  it('takes a declared title, and names nobody without a given or family name', () => {
    const titles = honorificPrefixOptions([{ label: 'Capt', value: 'capt' }])
    expect(
      composeName({ givenName: 'Jane', honorificPrefix: 'capt' }, titles),
    ).toBe('Capt Jane')
    expect(composeName({ additionalName: 'Mary', honorificPrefix: 'dr' })).toBe(
      '',
    )
  })
})

describe('the name fields', () => {
  it('are the five parts, the titles offering the declared after the platform’s', () => {
    const rows = nameFields({
      honorifics: [{ label: 'Capt', value: 'capt' }],
    })
    const fields = rows.flatMap(
      (row) =>
        (row as { fields: { name: string; options?: unknown[] }[] }).fields,
    )
    expect(fields.map((field) => field.name)).toEqual([
      'givenName',
      'familyName',
      'honorificPrefix',
      'additionalName',
      'honorificSuffix',
    ])
    expect(fields[2]?.options?.at(-1)).toEqual({
      label: 'Capt',
      value: 'capt',
    })
  })

  it('word the platform’s titles in the panel’s language', () => {
    const [, second] = nameFields()
    const [prefix, , suffix] = (
      second as {
        fields: { options: { label: unknown; value: string }[] }[]
      }
    ).fields
    const t = (key: string) => key
    const asRead = (options: { label: unknown; value: string }[] = []) =>
      options.map(({ label }) =>
        (label as (args: { t: typeof t }) => string)({ t }),
      )
    expect(asRead(prefix?.options).slice(0, 2)).toEqual([
      'payload-fields:titleMr',
      'payload-fields:titleMrs',
    ])
    expect(asRead(suffix?.options)).toEqual([
      'payload-fields:suffixJr',
      'payload-fields:suffixSr',
      'payload-fields:suffixPhd',
    ])
  })
})
