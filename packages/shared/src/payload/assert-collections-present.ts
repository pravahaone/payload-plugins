import type { Config } from 'payload'

/**
 * Throws at start-up when a collection a plugin's fields point at is not in
 * the config yet: Payload's sanitizing would fail later with a message that
 * names no cause. `slugsByRole` is the plugin's `slugMap` option, already
 * narrowed to the roles in use.
 */
export const assertCollectionsPresent = (
  plugin: string,
  config: Config,
  slugsByRole: Readonly<Record<string, string>>,
): void => {
  const present = new Set((config.collections ?? []).map((c) => c.slug))
  for (const [role, slug] of Object.entries(slugsByRole)) {
    if (present.has(slug)) continue
    throw new Error(
      `${plugin}: no "${slug}" collection for slugMap.${role}; list the plugin after the one that adds it, or name the app's collection there.`,
    )
  }
}
