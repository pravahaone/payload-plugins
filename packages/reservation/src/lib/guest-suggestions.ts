/**
 * A person a booking form offers as a guest: a name, the age group and gender
 * last given, and the account where `relatedPeople` returned the person.
 */
export type GuestSuggestion = {
  /** The person's account, which a party member picked with it links to. */
  account?: number | string
  ageGroup?: 'adult' | 'minor'
  gender?: string
  name: string
}

/** Returns a name trimmed, single-spaced and lowercased, for comparison. */
const normalizeNameKey = (name: string): string =>
  name.trim().replace(/\s+/g, ' ').toLocaleLowerCase()

/**
 * Merges the related people, first, with the names from earlier bookings,
 * newest first, each once; a related person who was a guest before keeps the
 * account and takes the age group and gender last given.
 */
export const mergeGuestSuggestions = (
  related: readonly { id: number | string; name: string }[],
  earlier: readonly Omit<GuestSuggestion, 'account'>[],
): GuestSuggestion[] => {
  const byName = new Map<string, GuestSuggestion>()
  for (const person of related) {
    const key = normalizeNameKey(person.name)
    if (key && !byName.has(key)) {
      byName.set(key, { account: person.id, name: person.name.trim() })
    }
  }
  for (const row of earlier) {
    const key = normalizeNameKey(row.name)
    if (!key) continue
    const known = byName.get(key)
    if (!known) {
      byName.set(key, { ...row, name: row.name.trim() })
    } else if (known.account !== undefined && !known.ageGroup) {
      byName.set(key, { ...known, ageGroup: row.ageGroup, gender: row.gender })
    }
  }
  return [...byName.values()]
}
