import type { LabelFunction } from 'payload'

import { translations, type SubscriptionTranslationKeys } from './index'
import type { PluginDefaultTranslationsObject } from './types'

/** Returns a label or a description that is translated at render time. */
export const tr =
  (key: SubscriptionTranslationKeys) =>
  ({ t }: Pick<Parameters<LabelFunction>[0], 't'>): string =>
    t(key as never)

/** One string in every language, for a slot Payload takes as a record. */
const everyLanguage = (
  pick: (file: PluginDefaultTranslationsObject) => string,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(translations).map(([language, { translations: file }]) => [
      language,
      pick(file),
    ]),
  )

/**
 * The panel group the module's collections sit under, per language: a
 * group label is the one string Payload takes as a record rather than
 * through `t()`.
 */
export const groupLabel = everyLanguage((file) => file.subscription.group)
