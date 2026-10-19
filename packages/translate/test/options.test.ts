import { describe, expect, it } from 'vitest'

import { resolveTranslateOptions } from '../src/options'
import { googleCloudTranslate } from '../src/provider/google-cloud'

describe('resolveTranslateOptions()', () => {
  it('defaults to nothing declared and no vendor', () => {
    expect(resolveTranslateOptions()).toEqual({
      collections: {},
      globals: {},
      provider: undefined,
    })
  })
})

describe('googleCloudTranslate()', () => {
  it('takes the key as an object or its text, and none falls back to the default credentials', () => {
    for (const credentials of [
      undefined,
      ' ',
      '{"type":"service_account"}',
      { type: 'service_account' },
    ]) {
      expect(
        googleCloudTranslate({ credentials, projectId: 'proj-1' }).name,
      ).toBe('google-cloud-translation')
    }
  })

  it('refuses a key that is not JSON at boot, without its text', () => {
    expect(() =>
      googleCloudTranslate({ credentials: '{secret', projectId: 'proj-1' }),
    ).toThrow(/^(?!.*secret).*not JSON/)
  })
})
