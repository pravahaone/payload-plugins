import { describe, expect, it } from 'vitest'

import { getBootWarnings } from '../src/boot-warnings'
import { resolveProfileOptions } from '../src/options'
import { profilePlugin } from '../src/plugin'
import { testPermissions } from './options'

const at = (options: Parameters<typeof resolveProfileOptions>[0]) =>
  getBootWarnings(
    resolveProfileOptions({
      auth: { baseUrl: 'https://example.org' },
      ...options,
    }),
  )

describe('what the app is told at boot', () => {
  it('says nothing of options that need no word', () => {
    expect(at({})).toEqual([])
  })

  it('names relative auth links, birthdates with no key and a short key', () => {
    expect(getBootWarnings(resolveProfileOptions())).toEqual([
      expect.stringContaining('auth.baseUrl'),
    ])
    expect(at({ memberPolicy: { collectBirthdate: true } })).toEqual([
      expect.stringContaining('collectBirthdate'),
    ])
    expect(at({ crypto: { encryptionKeys: ['k'.repeat(31)] } })).toEqual([
      expect.stringContaining('shorter than'),
    ])
    expect(at({ crypto: { encryptionKeys: ['k'.repeat(32)] } })).toEqual([])
  })

  it("names Apple's relay until the app says its sending domain is registered", () => {
    const apple = { clientId: 'id', clientSecret: 'secret' }
    expect(at({ social: { apple } })).toEqual([
      expect.stringContaining('social.apple.relayRegistered'),
    ])
    expect(
      at({ social: { apple: { ...apple, relayRegistered: true } } }),
    ).toEqual([])
    expect(at({ social: { google: apple } })).toEqual([])
  })
})

describe('the ids the app’s database makes', () => {
  const bootOn = (defaultIDType: 'number' | 'text') =>
    profilePlugin({ access: testPermissions })({
      db: { defaultIDType },
    } as never)

  it('refuses numeric ids at boot, naming the adapter’s idType', async () => {
    await expect(bootOn('number')).rejects.toThrow(
      "profile: the database adapter needs text ids for accounts; set its `idType` to 'uuidv7' or 'uuid'.",
    )
  })

  it('boots on text ids', async () => {
    const config = await bootOn('text')
    expect(config.collections?.map(({ slug }) => slug)).toContain('users')
  })
})
