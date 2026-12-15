import type { Block, BlockSlug, Config } from 'payload'

import { getContentRegistry, type ContentRegistry } from '../registry'

/**
 * The name of a block set, a place blocks go: a page's layout, a post's
 * rich text, the footer's rich text, a header panel's widget. An app may
 * name a set of its own for a blocks field of its own.
 */
export type BlockSetName = 'footer' | 'page' | 'panel' | 'post' | (string & {})

/** A block and the sets it is offered in. */
export type BlockRegistration = {
  block: Block
  sets: readonly BlockSetName[]
}

/**
 * Registers a plugin's blocks: each defined once, in Payload's
 * `config.blocks`, and offered in the sets named; a field names a set
 * (`getBlockSet`), never a list of blocks. So a plugin adds a block to the
 * page builder without the content plugin knowing it, and the client
 * config and generated types carry each block once. Registering a slug
 * again adds to its sets; a different block under a taken slug throws.
 */
export const registerBlocks = (
  config: Config,
  module: string,
  registrations: readonly BlockRegistration[],
): Config => {
  const { blocks } = getContentRegistry(config)
  for (const { block, sets } of registrations) {
    const owner = blocks.owners.get(block.slug)
    const known = (config.blocks ?? []).find(({ slug }) => slug === block.slug)
    if (known && known !== block) {
      throw new Error(
        `Block "${block.slug}" is registered twice, differently (${owner ?? 'the config'}, ${module}). A block has one definition; give the second its own slug.`,
      )
    }
    if (!known) config.blocks = [...(config.blocks ?? []), block]
    if (!owner) blocks.owners.set(block.slug, module)
    for (const set of sets) {
      const slugs = getSlugs(blocks, set)
      if (!slugs.includes(block.slug)) slugs.push(block.slug)
    }
  }
  return config
}

const getSlugs = (
  blocks: ContentRegistry['blocks'],
  set: BlockSetName,
): string[] => {
  const existing = blocks.sets.get(set)
  if (existing) return existing
  const created: string[] = []
  blocks.sets.set(set, created)
  return created
}

/**
 * Returns the blocks of a set, for a blocks field or a rich-text blocks
 * feature: `blocks: getBlockSet(config, 'page')`. It is the registry's own
 * list, so blocks a later plugin registers are in it when Payload reads it.
 */
export const getBlockSet = (config: Config, set: BlockSetName): BlockSlug[] => {
  const { blocks } = getContentRegistry(config)
  blocks.read.add(set)
  return getSlugs(blocks, set) as BlockSlug[]
}

/**
 * Throws, once every plugin has run, when a set with blocks in it is read
 * by no field: a misspelled set, whose blocks would otherwise be offered
 * nowhere without an error.
 */
export const assertNoUnreadBlockSets = (registry: ContentRegistry): void => {
  const { read, sets } = registry.blocks
  const unread = [...sets.entries()]
    .filter(([set, slugs]) => slugs.length > 0 && !read.has(set))
    .map(([set, slugs]) => `${set} (${slugs.join(', ')})`)
  if (unread.length > 0) {
    throw new Error(
      `Blocks are registered into sets no field reads: ${unread.join('; ')}. The sets in use are: ${[...read].sort().join(', ') || 'none'}.`,
    )
  }
}
