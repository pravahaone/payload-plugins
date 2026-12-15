import type { LabelFunction } from 'payload'

import type { TranslateTranslationKeys } from './index'

/** Returns a label function that reads `key` at render time. */
export const createTranslatedLabel =
  (key: TranslateTranslationKeys) =>
  ({ t }: Pick<Parameters<LabelFunction>[0], 't'>): string =>
    t(key as never)
