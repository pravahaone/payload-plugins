import { describe, expect, it } from 'vitest'

import type { AuthStrategy, CollectionConfig, Config } from 'payload'

import { GENDER_OPTIONS } from '@pravahaone/payload-fields/gender'

import { usersExtension } from '../src/users/users-extension'

const extend = (auth: CollectionConfig['auth']) =>
  usersExtension({
    contact: { defaultCountry: 'US', google: {} },
    currentTermsVersion: () => undefined,
    genders: GENDER_OPTIONS,
    locales: ['en'],
  } as never)({
    collections: [{ auth, fields: [], slug: 'users' }],
  } as unknown as Config) as Config

describe('usersExtension', () => {
  it('keeps the app’s auth settings and strategies, with Better Auth first and password sign-in off', async () => {
    const appStrategy: AuthStrategy = {
      authenticate: () => ({ user: null }),
      name: 'app',
    }
    const config = await extend({
      strategies: [appStrategy],
      tokenExpiration: 600,
    })
    const auth = config.collections![0]!.auth as Exclude<
      CollectionConfig['auth'],
      boolean | undefined
    >
    expect(auth.tokenExpiration).toBe(600)
    expect(auth.disableLocalStrategy).toBe(true)
    expect(auth.strategies?.map((strategy) => strategy.name)).toEqual([
      expect.not.stringMatching(/^app$/),
      'app',
    ])
  })

  it('leaves no operation on accounts to Payload’s own rule', async () => {
    const { access } = (await extend(true)).collections![0]!
    const asks = async (
      operation: 'readVersions' | 'unlock',
      user: null | object,
    ) =>
      access?.[operation]?.({
        req: { payload: { config: {} }, user },
      } as never)
    for (const operation of ['readVersions', 'unlock'] as const) {
      expect(access?.[operation], operation).toBeTypeOf('function')
      expect(await asks(operation, null), operation).toBe(false)
      expect(
        await asks(operation, { collection: 'users', id: 7 }),
        operation,
      ).toBe(false)
    }
  })

  it('takes an app’s `auth: true` as no settings of its own', async () => {
    const config = await extend(true)
    const auth = config.collections![0]!.auth as Exclude<
      CollectionConfig['auth'],
      boolean | undefined
    >
    expect(auth.disableLocalStrategy).toBe(true)
    expect(auth.strategies).toHaveLength(1)
  })
})
