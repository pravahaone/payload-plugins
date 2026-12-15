/**
 * Returns the `name` a new account starts with when its sign-up names no one.
 *
 * The sign-up form collects a given and a family name, either of which may
 * be left blank, and sends no single `name`; `setNameFromParts` builds `name`
 * from the parts over this fallback. Better Auth's `name` is NOT NULL and
 * is what a person sees for themselves, so a sign-up with neither starts
 * with the local part of its address. Never the whole address: `name` may
 * be shown to others, and the address would leak with it. A provider's
 * sign-up arrives with a name of its own, which is kept.
 *
 * Returns `undefined` when the incoming `name` is already set.
 */
export const getSignUpNameFallback = (user: unknown): string | undefined => {
  const { email, name } = (user ?? {}) as { email?: unknown; name?: unknown }
  if (typeof name === 'string' && name.trim()) return undefined
  const localPart = typeof email === 'string' ? email.split('@')[0]?.trim() : ''
  return localPart || 'Member'
}
