import { describe, expect, it } from 'vitest'

import { getAvatarFallback } from '../src/lib/avatar-fallback'

/** Returns the red, green and blue of `hsl(h, s%, l%)`, each from 0 to 1. */
const parseHsl = (color: string): [number, number, number] => {
  const match = /^hsl\((\d+), (\d+)%, (\d+)%\)$/.exec(color)
  if (!match) throw new Error(`not an hsl() color: ${color}`)
  const [hue, saturation, lightness] = [
    Number(match[1]),
    Number(match[2]) / 100,
    Number(match[3]) / 100,
  ]
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation
  const second = chroma * (1 - Math.abs(((hue / 60) % 2) - 1))
  const base = lightness - chroma / 2
  const sextants: [number, number, number][] = [
    [chroma, second, 0],
    [second, chroma, 0],
    [0, chroma, second],
    [0, second, chroma],
    [second, 0, chroma],
    [chroma, 0, second],
  ]
  const [red, green, blue] = sextants[Math.floor(hue / 60) % 6]!
  return [red + base, green + base, blue + base]
}

/** Returns a color's relative luminance, by WCAG 2.2's definition. */
const getLuminance = (color: string): number => {
  const [red, green, blue] = parseHsl(color).map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number]
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

/** Returns the contrast ratio of two colors, by WCAG 2.2's definition. */
const getContrast = (one: string, other: string): number => {
  const [lighter, darker] = [getLuminance(one), getLuminance(other)].sort(
    (a, b) => b - a,
  ) as [number, number]
  return (lighter + 0.05) / (darker + 0.05)
}

describe('the generated avatar', () => {
  it('passes the contrast for small text on every hue', () => {
    const lowest = new Map<number, number>()
    for (let id = 0; lowest.size < 360 && id < 100_000; id += 1) {
      const { background, foreground } = getAvatarFallback({ id })
      const hue = Number(/^hsl\((\d+),/.exec(background)?.[1])
      lowest.set(hue, getContrast(background, foreground))
    }

    // Every hue of the wheel was drawn, and none fails.
    expect([...lowest.keys()].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 360 }, (_, hue) => hue),
    )
    const failing = [...lowest].filter(([, contrast]) => contrast < 4.5)
    expect(failing).toEqual([])
  })

  it('keeps its color when the name changes, and follows the id', () => {
    const one = getAvatarFallback({ givenName: 'Pat', id: 'a1' })
    const renamed = getAvatarFallback({ givenName: 'Sam', id: 'a1' })
    expect(renamed.background).toBe(one.background)
    expect(renamed.initials).not.toBe(one.initials)
    expect(getAvatarFallback({ id: 'a2' }).background).not.toBe(one.background)
  })

  it('takes its letters from the name parts, then the name, then the address', () => {
    const id = 1
    expect(
      getAvatarFallback({ familyName: 'doe', givenName: 'jane', id }).initials,
    ).toBe('JD')
    expect(getAvatarFallback({ id, name: 'Jane van Doe' }).initials).toBe('JD')
    expect(getAvatarFallback({ id, name: 'Jane' }).initials).toBe('JA')
    expect(getAvatarFallback({ email: 'pat@example.com', id }).initials).toBe(
      'PA',
    )
    expect(getAvatarFallback({ id }).initials).toBe('?')
  })
})
