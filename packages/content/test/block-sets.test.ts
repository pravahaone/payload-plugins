import { describe, expect, it } from 'vitest'

import type { Block, Config } from 'payload'

import {
  getBlockSet,
  assertNoUnreadBlockSets,
  registerBlocks,
} from '../src/blocks/sets'
import { getContentRegistry } from '../src/registry'

const build = () => {
  const config = {} as Config
  return { config, registry: getContentRegistry(config) }
}

const quote: Block = { slug: 'quote', fields: [] }
const figure: Block = { slug: 'figure', fields: [] }

describe('the block registry', () => {
  it('defines a block once and offers it in the sets named', () => {
    const { config } = build()
    registerBlocks(config, 'essays', [
      { block: quote, sets: ['page'] },
      { block: figure, sets: ['page', 'post'] },
    ])
    expect(config.blocks).toEqual([quote, figure])
    expect(getBlockSet(config, 'page')).toEqual(['quote', 'figure'])
    expect(getBlockSet(config, 'post')).toEqual(['figure'])
  })

  it('hands a field the list itself, so a module listed later is in it', () => {
    const { config } = build()
    const layout = getBlockSet(config, 'page')
    expect(layout).toEqual([])
    registerBlocks(config, 'essays', [{ block: quote, sets: ['page'] }])
    expect(layout).toEqual(['quote'])
    expect(getBlockSet(config, 'page')).toBe(layout)
  })

  it('adds to the sets of a block registered again, and defines it once', () => {
    const { config } = build()
    registerBlocks(config, 'essays', [{ block: quote, sets: ['page'] }])
    registerBlocks(config, 'letters', [
      { block: quote, sets: ['page', 'post'] },
    ])
    expect(config.blocks).toEqual([quote])
    expect(getBlockSet(config, 'page')).toEqual(['quote'])
    expect(getBlockSet(config, 'post')).toEqual(['quote'])
  })

  it('refuses a second, different block under a slug already taken', () => {
    const { config } = build()
    registerBlocks(config, 'essays', [{ block: quote, sets: ['page'] }])
    expect(() =>
      registerBlocks(config, 'letters', [
        { block: { slug: 'quote', fields: [] }, sets: ['post'] },
      ]),
    ).toThrow(/"quote" is registered twice, differently \(essays, letters\)/)
  })

  it('stops the boot on a set no field reads: a misspelled set offers its blocks nowhere', () => {
    const { config, registry } = build()
    getBlockSet(config, 'page')
    registerBlocks(config, 'essays', [{ block: quote, sets: ['pgae'] }])
    expect(() => assertNoUnreadBlockSets(registry)).toThrow(
      /sets no field reads: pgae \(quote\).*in use are: page/,
    )
  })

  it('lets a set that is read stay empty', () => {
    const { config, registry } = build()
    getBlockSet(config, 'footer')
    expect(() => assertNoUnreadBlockSets(registry)).not.toThrow()
  })
})
