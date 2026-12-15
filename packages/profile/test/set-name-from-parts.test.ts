import { describe, expect, it } from 'vitest'

import { setNameFromParts } from '../src/users/hooks/set-name-from-parts'
import { payloadWith } from './options'

// A table of `setNameFromParts` cases: each is one call with no server, Payload
// standing in as the config the plugin's resolved options are kept on. The
// e2e erasure proves the tombstone; this proves "cleared" and "not
// mentioned" are told apart in every case.

const call = (data: unknown, originalDoc?: unknown, payload = payloadWith()) =>
  (
    setNameFromParts as unknown as (args: {
      data: unknown
      operation: 'create' | 'update'
      originalDoc?: unknown
      req: { payload: unknown }
    }) => { name?: string }
  )({
    data,
    operation: originalDoc ? 'update' : 'create',
    originalDoc,
    req: { payload },
  })

/** The `name` a write leaves: the one it carries, else the stored one. */
const nameAfter = (
  data: Record<string, unknown>,
  originalDoc?: Record<string, unknown>,
) => call(data, originalDoc).name ?? originalDoc?.name

describe('setNameFromParts', () => {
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

  it('labels a suffix from the app’s own list, which replaces the built-in one', () => {
    const data = { givenName: 'Jane', familyName: 'Doe' }
    const payload = payloadWith({
      honorificSuffixes: [{ label: 'MD', value: 'md' }],
    })
    expect(call({ ...data, honorificSuffix: 'md' }, {}, payload).name).toBe(
      'Jane Doe MD',
    )
    // A built-in suffix the app left off its list is no longer shown.
    expect(call({ ...data, honorificSuffix: 'phd' }, {}, payload).name).toBe(
      'Jane Doe',
    )
  })

  it('keeps a name the person sets, a family-first one included', () => {
    const stored = { familyName: 'Zhang', givenName: 'Wei', name: 'Wei Zhang' }
    expect(nameAfter({ name: 'Zhang Wei' }, stored)).toBe('Zhang Wei')
    expect(nameAfter({ givenName: 'Wen', name: ' Zhang Wei ' }, stored)).toBe(
      'Zhang Wei',
    )
  })

  it('leaves a name the person set alone when a part changes later', () => {
    const stored = { familyName: 'Zhang', givenName: 'Wei', name: 'Zhang Wei' }
    expect(nameAfter({ familyName: 'Li' }, stored)).toBe('Zhang Wei')
    // A profile form or the admin panel may send the stored name back with
    // every save.
    expect(nameAfter({ familyName: 'Li', name: 'Zhang Wei' }, stored)).toBe(
      'Zhang Wei',
    )
  })

  it('keeps a name a provider gave when the parts arrive later', () => {
    expect(
      nameAfter(
        { familyName: 'Smith', givenName: 'Jane' },
        { name: 'J. Smith' },
      ),
    ).toBe('J. Smith')
  })

  it('builds the name again once it is what the parts make', () => {
    const stored = { familyName: 'Zhang', givenName: 'Wei', name: 'Zhang Wei' }
    expect(nameAfter({ givenName: 'Wen', name: 'Wen Zhang' }, stored)).toBe(
      'Wen Zhang',
    )
    expect(
      nameAfter(
        { givenName: 'Wei' },
        { familyName: 'Zhang', givenName: 'Wen', name: 'Wen Zhang' },
      ),
    ).toBe('Wei Zhang')
  })

  it('builds over the sign-up fallback, sent or stored', () => {
    // Better Auth's create hook puts the address's local part in `name`
    // before the parts reach this hook.
    expect(
      nameAfter({
        email: 'ada@example.org',
        familyName: 'Lovelace',
        givenName: 'Ada',
        name: 'ada',
      }),
    ).toBe('Ada Lovelace')
    expect(
      nameAfter(
        { givenName: 'Ada' },
        { email: 'ada@example.org', name: 'ada' },
      ),
    ).toBe('Ada')
    expect(
      nameAfter(
        { givenName: 'Ada' },
        { email: '@example.org', name: 'Member' },
      ),
    ).toBe('Ada')
  })

  it('never stores a blank name', () => {
    const own = { familyName: 'Zhang', givenName: 'Wei', name: 'Zhang Wei' }
    expect(nameAfter({ familyName: 'Li', name: '  ' }, own)).toBe('Zhang Wei')
    expect(nameAfter({ name: null }, own)).toBe('Zhang Wei')
    const built = { familyName: 'Zhang', givenName: 'Wei', name: 'Wei Zhang' }
    expect(nameAfter({ familyName: 'Li', name: '' }, built)).toBe('Wei Li')
  })
})
