/**
 * Throws at start-up, naming the permission, when an app's `access` lacks
 * a function for one of the plugin's permissions or gives an async one, so
 * an app written without the types learns at start-up, not at a request.
 */
export const assertPermissionsGiven = (
  plugin: string,
  permissions: Readonly<Record<string, string>>,
  access: unknown,
): void => {
  const given = (access ?? {}) as Record<string, unknown>
  const missing = Object.keys(permissions).filter(
    (name) =>
      typeof given[name] !== 'function' ||
      given[name].constructor.name === 'AsyncFunction',
  )
  if (missing.length > 0) {
    throw new Error(
      `${plugin}: \`access\` needs a permission, answered at once, for ${missing.map((name) => `\`${name}\``).join(', ')}.`,
    )
  }
}

/**
 * Throws at start-up, naming them, when an app's `notify` lacks a function
 * for one of `kinds`: a plugin left without one would tell no staff at all.
 */
export const assertRecipientsGiven = (
  plugin: string,
  kinds: readonly string[],
  notify: unknown,
): void => {
  const given = (notify ?? {}) as Record<string, unknown>
  const missing = kinds.filter((kind) => typeof given[kind] !== 'function')
  if (missing.length > 0) {
    throw new Error(
      `${plugin}: \`notify\` needs who is told of ${missing.map((kind) => `\`${kind}\``).join(', ')}.`,
    )
  }
}
