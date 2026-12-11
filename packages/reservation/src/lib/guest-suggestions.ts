/**
 * A person a booking form offers to add as a guest: a name, with the age
 * group and gender last given for it, and the account where the site's
 * `relatedPeople` named the person. Importable from client components.
 */
export type GuestSuggestion = {
  /** The person's account, where the site named them as related; a row picked with it links to that account. */
  account?: number | string
  ageGroup?: 'adult' | 'minor'
  gender?: string
  name: string
}

/** A name as two suggestions are compared: trimmed, single-spaced and lowercased. */
const keyOf = (name: string): string =>
  name.trim().replace(/\s+/g, ' ').toLocaleLowerCase()

/**
 * The related people first, then the names from earlier bookings, newest
 * first, each name once. A related person who was also a guest before
 * keeps the account and takes the age group and gender last given.
 */
export const mergeGuestSuggestions = (
  related: readonly { id: number | string; name: string }[],
  earlier: readonly Omit<GuestSuggestion, 'account'>[],
): GuestSuggestion[] => {
  const byName = new Map<string, GuestSuggestion>()
  for (const person of related) {
    const key = keyOf(person.name)
    if (key && !byName.has(key)) {
      byName.set(key, { account: person.id, name: person.name.trim() })
    }
  }
  for (const row of earlier) {
    const key = keyOf(row.name)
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
