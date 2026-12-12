import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { cleanText } from '../src/clean-text'

const clean = (value: unknown) =>
  (cleanText as unknown as (args: { value: unknown }) => unknown)({ value })

// Every character that turns the direction of the text around: the
// embeddings and overrides (U+202A to U+202E) and the isolates (U+2066 to
// U+2069).
const DIRECTION_CONTROLS = [
  0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069,
].map((code) => String.fromCodePoint(code))

describe('cleanText', () => {
  it('removes each character that turns the direction of the text', () => {
    for (const control of DIRECTION_CONTROLS) {
      expect(clean(`Ana${control} Maria`)).toBe('Ana Maria')
    }
  })

  it('turns a control character into a space and trims the ends', () => {
    expect(clean(' Ana\nMaria\t')).toBe('Ana Maria')
  })

  it('stores a letter and its accent as one character (NFC)', () => {
    expect(clean('Jose\u0301')).toBe('Jos\u00e9')
    expect(clean('Jose\u202e\u0301')).toBe('Jos\u00e9')
  })

  it('leaves what is not a string alone', () => {
    expect(clean(null)).toBeNull()
    expect(clean(42)).toBe(42)
  })
})

describe('the package source', () => {
  it('holds no character that turns the direction of the text', () => {
    const root = join(import.meta.dirname, '..')
    const files = ['src', 'test'].flatMap((dir) =>
      readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
        .map((entry) => join(entry.parentPath, entry.name)),
    )
    const holding = files.filter((file) => {
      const source = readFileSync(file, 'utf8')
      return DIRECTION_CONTROLS.some((control) => source.includes(control))
    })
    expect(holding.map((file) => file.slice(root.length + 1))).toEqual([])
  })
})
