import { describe, expect, it } from 'vitest'

import { composeName } from '../src/users/hooks/compose-name'
import { payloadWith } from './options'

// A table of `composeName` cases: each is one call with no server, Payload
// standing in as the config the plugin's resolved options are kept on. The
// e2e erasure proves the tombstone; this proves "cleared" and "not
// mentioned" are told apart in every case.

const call = (data: unknown, originalDoc?: unknown, payload = payloadWith()) =>
  (
    composeName as unknown as (args: {
      data: unknown
      originalDoc?: unknown
      req: { payload: unknown }
    }) => { name?: string }
  )({ data, originalDoc, req: { payload } })

describe('composeName', () => {
  it('⚠️ does NOT resurrect a name from parts being erased', () => {
    // Erasure sends `givenName: null, familyName: null, name: 'Erased user'`.
    // With `??`, `null ?? 'Jane'` is `'Jane'`, and the erased name would be
    // composed back over its replacement: an erasure that reports success and
    // leaves the name in the field a page is likeliest to show.
    expect(
      call(
        { givenName: null, familyName: null, name: 'Erased user' },
        { givenName: 'Jane', familyName: 'Doe', name: 'Jane Doe' },
      ).name,
    ).toBe('Erased user')
  })

  it('still reads through to the stored value for an unmentioned part', () => {
    // A PATCH carries only what changed, so editing `givenName` alone still
    // sees the stored `familyName`.
    expect(
      call(
        { givenName: 'Janet' },
        { givenName: 'Jane', familyName: 'Doe', name: 'Jane Doe' },
      ).name,
    ).toBe('Janet Doe')
  })

  it('clearing ONE part keeps the other', () => {
    expect(
      call(
        { familyName: null },
        { givenName: 'Jane', familyName: 'Doe', name: 'Jane Doe' },
      ).name,
    ).toBe('Jane')
  })

  it('never clobbers a provider-supplied name when no parts exist', () => {
    // Social sign-up brings `name` from the provider and no parts; composing
    // regardless would blank it on the first write.
    expect(
      call({ name: 'Jane From Google' }, { name: 'Jane From Google' }).name,
    ).toBe('Jane From Google')
  })

  it('composes when both parts arrive together', () => {
    expect(call({ givenName: 'Jane', familyName: 'Doe' }, {}).name).toBe(
      'Jane Doe',
    )
  })

  it('trims, so whitespace does not become a name', () => {
    expect(call({ givenName: '  Jane  ', familyName: ' Doe ' }, {}).name).toBe(
      'Jane Doe',
    )
  })

  it('treats an all-whitespace part as absent rather than as a name', () => {
    expect(call({ givenName: 'Jane', familyName: '   ' }, {}).name).toBe('Jane')
  })

  it('labels a title the app declared as it labels the platform’s', () => {
    const data = { givenName: 'Jane', familyName: 'Doe' }
    expect(call({ ...data, honorificPrefix: 'dr' }, {}).name).toBe(
      'Dr Jane Doe',
    )
    expect(
      call(
        { ...data, honorificPrefix: 'hon' },
        {},
        payloadWith({ honorifics: [{ label: 'Hon', value: 'hon' }] }),
      ).name,
    ).toBe('Hon Jane Doe')
    // Undeclared, a stored code is left out rather than shown raw.
    expect(call({ ...data, honorificPrefix: 'hon' }, {}).name).toBe('Jane Doe')
  })
})
