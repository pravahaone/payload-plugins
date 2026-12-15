import { describe, expect, it } from 'vitest'

import { resolveWaiver } from '../src/lib/waiver'

describe('resolveWaiver', () => {
  it('asks the first document named where no rule is set, and none where none is', () => {
    expect(
      resolveWaiver({ documents: [null, 7], rules: [null, null] }),
    ).toEqual({
      document: 7,
    })
    expect(resolveWaiver({ documents: [3, 7], rules: [] })).toEqual({
      document: 3,
    })
    expect(resolveWaiver({ documents: [null, undefined], rules: [] })).toBe(
      null,
    )
  })

  it('lets the first rule set decide', () => {
    expect(resolveWaiver({ documents: [3], rules: [null, 'none'] })).toBe(null)
    expect(resolveWaiver({ documents: [3], rules: ['ask', 'none'] })).toEqual({
      document: 3,
    })
    expect(
      resolveWaiver({ documents: [null, 7], rules: ['none', 'ask'] }),
    ).toBe(null)
  })

  it('asks with no document where a rule asks and nothing is named', () => {
    expect(resolveWaiver({ documents: [null], rules: ['ask'] })).toEqual({
      document: undefined,
    })
  })

  it('keeps a populated document as given', () => {
    const document = { id: 3, slug: 'terms' }
    expect(resolveWaiver({ documents: [document], rules: [] })).toEqual({
      document,
    })
  })
})
