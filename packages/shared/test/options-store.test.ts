import { describe, expect, it } from 'vitest'

import type { Config } from 'payload'

import { getPayloadConfig, defineOptionsStore } from '../src/payload'

const store = defineOptionsStore('pravaha.example', () => ({
  greeting: 'default',
}))

describe('defineOptionsStore', () => {
  it('reads back what the plugin remembered, from the config or from Payload', () => {
    const config = {} as Config
    store.remember(config, { greeting: 'hello' })

    expect(store.read(config).greeting).toBe('hello')
    expect(store.read({ collections: {}, config } as never).greeting).toBe(
      'hello',
    )
    // A stand-in for Payload that holds only its config, as a test's request does.
    expect(store.read({ config } as never).greeting).toBe('hello')
  })

  it('gives the defaults where the plugin has not run', () => {
    expect(store.read({} as Config).greeting).toBe('default')
  })

  it('keeps what else the config carries', () => {
    const config = { custom: { other: 1 } } as unknown as Config
    store.remember(config, { greeting: 'hello' })

    expect(config.custom).toMatchObject({ other: 1 })
    expect(getPayloadConfig(config)).toBe(config)
  })
})
