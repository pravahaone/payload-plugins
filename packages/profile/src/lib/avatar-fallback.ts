/** The fields a generated avatar reads; structural so any user shape fits. */
type AvatarFallbackSubject = {
  email?: string | null
  familyName?: string | null
  givenName?: string | null
  id: number | string
  name?: string | null
}

/** What a generated avatar draws: letters on a color, both CSS colors. */
type AvatarFallback = {
  background: string
  foreground: string
  initials: string
}

const SATURATION = 55
const LIGHTEST = 40
/** WCAG 2.2's least contrast for small text, level AA. */
const LEAST_CONTRAST = 4.5

/**
 * Returns a string's FNV-1a 32-bit hash, which spreads ids evenly across
 * the color wheel.
 */
const hashString = (seed: string): number => {
  let hash = 0x811c9dc5

  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }

  return hash >>> 0
}

/** Returns the relative luminance of an HSL color, as WCAG defines it. */
const getLuminance = (hue: number, lightness: number): number => {
  const l = lightness / 100
  const chroma = (SATURATION / 100) * Math.min(l, 1 - l)
  const [red, green, blue] = [0, 8, 4].map((offset) => {
    const k = (offset + hue / 30) % 12
    const channel = l - chroma * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

/**
 * Returns the lightness a hue is drawn at: `LIGHTEST`, or as far below it
 * as white letters need for `LEAST_CONTRAST`. A yellow or a green is
 * brighter than a blue of the same lightness, so it is drawn darker.
 */
const getLightness = (hue: number): number => {
  let lightness = LIGHTEST
  while (
    lightness > 0 &&
    1.05 / (getLuminance(hue, lightness) + 0.05) < LEAST_CONTRAST
  ) {
    lightness -= 1
  }
  return lightness
}

/**
 * Returns the initials in the same fallback order as `setNameFromParts`:
 * given and family name, then a composed name, then the email; never empty.
 */
const getInitials = (subject: AvatarFallbackSubject): string => {
  const first = subject.givenName?.trim()
  const last = subject.familyName?.trim()

  if (first || last) {
    return `${first?.[0] ?? ''}${last?.[0] ?? ''}`.toUpperCase()
  }

  const nameParts = subject.name?.trim().split(/\s+/).filter(Boolean) ?? []

  if (nameParts.length > 1) {
    return `${nameParts[0]?.[0] ?? ''}${nameParts[nameParts.length - 1]?.[0] ?? ''}`.toUpperCase()
  }
  if (nameParts.length === 1) {
    return nameParts[0]!.slice(0, 2).toUpperCase()
  }

  const emailLocalPart = subject.email?.split('@')[0]?.trim()
  if (emailLocalPart) return emailLocalPart.slice(0, 2).toUpperCase()

  return '?'
}

/**
 * Returns what the generated avatar of a member with no picture draws:
 * their initials in white on a color. The color comes from the id, so
 * editing a name changes the letters and not the color. On every hue it is
 * dark enough for the letters to pass WCAG's contrast for small text. Both
 * colors are `hsl(h, s%, l%)` strings, which a browser and React Native
 * read.
 */
export const getAvatarFallback = (
  subject: AvatarFallbackSubject,
): AvatarFallback => {
  const hue = hashString(String(subject.id)) % 360
  return {
    background: `hsl(${hue}, ${SATURATION}%, ${getLightness(hue)}%)`,
    foreground: 'hsl(0, 0%, 100%)',
    initials: getInitials(subject),
  }
}
