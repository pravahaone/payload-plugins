import { describe, expect, it } from 'vitest'

import { describeDevice } from '../src/auth/new-device-notice'

const CHROME_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'

describe('describeDevice', () => {
  it('names the browser and system in the reader’s language', () => {
    expect(describeDevice('en', CHROME_WINDOWS)).toBe('Chrome on Windows')
    expect(describeDevice('fr', CHROME_WINDOWS)).toBe('Chrome sur Windows')
    expect(describeDevice('hi', CHROME_WINDOWS)).toBe('Windows पर Chrome')
  })

  it('says it does not know when there is nothing to read', () => {
    expect(describeDevice('en', undefined)).toBe('Unknown device')
    expect(describeDevice('es', '')).toBe('Dispositivo desconocido')
  })
})
