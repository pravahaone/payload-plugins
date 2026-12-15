/** Which web storage to use: `localStorage` or `sessionStorage`. */
export type StorageKind = 'local' | 'session'

const getStorage = (kind: StorageKind): Storage =>
  kind === 'local' ? window.localStorage : window.sessionStorage

/**
 * Returns the value stored under `key`, or null when there is none or the
 * storage cannot be read. Reaching web storage throws where site data is
 * blocked, reading it throws in some private windows, and on the server
 * there is none; each reads as nothing stored.
 */
export const readStored = (kind: StorageKind, key: string): null | string => {
  try {
    return getStorage(kind).getItem(key)
  } catch {
    return null
  }
}

/**
 * Stores `value` under `key`, or removes `key` when `value` is null. Where
 * the storage throws (blocked site data, a private window, a full quota,
 * the server) nothing is kept and the caller carries on.
 */
export const writeStored = (
  kind: StorageKind,
  key: string,
  value: null | string,
): void => {
  try {
    if (value === null) getStorage(kind).removeItem(key)
    else getStorage(kind).setItem(key, value)
  } catch {
    // Nothing is kept.
  }
}
