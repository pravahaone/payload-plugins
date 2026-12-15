/**
 * Returns the id of a relationship's value, populated or not, or
 * `undefined` for none, as Payload's `extractID` reads it (an id as it
 * stands, a document's `id`), for the optional relationships generated
 * types carry and for hook
 * data that is not typed at all, neither of which `extractID`'s signature
 * takes. It imports nothing of Payload, so a page and a headless client
 * read an id the server's way.
 */
export function getId<T extends number | string>(value: T | { id: T }): T
export function getId<T extends number | string>(
  value: null | T | undefined | { id: T },
): T | undefined
export function getId(value: unknown): number | string | undefined
export function getId(value: unknown): number | string | undefined {
  if (value === null || value === undefined) return undefined
  const id: unknown =
    typeof value === 'object' ? (value as { id?: unknown }).id : value
  return typeof id === 'number' || typeof id === 'string' ? id : undefined
}
