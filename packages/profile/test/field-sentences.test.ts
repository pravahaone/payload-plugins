import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

import { PAYLOAD_FIELD_SENTENCES } from '../src/lib/field-sentences'

// `@payloadcms/translations` is Payload's dependency, not this package's, so
// it is resolved from where Payload is installed.
const fromPayload = createRequire(
  createRequire(import.meta.url).resolve('payload'),
)

describe('Payload’s own field sentences', () => {
  it('are what the installed Payload answers with in English', async () => {
    const { en } = (await import(
      fromPayload.resolve('@payloadcms/translations/languages/en')
    )) as {
      en: {
        translations: {
          error: Record<string, string>
          validation: Record<string, string>
        }
      }
    }

    expect(PAYLOAD_FIELD_SENTENCES).toEqual({
      invalidEmail: en.translations.validation.emailAddress,
      required: en.translations.validation.required,
      unique: en.translations.error.valueMustBeUnique,
    })
  })
})
