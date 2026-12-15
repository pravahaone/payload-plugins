import type { StaticLabel } from 'payload'

/**
 * A standing a person holds with the organization, as the app names it: a
 * lowercase code, what it is called (one string, or one per language), and
 * the tier it implies, where it has one: a coordinator is also a volunteer.
 */
export type Tier = { label: StaticLabel; parent?: string; value: string }

/**
 * A tier as the account page shows it: its label already in the page's
 * language.
 */
export type TierLabel = { label: string; parent?: string; value: string }

/**
 * Returns the declared tiers, refusing a code that is not one, one declared
 * twice, an empty label, a parent that is not declared, and a parent chain that
 * comes back on itself.
 */
export const requireValidTiers = (
  tiers: readonly Tier[] = [],
): readonly Tier[] => {
  const parents = new Map<string, string | undefined>()
  for (const { label, parent, value } of tiers) {
    const labels = typeof label === 'string' ? [label] : Object.values(label)
    if (
      !/^[a-z][a-z0-9-]*$/.test(value) ||
      labels.length === 0 ||
      labels.some((text) => !text?.trim())
    ) {
      throw new Error(
        `tiers: "${value}" needs a lowercase code such as volunteer and a label`,
      )
    }
    if (parents.has(value)) {
      throw new Error(`tiers: "${value}" is declared twice`)
    }
    parents.set(value, parent)
  }
  for (const [value, parent] of parents) {
    if (parent !== undefined && !parents.has(parent)) {
      throw new Error(
        `tiers: the parent of "${value}", "${parent}", is not a declared tier`,
      )
    }
    const seen = new Set([value])
    for (let up = parent; up !== undefined; up = parents.get(up)) {
      if (seen.has(up)) {
        throw new Error(`tiers: the parents of "${value}" come back to "${up}"`)
      }
      seen.add(up)
    }
  }
  return tiers
}

/**
 * Returns the tiers above `value`, nearest first. The tiers have passed
 * `requireValidTiers`.
 */
const getTierAncestors = (
  value: string,
  tiers: readonly Pick<Tier, 'parent' | 'value'>[],
): string[] => {
  const parentOf = new Map(tiers.map((tier) => [tier.value, tier.parent]))
  const found: string[] = []
  for (let up = parentOf.get(value); up !== undefined; up = parentOf.get(up)) {
    found.push(up)
  }
  return found
}

/**
 * Returns `held` with every tier each one implies, in the order the tiers are
 * declared: what is stored, so a query for a tier finds those below it.
 */
export const addAncestorTiers = (
  held: readonly string[],
  tiers: readonly Pick<Tier, 'parent' | 'value'>[],
): string[] => {
  const closed = new Set(held)
  for (const value of held) {
    for (const up of getTierAncestors(value, tiers)) closed.add(up)
  }
  const order = tiers.map((tier) => tier.value)
  return [...closed].sort((a, b) => {
    const at = order.indexOf(a)
    const bt = order.indexOf(b)
    return (at < 0 ? order.length : at) - (bt < 0 ? order.length : bt)
  })
}

/**
 * Returns what a person is shown of `held`: each tier no other held tier
 * implies, in declared order, so a coordinator reads "Coordinator" and not
 * "Volunteer" beside it. A code with no declared tier shows as the code.
 */
export const getMostSpecificTiers = (
  held: readonly string[],
  tiers: readonly TierLabel[],
): string[] => {
  const implied = new Set(
    held.flatMap((value) => getTierAncestors(value, tiers)),
  )
  const labelOf = new Map(tiers.map((tier) => [tier.value, tier.label]))
  return addAncestorTiers(held, tiers)
    .filter((value) => held.includes(value) && !implied.has(value))
    .map((value) => labelOf.get(value) ?? value)
}

/**
 * Returns a tier's label in `locale`: the string, else that language's, else
 * English's, else the first given.
 */
export const getTierLabel = (label: StaticLabel, locale: string): string =>
  typeof label === 'string'
    ? label
    : (label[locale] ?? label.en ?? Object.values(label)[0] ?? '')
