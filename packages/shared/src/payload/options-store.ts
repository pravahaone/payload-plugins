import type { BasePayload, Config, SanitizedConfig } from 'payload'

/** Whatever has a hand on the config: the config itself, sanitized or not, or Payload. */
export type OptionsSource = BasePayload | Config | SanitizedConfig

/** The config a source holds: Payload's (anything holding `config`), or the source itself. */
export const configOf = (source: OptionsSource): Config =>
  'config' in source
    ? ((source as BasePayload).config as unknown as Config)
    : (source as Config)

/**
 * A plugin's options as it resolved them, kept on the config's `custom`
 * under `key` for whatever runs later with a hand on it (an access rule's
 * `req.payload`, an endpoint's `req`, a job's), and never on a process
 * global. `remember` writes them when the plugin
 * runs; `read` gives them back from a config, a sanitized config or
 * Payload, and `fallback()`, the defaults, where the plugin has not run.
 */
export const defineOptionsStore = <T>(
  key: string,
  fallback: () => T,
): {
  read: (source: OptionsSource) => T
  remember: (config: Config, options: T) => void
} => ({
  read: (source) =>
    (configOf(source).custom?.[key] as T | undefined) ?? fallback(),
  remember: (config, options) => {
    config.custom = { ...config.custom, [key]: options }
  },
})
