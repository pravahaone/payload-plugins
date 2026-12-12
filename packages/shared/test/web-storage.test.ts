import { afterEach, describe, expect, it, vi } from 'vitest'

import { readStored, writeStored } from '../src/web-storage'

/** A storage that keeps its values in a map, as a browser's does. */
const memoryStorage = (): Storage => {
  const values = new Map<string, string>()
  return {
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    get length() {
      return values.size
    },
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => void values.set(key, value),
  }
}

const refuse = (name: string) => () => {
  throw new DOMException('Refused.', name)
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('readStored and writeStored', () => {
  it('read, write and remove a key in the storage named', () => {
    const local = memoryStorage()
    const session = memoryStorage()
    vi.stubGlobal('window', { localStorage: local, sessionStorage: session })

    writeStored('local', 'k', 'a')
    writeStored('session', 'k', 'b')
    expect(readStored('local', 'k')).toBe('a')
    expect(readStored('session', 'k')).toBe('b')

    writeStored('local', 'k', null)
    expect(readStored('local', 'k')).toBeNull()
    expect(readStored('session', 'k')).toBe('b')
  })

  it('read nothing and keep nothing on the server, where there is no window', () => {
    expect(readStored('local', 'k')).toBeNull()
    expect(() => writeStored('session', 'k', '1')).not.toThrow()
    expect(() => writeStored('session', 'k', null)).not.toThrow()
  })

  it('read nothing and keep nothing where reaching the storage throws', () => {
    const blocked = {}
    for (const kind of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(blocked, kind, { get: refuse('SecurityError') })
    }
    vi.stubGlobal('window', blocked)

    expect(readStored('local', 'k')).toBeNull()
    expect(readStored('session', 'k')).toBeNull()
    expect(() => writeStored('local', 'k', '1')).not.toThrow()
    expect(() => writeStored('session', 'k', null)).not.toThrow()
  })

  it('read nothing where reading throws, and carry on where writing throws', () => {
    const storage: Storage = {
      ...memoryStorage(),
      getItem: refuse('SecurityError'),
      removeItem: refuse('SecurityError'),
      setItem: refuse('QuotaExceededError'),
    }
    vi.stubGlobal('window', { localStorage: storage, sessionStorage: storage })

    expect(readStored('local', 'k')).toBeNull()
    expect(() => writeStored('local', 'k', '1')).not.toThrow()
    expect(() => writeStored('session', 'k', null)).not.toThrow()
  })
})
