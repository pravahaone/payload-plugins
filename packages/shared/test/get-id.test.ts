import { describe, expect, it } from 'vitest'

import { getId } from '../src'

describe('getId', () => {
  it("gives a relationship's id, populated or not", () => {
    expect(getId('0192-a')).toBe('0192-a')
    expect(getId(7)).toBe(7)
    expect(getId({ id: '0192-a', title: 'Populated' })).toBe('0192-a')
  })

  it('gives undefined for an unset relationship or a value that holds no id', () => {
    expect(getId(null)).toBeUndefined()
    expect(getId(undefined)).toBeUndefined()
    expect(getId({ title: 'No id' } as unknown)).toBeUndefined()
    expect(getId(true as unknown)).toBeUndefined()
  })
})
