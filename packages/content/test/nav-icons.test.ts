import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { NAV_ICON_VALUES, NAV_ICONS } from '../src/globals/header/nav-icons'

/**
 * The icon list (`globals/header/nav-icons.ts`) stays free of `lucide-react`
 * so the admin bundle gets the names without the library; these tests hold
 * it to the names lucide exports. The component map is held to the list in
 * `@pravahaone/next`'s suite, beside the component.
 */

/**
 * Every name lucide exports, aliases included: an alias exists only in an
 * `export { … }` statement (`CircleQuestionMark as CircleHelp`), so a scan of
 * `declare const` lines alone reports a false "missing icon". The public
 * surface is the largest such block in the `.d.ts` by far (thousands of
 * names against a handful in each icon's own), whatever its position.
 */
const lucideExports = (): Set<string> => {
  const dts = readFileSync(
    new URL(
      '../node_modules/lucide-react/dist/lucide-react.d.ts',
      import.meta.url,
    ),
    'utf8',
  )

  const blocks = [...dts.matchAll(/export \{([^}]*)\}/g)].map(
    (match) => match[1]!,
  )
  const publicSurface = blocks.reduce(
    (a, b) => (b.length > a.length ? b : a),
    '',
  )

  return new Set(
    publicSurface
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => entry.match(/ as (\w+)$/)?.[1] ?? entry),
  )
}

describe('the curated navigation icon set', () => {
  it('names only icons that exist in the installed lucide', () => {
    // No type error catches this: the stored value is a string and the map
    // answers undefined, so an icon lucide renamed or dropped is a silently
    // missing glyph.
    const available = lucideExports()

    // Sanity check on the parse itself: if the .d.ts format changes, an empty
    // set would make every assertion below pass for the wrong reason.
    expect(available.size).toBeGreaterThan(1000)

    const missing = NAV_ICON_VALUES.filter((name) => !available.has(name))

    expect(missing).toEqual([])
  })

  it('has no duplicate values', () => {
    expect(new Set(NAV_ICON_VALUES).size).toBe(NAV_ICON_VALUES.length)
  })

  it('has no duplicate labels, which would be indistinguishable in the select', () => {
    const labels = NAV_ICONS.map((icon) => icon.label)

    expect(new Set(labels).size).toBe(labels.length)
  })

  it('is sorted by label, so the admin select reads alphabetically', () => {
    const labels = NAV_ICONS.map((icon) => icon.label)

    expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b)))
  })
})
