import { describe, expect, it } from 'vitest'

import { idOf } from '../src'

describe('idOf', () => {
  it("gives a relationship's id, populated or not", () => {
    expect(idOf('0192-a')).toBe('0192-a')
    expect(idOf(7)).toBe(7)
    expect(idOf({ id: '0192-a', title: 'Populated' })).toBe('0192-a')
  })

  it('gives undefined for an unset relationship or a value that holds no id', () => {
    expect(idOf(null)).toBeUndefined()
    expect(idOf(undefined)).toBeUndefined()
    expect(idOf({ title: 'No id' } as unknown)).toBeUndefined()
    expect(idOf(true as unknown)).toBeUndefined()
  })
})
