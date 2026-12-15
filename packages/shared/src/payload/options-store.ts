import type { BasePayload, Config, SanitizedConfig } from 'payload'

/** Whatever holds the config: the config, sanitized or not, or Payload. */
export type OptionsSource = BasePayload | Config | SanitizedConfig

/**
 * Returns the config a source holds: Payload's (anything holding `config`),
 * or the source itself.
 */
export const getPayloadConfig = (source: OptionsSource): Config =>
  'config' in source
    ? ((source as BasePayload).config as unknown as Config)
    : (source as Config)

/**
 * Returns a store for a plugin's resolved options, kept on the config's
 * `custom` under `key` for whatever runs later with the config (an access
 * rule's `req.payload`, an endpoint's `req`, a job's), never on a process
 * global. `remember` writes them when the plugin runs; `read` returns them
 * from a config, a sanitized config or Payload, or `fallback()` where the
 * plugin has not run.
 */
export const defineOptionsStore = <T>(
  key: string,
  fallback: () => T,
): {
  read: (source: OptionsSource) => T
  remember: (config: Config, options: T) => void
} => ({
  read: (source) =>
    (getPayloadConfig(source).custom?.[key] as T | undefined) ?? fallback(),
  remember: (config, options) => {
    config.custom = { ...config.custom, [key]: options }
  },
})
