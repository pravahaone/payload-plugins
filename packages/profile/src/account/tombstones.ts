import { normalizeEmail } from '@pravahaone/shared'

/**
 * The domain of the addresses a released account is left with, unique and
 * unreachable. Not every `.invalid` address, which test accounts may use.
 */
const TOMBSTONE_DOMAIN = '@deleted.invalid'

/**
 * Returns the tombstone an erasure writes, never carrying the original address.
 */
export const buildErasureTombstone = (id: number | string): string =>
  `deleted-${id}${TOMBSTONE_DOMAIN}`

/**
 * Returns whether `address` is one of the two tombstone forms rather than a
 * mailbox, so the verified-address registry never takes one in.
 */
export const isTombstoneAddress = (address: string): boolean => {
  const normalized = normalizeEmail(address)

  return (
    normalized.endsWith(TOMBSTONE_DOMAIN) &&
    (normalized.startsWith('deleted-') || normalized.startsWith('reclaimed-'))
  )
}

/**
 * Returns the tombstone a closure or reclaim writes, with the original legible
 * for staff. The original goes in the local part, since Payload's `email` field
 * refuses it in the domain; the profile id keeps it unique.
 */
export const buildReclaimTombstone = (
  id: number | string,
  original: string,
): string => {
  const [local = 'unknown', domain = 'unknown'] = original.split('@')

  return `reclaimed-${id}-${local}-at-${domain}${TOMBSTONE_DOMAIN}`.toLowerCase()
}
